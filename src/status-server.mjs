import { createHash, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { isIP, SocketAddress } from "node:net";
import {
  discoverProjects,
  findStatusProject,
  sampleStatusProject,
} from "./status-projects.mjs";
import { createStatusHub } from "./status-hub.mjs";
import { assertArchiveSlug } from "./archive-format.mjs";

export const MAX_TOKEN_BYTES = 4096;
const bearerToken = /^[A-Za-z0-9._~+/-]+=*$/;
const responseHeaders = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

export function validBearerToken(token) {
  return (
    token.length <= MAX_TOKEN_BYTES && bearerToken.exec(token)?.[0] === token
  );
}

export function digestToken(token) {
  return createHash("sha256").update(token).digest();
}

function isAuthorized(request, tokenDigest) {
  if (!tokenDigest) return true;
  const headers = request.headersDistinct.authorization;
  if (headers?.length !== 1 || headers[0].length > MAX_TOKEN_BYTES + 32)
    return false;
  const token = /^Bearer +(\S+)$/i.exec(headers[0])?.[1];
  return (
    token !== undefined &&
    validBearerToken(token) &&
    timingSafeEqual(tokenDigest, digestToken(token))
  );
}

function normalizeIp(ip) {
  return new SocketAddress({
    address: ip,
    family: isIP(ip) === 6 ? "ipv6" : "ipv4",
  }).address;
}

export function isLoopback(ip) {
  return isIP(ip) === 6 ? normalizeIp(ip) === "::1" : ip.startsWith("127.");
}

function authority(value, local, port) {
  const match = /^(\[[0-9a-f:.]+\]|localhost|[0-9.]+)(?::([0-9]+))?$/i.exec(
    value ?? "",
  );
  if (!match || Number(match[2] ?? 80) !== port) return null;
  const name = match[1].toLowerCase();
  if (name === "localhost") return isLoopback(local) ? name : null;
  const ip = name.startsWith("[") ? name.slice(1, -1) : name;
  if (!isIP(ip) || normalizeIp(ip) !== normalizeIp(local)) return null;
  return normalizeIp(ip);
}

function sameOrigin(request) {
  const { localAddress, localPort } = request.socket;
  const { host, origin } = request.headersDistinct;
  if (!localAddress || host?.length !== 1) return false;
  const target = authority(host[0], localAddress, localPort);
  if (!target || origin?.length > 1) return false;
  if (!origin) return true;
  const source = /^http:\/\/([^/]+)$/.exec(origin[0])?.[1];
  return authority(source, localAddress, localPort) === target;
}

function json(response, status, value, headers) {
  response.writeHead(status, {
    ...responseHeaders,
    "Content-Type": "application/json; charset=utf-8",
    ...headers,
  });
  response.end(JSON.stringify(value));
}

function fail(response, status, code, headers) {
  json(response, status, { ok: false, error: { code } }, headers);
}

function route(target) {
  // Match the raw request target before any URL normalization can remove segments.
  if (
    !target?.startsWith("/") ||
    !/^[!-~]+$/.test(target) ||
    /[?#\\]/.test(target) ||
    target.includes("//") ||
    (target !== "/" && target.endsWith("/")) ||
    /(?:^|\/)\.{1,2}(?:\/|$)/.test(target)
  )
    return null;
  if (target === "/api/health") return { name: "health" };
  if (target === "/api/projects") return { name: "projects" };
  if (target === "/api/events") return { name: "events" };
  if (target.startsWith("/api/projects/")) {
    const match = /^\/api\/projects\/([^/]+)\/status$/.exec(target);
    if (!match)
      return /^\/api\/projects\/[^/%]+\/[^/%]+$/.test(target)
        ? { name: "unknown" }
        : null;
    try {
      return {
        name: "status",
        slug: assertArchiveSlug(decodeURIComponent(match[1])),
      };
    } catch {
      return null;
    }
  }
  return target.includes("%") ? null : { name: "unknown" };
}

export async function startStatusServer({
  host = "127.0.0.1",
  port = 8787,
  tokenDigest,
  projectsDir,
  observers,
  onError,
}) {
  const hub = createStatusHub(projectsDir, observers);
  const sockets = new Set();
  const streaming = new Set();
  let closing;

  function subscribe(request, response) {
    if (hub.size >= 64) return fail(response, 503, "BUSY");
    const socket = request.socket;
    const subscriber = {
      send(frame) {
        try {
          if (response.write(frame)) return;
        } catch {
          // A stream write failure is local to this subscriber.
        }
        unsubscribe();
        response.destroy();
      },
      end() {
        unsubscribe();
        response.end();
      },
    };
    function unsubscribe() {
      hub.remove(subscriber);
      request.off("aborted", unsubscribe);
    }
    response.once("close", unsubscribe);
    response.once("error", unsubscribe);
    request.once("aborted", unsubscribe);
    streaming.add(socket);
    response.writeHead(200, {
      ...responseHeaders,
      "Content-Type": "text/event-stream; charset=utf-8",
      Connection: "close",
    });
    hub.subscribe(subscriber);
  }

  function handle(request, response) {
    if (streaming.has(request.socket)) return request.socket.destroy();
    response.once("error", () => response.destroy());
    const headers = request.headersDistinct;
    const invalidFraming =
      request.httpVersion !== "1.1" ||
      headers.expect ||
      headers["transfer-encoding"] ||
      (headers["content-length"] &&
        (headers["content-length"].length !== 1 ||
          headers["content-length"][0] !== "0"));
    const closeHeaders = invalidFraming ? { Connection: "close" } : undefined;
    if (!isAuthorized(request, tokenDigest)) {
      return fail(response, 401, "UNAUTHORIZED", {
        ...closeHeaders,
        "WWW-Authenticate": "Bearer",
      });
    }
    if (!sameOrigin(request))
      return fail(response, 403, "FORBIDDEN", closeHeaders);
    if (invalidFraming)
      return fail(response, 400, "INVALID_REQUEST", closeHeaders);
    if (request.method !== "GET") {
      return fail(response, 405, "METHOD_NOT_ALLOWED", { Allow: "GET" });
    }
    if (closing) return fail(response, 503, "BUSY", { Connection: "close" });
    const target = route(request.url);
    if (!target) return fail(response, 400, "INVALID_REQUEST");
    switch (target.name) {
      case "health":
        return json(response, 200, { ok: true });
      case "events":
        return subscribe(request, response);
      case "projects": {
        let projects;
        try {
          projects = [...discoverProjects(projectsDir).values()]
            .filter((project) => project && !project.restoring)
            .map(({ slug }) => ({ slug }));
        } catch {
          return fail(response, 503, "DISCOVERY_UNAVAILABLE");
        }
        return json(response, 200, { ok: true, projects });
      }
      case "status": {
        const { slug } = target;
        let status;
        try {
          const project = findStatusProject(projectsDir, slug);
          if (project) {
            status = sampleStatusProject(project, null, {
              minimumSeq: hub.knownHead(project),
            });
          }
        } catch {
          return fail(response, 503, "PROJECT_UNAVAILABLE");
        }
        if (!status) return fail(response, 404, "NOT_FOUND");
        const { latestSeq, runner } = status;
        return json(response, 200, { ok: true, slug, latestSeq, runner });
      }
      default:
        return fail(response, 404, "NOT_FOUND");
    }
  }

  function requestHandler(request, response) {
    try {
      handle(request, response);
    } catch {
      if (response.headersSent) response.destroy();
      else fail(response, 500, "INTERNAL_ERROR");
    }
  }

  const server = createServer(
    {
      maxHeaderSize: 8192,
      headersTimeout: 10000,
      requestTimeout: 10000,
      connectionsCheckingInterval: 1000,
    },
    requestHandler,
  );
  server.on("checkContinue", requestHandler);
  server.on("checkExpectation", requestHandler);
  server.on("upgrade", (_request, socket) => socket.destroy());
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.once("close", () => {
      sockets.delete(socket);
      streaming.delete(socket);
    });
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen({ host, port, ipv6Only: isIP(host) === 6 }, () => {
      server.off("error", reject);
      resolve();
    });
  });
  server.on("error", () => {
    onError?.();
    void close();
  });

  function close() {
    closing ??= new Promise((resolve) => {
      const deadline = setTimeout(() => {
        for (const socket of sockets) socket.destroy();
      }, 5000);
      server.close(() => {
        clearTimeout(deadline);
        resolve();
      });
      hub.close();
      server.closeIdleConnections();
    });
    return closing;
  }
  return { address: server.address(), close };
}
