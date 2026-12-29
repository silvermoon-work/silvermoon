import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { realpathSync, statSync } from "node:fs";
import { mkdir, readdir, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, isAbsolute, join, normalize } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { isCheckCommitSha } from "./check-facts.mjs";
import { parseCheckJson, record, shape } from "./check-json.mjs";

const operation = "landing/v1";
const limit = 1024 * 1024;
const capabilities = new WeakSet();
const cidPattern = /^bafybei[a-z2-7]{52}$/u;
const githubPattern =
  /^https:\/\/github\.com\/([a-z0-9][a-z0-9-]{0,38})\/([a-z0-9_.-]{1,100}?)(?:\.git)?$/u;
const validId = (id) => Number.isSafeInteger(id) && id > 0;
const validPath = (path) =>
  typeof path === "string" &&
  isAbsolute(path) &&
  normalize(path) === path &&
  !/^[/\\]{2}/u.test(path) &&
  [...path].every((character) => {
    const code = character.codePointAt(0);
    return code >= 32 && code !== 127;
  });
const validBranch = (branch) =>
  typeof branch === "string" &&
  /^[A-Za-z0-9][A-Za-z0-9._/-]{0,239}$/u.test(branch) &&
  !branch.includes("..") &&
  !branch.endsWith(".") &&
  branch
    .split("/")
    .every((part) => part && !part.startsWith(".") && !part.endsWith(".lock"));

function validRemote(remote, mode) {
  if (typeof remote !== "string" || remote.length > 4096) return false;
  if (mode === "github-pr") {
    const repo = githubPattern.exec(remote)?.[2];
    return !!repo && repo !== "." && repo !== ".." && !repo.endsWith(".git");
  }
  if (validPath(remote)) return true;
  const url = URL.parse(remote);
  return (
    url?.protocol === "https:" &&
    url.href === remote &&
    url.pathname !== "/" &&
    !url.username &&
    !url.password &&
    !url.search &&
    !url.hash &&
    !/[\\?#]/u.test(remote)
  );
}

// Required checks are exact GitHub Check Run names pinned to GitHub App IDs.
const validCheck = (check) =>
  shape(check, ["name", "appId"]) &&
  typeof check.name === "string" &&
  /^[A-Za-z0-9][A-Za-z0-9 ._:/()+-]{0,127}$/u.test(check.name) &&
  check.name.trim() === check.name &&
  validId(check.appId);

export function landingTarget(cid, params, env = process.env) {
  if (
    typeof cid !== "string" ||
    !cidPattern.test(cid) ||
    !shape(params, ["remote", "branch"]) ||
    typeof env.SILVERMOON_PROPOSER_TARGETS !== "string"
  )
    return null;
  let entries;
  try {
    entries = parseCheckJson(env.SILVERMOON_PROPOSER_TARGETS, limit);
  } catch {
    return null;
  }
  if (!Array.isArray(entries) || entries.length > 256) return null;
  const seen = new Set();
  let selected = null;
  for (const entry of entries) {
    if (
      !shape(entry, [
        "cid",
        "operation",
        "remote",
        "branch",
        "mode",
        "requiredChecks",
      ]) ||
      typeof entry.cid !== "string" ||
      !cidPattern.test(entry.cid) ||
      entry.operation !== operation ||
      !["git-ff", "github-pr"].includes(entry.mode) ||
      !validRemote(entry.remote, entry.mode) ||
      !validBranch(entry.branch) ||
      !Array.isArray(entry.requiredChecks) ||
      (entry.mode === "git-ff"
        ? entry.requiredChecks.length !== 0
        : !entry.requiredChecks.length || entry.requiredChecks.length > 64) ||
      !entry.requiredChecks.every(validCheck) ||
      new Set(entry.requiredChecks.map(({ name }) => name)).size !==
        entry.requiredChecks.length
    )
      return null;
    const key = JSON.stringify([
      entry.cid,
      githubPattern.test(entry.remote)
        ? entry.remote.replace(/\.git$/u, "")
        : entry.remote,
      entry.branch,
    ]);
    if (seen.has(key)) return null;
    seen.add(key);
    if (
      entry.cid === cid &&
      entry.remote === params.remote &&
      entry.branch === params.branch
    )
      selected = entry;
  }
  if (!selected) return null;
  selected.requiredChecks.forEach(Object.freeze);
  Object.freeze(selected.requiredChecks);
  capabilities.add(Object.freeze(selected));
  return selected;
}

class LandingStop extends Error {
  constructor(code, denied = false) {
    super(code);
    this.denied = denied;
  }
}

function stop(code) {
  throw new LandingStop(code);
}

function deny(code) {
  throw new LandingStop(code, true);
}

const invalidObservation = () => deny("invalid-observation");

function observeSha(sha, size) {
  if (!isCheckCommitSha(sha) || sha.length !== size) invalidObservation();
  return sha;
}

function childEnv() {
  const paths = Object.fromEntries(
    Object.entries(process.env).filter(([key]) =>
      /^(?:path|pathext|systemroot|windir)$/iu.test(key),
    ),
  );
  return {
    ...paths,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null",
    GIT_TERMINAL_PROMPT: "0",
    GIT_OPTIONAL_LOCKS: "0",
    GIT_NO_REPLACE_OBJECTS: "1",
    GIT_NO_LAZY_FETCH: "1",
  };
}

function git(cwd, args, { signal, alternate, header, onSpawn }) {
  signal.throwIfAborted();
  const env = childEnv();
  if (alternate) env.GIT_ALTERNATE_OBJECT_DIRECTORIES = alternate;
  if (header) {
    env.GIT_CONFIG_COUNT = "1";
    env.GIT_CONFIG_KEY_0 = `http.${header.remote}.extraHeader`;
    env.GIT_CONFIG_VALUE_0 = header.value;
  }
  return new Promise((resolve, reject) => {
    const group = process.platform !== "win32";
    const child = spawn(
      "git",
      [
        "-c",
        "core.hooksPath=/dev/null",
        "-c",
        "core.fsmonitor=false",
        "-c",
        "credential.helper=",
        "-c",
        "protocol.allow=never",
        "-c",
        "http.followRedirects=false",
        "-c",
        "http.sslVerify=true",
        "-c",
        "maintenance.auto=false",
        ...args,
      ],
      {
        cwd,
        env,
        detached: group,
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      },
    );
    let bytes = 0;
    let errorBytes = 0;
    let failed = false;
    const chunks = [];
    const errors = [];
    function kill() {
      try {
        if (group && child.pid) process.kill(-child.pid, "SIGKILL");
        else child.kill("SIGKILL");
      } catch {
        // The process may already be gone; wait for its close event.
      }
    }
    let fenceError;
    try {
      onSpawn?.(child.pid);
    } catch (error) {
      fenceError = error;
      kill();
    }
    signal.addEventListener("abort", kill, { once: true });
    if (signal.aborted) kill();
    child.stdout.on("data", (chunk) => {
      bytes += chunk.length;
      if (bytes > limit) {
        failed = true;
        kill();
      } else {
        chunks.push(chunk);
      }
    });
    child.stderr.on("data", (chunk) => {
      errorBytes += chunk.length;
      if (errorBytes <= 64 * 1024) errors.push(chunk);
    });
    child.on("error", () => {
      failed = true;
    });
    child.on("close", (code) => {
      signal.removeEventListener("abort", kill);
      if (fenceError) reject(fenceError);
      else if (signal.aborted) reject(signal.reason);
      else if (failed || code === null)
        reject(new LandingStop("external-unavailable"));
      else {
        const stderr = Buffer.concat(errors).toString("utf8");
        const rejected =
          /^(?:remote: .*\bGH(?:006|013):|!\s.*\[remote rejected\])/mu.test(
            stderr,
          );
        const permission =
          /^(?:fatal: .*requested URL returned error: (?:401|403)\b|remote: (?:Permission to .* denied|Write access to repository not granted))/mu.test(
            stderr,
          );
        resolve({
          code,
          text: Buffer.concat(chunks).toString("utf8").trimEnd(),
          rejected,
          permission,
        });
      }
    });
  });
}

function localIdentity(path) {
  try {
    if (realpathSync(path) !== path) deny("target-denied");
    const info = statSync(path, { bigint: true });
    if (!info.isDirectory()) deny("target-denied");
    return `${info.dev}:${info.ino}`;
  } catch (error) {
    if (error instanceof LandingStop) throw error;
    if (["ENOENT", "ENOTDIR", "EACCES", "EPERM", "ELOOP"].includes(error.code))
      deny("target-denied");
    throw error;
  }
}

function makeHistory(ctx, directory, remote, header) {
  const local = validPath(remote);
  let identity;
  const source = async () => {
    if (!local) return;
    const actual = localIdentity(remote);
    if (identity === undefined) {
      const bare = await ctx.runGit(remote, [
        "rev-parse",
        "--is-bare-repository",
      ]);
      if (bare.code !== 0 || bare.text !== "true") deny("target-denied");
      identity = actual;
    } else if (actual !== identity) deny("target-denied");
  };
  const checkLocalWritePolicy = async () => {
    if (!local) return;
    const configuredHooks = await ctx.runGit(remote, [
      "config",
      "--local",
      "--includes",
      "--get",
      "core.hooksPath",
    ]);
    if (configuredHooks.code !== 1) deny("policy-denied");
    let hooks;
    try {
      hooks = await readdir(join(remote, "hooks"));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      hooks = [];
    }
    if (
      hooks.some((name) =>
        /^(?:pre-receive|update|proc-receive|post-receive|post-update|push-to-checkout|reference-transaction)$/iu.test(
          name,
        ),
      )
    )
      deny("policy-denied");
  };
  const protocol = ["-c", `protocol.${local ? "file" : "https"}.allow=always`];
  const upload = local
    ? ["--upload-pack=git -c core.alternateRefsCommand=false upload-pack"]
    : [];
  const checked = async (args, alternate) => {
    const result = await ctx.runGit(directory, args, { alternate });
    if (result.code !== 0) stop("external-unavailable");
    return result.text;
  };
  const checkTransportPermission = (result) => {
    if (result.permission) deny("permission-denied");
    if (result.rejected) deny("policy-denied");
  };
  const contains = async (ancestor, tip, alternate) => {
    const result = await ctx.runGit(
      directory,
      ["merge-base", "--is-ancestor", ancestor, tip],
      { alternate },
    );
    if (result.code > 1) stop("external-unavailable");
    return result.code === 0;
  };
  const has = async (sha, alternate) => {
    const result = await ctx.runGit(directory, ["cat-file", "-t", sha], {
      alternate,
    });
    if (result.code === 0 && result.text !== "commit") invalidObservation();
    if (result.code !== 0 && result.code !== 128) stop("external-unavailable");
    return result.code === 0;
  };
  return {
    async init() {
      await checked([
        "init",
        "--bare",
        "--template=",
        `--object-format=${ctx.candidate.length === 40 ? "sha1" : "sha256"}`,
      ]);
    },
    async tip(ref, { optional = false, fetch = true } = {}) {
      await source();
      const advertised = await ctx.runGit(
        directory,
        [
          ...protocol,
          "ls-remote",
          "--refs",
          "--exit-code",
          ...upload,
          "--",
          remote,
          ref,
        ],
        { header },
      );
      checkTransportPermission(advertised);
      if (optional && advertised.code === 2) return null;
      if (advertised.code !== 0) stop("external-unavailable");
      const [sha, observedRef, ...extra] = advertised.text.split("\t");
      if (observedRef !== ref || extra.length) invalidObservation();
      const wanted = observeSha(sha, ctx.candidate.length);
      if (!fetch) return wanted;
      const result = await ctx.runGit(
        directory,
        [
          ...protocol,
          "fetch",
          "--no-tags",
          "--no-recurse-submodules",
          "--no-write-fetch-head",
          ...upload,
          "--",
          remote,
          `+${ref}:refs/landing/observed`,
        ],
        { header },
      );
      checkTransportPermission(result);
      if (result.code !== 0) stop("external-unavailable");
      await source();
      const tip = observeSha(
        await checked([
          "rev-parse",
          "--verify",
          "refs/landing/observed^{commit}",
        ]),
        ctx.candidate.length,
      );
      if (tip !== wanted) stop("judgment-required");
      if ((await checked(["rev-parse", "--is-shallow-repository"])) !== "false")
        stop("evidence-incomplete");
      await checked(["rev-list", "--quiet", tip, "--"]);
      return tip;
    },
    has,
    contains,
    async prepare(tip, workspace) {
      let alternate;
      if (!(await has(ctx.candidate))) {
        const cwd = typeof workspace === "string" ? workspace : workspace?.cwd;
        if (!validPath(cwd)) deny("invalid-binding");
        const directory = await ctx.runGit(cwd, [
          "rev-parse",
          "--path-format=absolute",
          "--git-common-dir",
        ]);
        if (directory.code !== 0) stop("evidence-incomplete");
        // Git emits forward slashes on Windows; leave other path checks strict.
        const commonDir =
          process.platform === "win32"
            ? directory.text.replaceAll("/", "\\")
            : directory.text;
        if (!validPath(commonDir) || commonDir.includes(delimiter))
          deny("invalid-binding");
        alternate = join(commonDir, "objects");
        if (!(await has(ctx.candidate, alternate))) stop("evidence-incomplete");
      }
      if (await contains(tip, ctx.candidate, alternate))
        return { alternate, fast: true };
      const merge = await ctx.runGit(
        directory,
        ["merge-tree", "--write-tree", "--name-only", tip, ctx.candidate],
        { alternate },
      );
      if (merge.code === 1) stop("merge-conflict");
      if (merge.code !== 0) stop("judgment-required");
      return { alternate, fast: false };
    },
    async parents(sha) {
      return (await checked(["show", "-s", "--format=%P", sha])).split(" ");
    },
    async push(ref, alternate, expectedTip) {
      await source();
      await checkLocalWritePolicy();
      await ctx.authorizeWrite();
      if (local && localIdentity(remote) !== identity) deny("target-denied");
      ctx.fence?.start();
      const result = await ctx.runGit(
        directory,
        [
          ...protocol,
          "push",
          "--porcelain",
          "--no-follow-tags",
          "--recurse-submodules=no",
          ...(local
            ? [
                "--receive-pack=git -c core.hooksPath=/dev/null -c core.alternateRefsCommand=false receive-pack",
              ]
            : []),
          // A nonempty lease is used only after proving this exact tip is an
          // ancestor of the candidate. An empty lease only permits creation.
          `--force-with-lease=${ref}:${expectedTip}`,
          "--",
          remote,
          `${ctx.candidate}:${ref}`,
        ],
        { alternate, header, onSpawn: local ? ctx.fence?.spawned : undefined },
      );
      const staleTip = /\[rejected\] \(stale info\)/mu.test(result.text);
      if (
        (!local || process.platform === "win32") &&
        (result.code === 0 || result.permission || result.rejected || staleTip)
      )
        ctx.fence?.settled();
      checkTransportPermission(result);
      if (/\t\[remote rejected\]/mu.test(result.text)) deny("policy-denied");
      if (staleTip) stop("judgment-required");
      if (result.code !== 0) return null;
      const observed = result.text
        .split("\n")
        .find(
          (line) =>
            line.startsWith(`=\t${ctx.candidate}:${ref}\t`) ||
            line.startsWith(
              `${expectedTip ? " " : "*"}\t${ctx.candidate}:${ref}\t`,
            ),
        );
      if (!observed) invalidObservation();
      return observed[0] === "=" ? "already-present" : "updated";
    },
  };
}

async function responseJson(response) {
  const advertised = response.headers.get("content-length");
  if (
    advertised &&
    (!/^\d+$/u.test(advertised) || Number(advertised) > limit)
  ) {
    void response.body?.cancel().catch(() => {});
    invalidObservation();
  }
  const reader = response.body?.getReader();
  if (!reader) invalidObservation();
  let bytes = 0;
  const chunks = [];
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) invalidObservation();
      chunks.push(value);
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
  try {
    return parseCheckJson(Buffer.concat(chunks, bytes), limit, 32);
  } catch {
    return invalidObservation();
  }
}

function makeGitHub(ctx, target, owner, repo, token, fetch) {
  const scope = `https://api.github.com/repos/${owner}/${repo}`;
  const branch = encodeURIComponent(target.branch);
  const headName = `silvermoon/landing/${ctx.candidate}`;
  const repoName = `${owner}/${repo}`;
  const exactRepo = (value) =>
    typeof value === "string" && value.toLowerCase() === repoName;

  async function request(path, { method = "GET", data } = {}) {
    const write = method !== "GET";
    if (write) await ctx.authorizeWrite();
    const signal = ctx.requestSignal();
    if (write) ctx.fence?.start();
    let response;
    try {
      response = await fetch(`${scope}${path}`, {
        method,
        redirect: "error",
        headers: {
          accept: "application/vnd.github+json",
          authorization: `Bearer ${token}`,
          "x-github-api-version": "2022-11-28",
          ...(write ? { "content-type": "application/json" } : {}),
        },
        ...(write ? { body: JSON.stringify(data) } : {}),
        signal,
      });
    } catch (error) {
      if (error instanceof TypeError || signal.aborted)
        stop(write ? "unknown-write" : "external-unavailable");
      throw error;
    }
    if (write && (response.ok || [401, 403, 404].includes(response.status)))
      ctx.fence?.settled();
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      if ([401, 403].includes(response.status)) deny("permission-denied");
      if (response.status === 404) deny("policy-denied");
      stop(write ? "unknown-write" : "external-unavailable");
    }
    let body;
    try {
      body = await responseJson(response);
    } catch (error) {
      if (signal.aborted || error instanceof TypeError)
        stop(write ? "unknown-write" : "external-unavailable");
      throw error;
    }
    return { body, link: response.headers.get("link") ?? "" };
  }

  async function pages(path, key) {
    const entries = [];
    let count;
    for (let page = 1; page <= 20; page++) {
      const separator = path.includes("?") ? "&" : "?";
      const { body, link } = await request(
        `${path}${separator}per_page=100&page=${page}`,
      );
      const list = key ? body?.[key] : body;
      if (!Array.isArray(list) || list.length > 100) invalidObservation();
      entries.push(...list);
      if (key) {
        if (
          !Number.isSafeInteger(body.total_count) ||
          body.total_count < entries.length ||
          (page > 1 && count !== body.total_count)
        )
          invalidObservation();
        count = body.total_count;
      }
      if (!/;\s*rel="next"/u.test(link)) {
        if (key && count !== entries.length) stop("evidence-incomplete");
        return entries;
      }
      if (list.length !== 100) stop("evidence-incomplete");
    }
    stop("evidence-incomplete");
  }

  async function policy() {
    const { body: repository } = await request("");
    if (!exactRepo(repository?.full_name)) invalidObservation();
    if (
      repository.archived !== false ||
      repository.disabled !== false ||
      repository.allow_merge_commit !== true
    )
      deny("policy-denied");
    // This profile supports classic protection only, without ruleset bypasses.
    const rules = await pages(`/rules/branches/${branch}`);
    if (rules.length) stop("policy-unsupported");
    const { body: protection } = await request(
      `/branches/${branch}/protection`,
    );
    const checks = protection?.required_status_checks;
    const reviews = protection?.required_pull_request_reviews;
    const bypass = reviews?.bypass_pull_request_allowances;
    const noBypass = (allowances) =>
      allowances === undefined ||
      (shape(allowances, ["users", "teams", "apps"]) &&
        Object.values(allowances).every(
          (list) => Array.isArray(list) && !list.length,
        ));
    if (
      !record(protection) ||
      checks?.strict !== true ||
      !Array.isArray(checks.checks) ||
      !Array.isArray(checks.contexts) ||
      checks.checks.length !== target.requiredChecks.length ||
      checks.contexts.length !== target.requiredChecks.length ||
      !target.requiredChecks.every(
        ({ name, appId }) =>
          checks.contexts.includes(name) &&
          checks.checks.some(
            (check) => check?.context === name && check.app_id === appId,
          ),
      ) ||
      protection.enforce_admins?.enabled !== true ||
      protection.allow_force_pushes?.enabled !== false ||
      protection.allow_deletions?.enabled !== false ||
      protection.required_linear_history?.enabled !== false ||
      protection.lock_branch?.enabled !== false ||
      !validId(reviews?.required_approving_review_count) ||
      reviews.dismiss_stale_reviews !== true ||
      !noBypass(bypass)
    )
      stop("policy-unsupported");
  }

  function validatePull(pr) {
    if (
      !validId(pr?.number) ||
      !["open", "closed"].includes(pr.state) ||
      pr.base?.ref !== target.branch ||
      !exactRepo(pr.base?.repo?.full_name) ||
      pr.head?.ref !== headName ||
      !exactRepo(pr.head?.repo?.full_name)
    )
      invalidObservation();
    if (observeSha(pr.head.sha, 40) !== ctx.candidate)
      stop("judgment-required");
    return pr;
  }

  async function pull() {
    const query = new URLSearchParams({
      state: "all",
      head: `${owner}:${headName}`,
    });
    const entries = await pages(`/pulls?${query}`);
    const matches = [];
    for (const pr of entries) {
      if (!validId(pr?.number) || typeof pr.base?.ref !== "string")
        invalidObservation();
      if (pr.base.ref === target.branch) matches.push(validatePull(pr));
    }
    if (matches.length > 1) stop("judgment-required");
    if (!matches.length) return null;
    return detail(matches[0].number);
  }

  async function detail(number) {
    const { body } = await request(`/pulls/${number}`);
    const pr = validatePull(body);
    if (pr.number !== number || typeof pr.merged !== "boolean")
      invalidObservation();
    return pr;
  }

  async function checks(sha) {
    const runs = await pages(
      `/commits/${sha}/check-runs?filter=latest`,
      "check_runs",
    );
    const observations = [];
    let pending = false;
    let missing = false;
    for (const { name, appId } of target.requiredChecks) {
      const matches = runs.filter(
        (run) =>
          run?.name === name &&
          run.app?.id === appId &&
          observeSha(run.head_sha, 40) === sha,
      );
      if (matches.length === 0) missing = true;
      if (matches.length > 1) stop("evidence-incomplete");
      if (matches.length !== 1) continue;
      const [run] = matches;
      if (!validId(run.id)) invalidObservation();
      if (
        ["queued", "in_progress", "pending", "requested", "waiting"].includes(
          run.status,
        )
      )
        pending = true;
      else if (run.status !== "completed") invalidObservation();
      else if (
        [
          "action_required",
          "cancelled",
          "failure",
          "neutral",
          "skipped",
          "stale",
          "timed_out",
          "startup_failure",
        ].includes(run.conclusion)
      )
        return { state: "failure" };
      else if (run.conclusion !== "success") invalidObservation();
      else
        observations.push({
          name,
          appId,
          sha,
          runId: run.id,
          conclusion: "success",
        });
    }
    return {
      state: pending ? "pending" : missing ? "missing" : "success",
      observations,
    };
  }

  return {
    headName,
    policy,
    pull,
    detail,
    checks,
    async create() {
      const { body } = await request("/pulls", {
        method: "POST",
        data: {
          title: `Land reviewed commit ${ctx.candidate}`,
          base: target.branch,
          head: headName,
          maintainer_can_modify: false,
        },
      });
      return validatePull(body).number;
    },
    async merge(number) {
      const { body } = await request(`/pulls/${number}/merge`, {
        method: "PUT",
        data: { sha: ctx.candidate, merge_method: "merge" },
      });
      if (body?.merged !== true) stop("unknown-write");
      return observeSha(body.sha, 40);
    },
  };
}

async function waitChecks(ctx, github, sha) {
  let delay = 5_000;
  for (;;) {
    const checks = await github.checks(sha);
    ctx.observed.ciState = checks.state;
    if (checks.state === "success") return checks.observations;
    if (ctx.mode === "observe") stop("interrupted");
    if (checks.state === "failure") stop("ci-failed");
    if (ctx.remaining() <= delay) stop("ci-timeout");
    await ctx.sleep(delay, ctx.signal);
    delay = Math.min(delay * 2, 30_000);
  }
}

function evidenceFor(ctx, target, candidate, initialTip, landing, checks = []) {
  const { tip, landedSha, method, prNumber, prChecks } = landing;
  const evidence = {
    upstream: {
      stageId: candidate.stageId,
      consensusId: candidate.consensusId,
      artifactCid: candidate.artifactCid,
    },
    candidate: candidate.sha,
    target: target.remote,
    branch: target.branch,
    initialTip,
    tip,
    landedSha,
    method,
    ...(prNumber ? { prNumber, prHeadSha: candidate.sha } : {}),
    checks,
    ...(prChecks ? { prChecks } : {}),
  };
  const summary = `Verified ${method} landing at ${landedSha}.`;
  return {
    outcome: "proposed",
    files: {
      "index.md": `# Landing evidence\n\n${summary}\n\nReviewed candidate: \`${ctx.candidate}\`.\n\nSee \`evidence.json\` for the upstream consensus, target and check results.\n`,
      "evidence.json": `${JSON.stringify(evidence, null, 2)}\n`,
    },
    summary,
  };
}

async function landedGitHub(
  ctx,
  github,
  history,
  ref,
  initialTip,
  tip,
  pr,
  { mergeSha, mergeNumber, prChecks } = {},
) {
  if (
    !(await history.has(ctx.candidate)) ||
    !(await history.contains(ctx.candidate, tip))
  )
    stop("evidence-incomplete");
  let prNumber;
  let landedSha = ctx.candidate;
  if (pr) {
    if (pr.merged !== true || pr.state !== "closed")
      stop("evidence-incomplete");
    landedSha = observeSha(pr.merge_commit_sha, 40);
    if (mergeSha && mergeSha !== landedSha) invalidObservation();
    if (
      !(await history.has(landedSha)) ||
      !(await history.contains(landedSha, tip))
    )
      stop("evidence-incomplete");
    const parents = await history.parents(landedSha);
    if (
      parents.length !== 2 ||
      parents[1] !== ctx.candidate ||
      ((mergeSha || mergeNumber) && parents[0] !== initialTip)
    )
      stop("evidence-incomplete");
    prNumber = pr.number;
    if (mergeNumber) {
      if (prNumber !== mergeNumber) stop("unknown-write");
      // The exact PR and merge parents prove completion, independently of CI.
      ctx.fence?.settled();
      ctx.observed.writeState = "confirmed";
    }
  } else if (tip !== ctx.candidate) stop("evidence-incomplete");
  ctx.step = "evidence";
  delete ctx.observed.ciState;
  const checks = await waitChecks(ctx, github, landedSha);
  const confirmedTip = await history.tip(ref);
  ctx.observed.tip = confirmedTip;
  if (!(await history.contains(landedSha, confirmedTip)))
    stop("evidence-incomplete");
  return {
    tip: confirmedTip,
    landedSha,
    method: mergeSha || mergeNumber ? "merged" : "already-present",
    prNumber,
    prChecks,
    checks,
  };
}

async function githubLanding(ctx, github, history, ref, initialTip, already) {
  const headRef = `refs/heads/${github.headName}`;
  ctx.step = "pull-request";
  let pr = await github.pull();
  const head = await history.tip(headRef, { optional: true, fetch: false });
  if (pr) ctx.observed.prNumber = pr.number;
  if (head && head !== ctx.candidate) stop("judgment-required");
  if (already)
    return landedGitHub(ctx, github, history, ref, initialTip, initialTip, pr);
  if (ctx.mode === "observe") stop("interrupted");
  if (pr && (pr.state !== "open" || pr.merged || !head || pr.draft !== false))
    stop("judgment-required");

  ctx.step = "prepare";
  if (head) await history.tip(headRef);
  const { alternate, fast } = await history.prepare(initialTip, ctx.workspace);
  // Strict protected checks require the reviewed revision to be up to date;
  // changing that revision to obtain a merge is outside this executor.
  if (!fast) stop("judgment-required");

  async function stable() {
    if ((await history.tip(ref)) !== initialTip) stop("judgment-required");
    const observed = await history.tip(headRef, {
      optional: true,
      fetch: false,
    });
    if (observed && observed !== ctx.candidate) stop("judgment-required");
    return observed;
  }
  async function readAfterUnknown(merge) {
    // Sample all affected identities without issuing a second write.
    ctx.observed.tip = await history.tip(ref);
    const actual = await github.pull();
    if (actual) ctx.observed.prNumber = actual.number;
    const actualHead = await history.tip(headRef, {
      optional: true,
      fetch: false,
    });
    if (actualHead && actualHead !== ctx.candidate) stop("judgment-required");
    if (
      actual?.merged &&
      (await history.has(ctx.candidate)) &&
      (await history.contains(ctx.candidate, ctx.observed.tip))
    ) {
      const verified = await landedGitHub(
        ctx,
        github,
        history,
        ref,
        initialTip,
        ctx.observed.tip,
        actual,
        merge,
      );
      ctx.observed.writeState = "confirmed";
      return verified;
    }
    stop("unknown-write");
  }
  async function write(call, merge) {
    try {
      return { value: await call() };
    } catch (error) {
      if (!ctx.isUnknown(error)) throw error;
      ctx.observed.writeState = "unknown";
      return { verified: await readAfterUnknown(merge) };
    }
  }

  if (!head) {
    ctx.step = "push";
    await github.policy();
    if ((await stable()) || (await github.pull())) stop("judgment-required");
    const result = await write(async () => {
      if (!(await history.push(headRef, alternate, ""))) stop("unknown-write");
    });
    if (result.verified) return result.verified;
    if ((await stable()) !== ctx.candidate) stop("unknown-write");
    ctx.observed.writeState = "confirmed";
  }
  if (!pr) {
    ctx.step = "pull-request";
    await github.policy();
    if ((await stable()) !== ctx.candidate || (await github.pull()))
      stop("judgment-required");
    const result = await write(() => github.create());
    if (result.verified) return result.verified;
    pr = await github.detail(result.value);
    ctx.observed.prNumber = pr.number;
    ctx.observed.writeState = "confirmed";
  }
  if (
    pr.state !== "open" ||
    pr.merged ||
    pr.draft !== false ||
    observeSha(pr.base.sha, 40) !== initialTip
  )
    stop("judgment-required");

  ctx.step = "checks";
  await waitChecks(ctx, github, ctx.candidate);
  ctx.step = "merge";
  await github.policy();
  const current = await github.pull();
  if (
    !current ||
    current.number !== pr.number ||
    current.state !== "open" ||
    current.merged ||
    current.draft !== false ||
    current.mergeable !== true ||
    current.mergeable_state !== "clean" ||
    observeSha(current.base.sha, 40) !== initialTip ||
    (await stable()) !== ctx.candidate
  )
    stop("judgment-required");
  const exactChecks = await github.checks(ctx.candidate);
  ctx.observed.ciState = exactChecks.state;
  if (exactChecks.state !== "success")
    stop(exactChecks.state === "failure" ? "ci-failed" : "evidence-incomplete");
  const result = await write(() => github.merge(pr.number), {
    mergeNumber: pr.number,
    prChecks: exactChecks.observations,
  });
  if (result.verified) return result.verified;
  ctx.observed.writeState = "confirmed";
  ctx.observed.tip = await history.tip(ref);
  return landedGitHub(
    ctx,
    github,
    history,
    ref,
    initialTip,
    ctx.observed.tip,
    await github.detail(pr.number),
    { mergeSha: result.value, prChecks: exactChecks.observations },
  );
}

export function createLandingExecutor({
  fetch = (...args) => globalThis.fetch(...args),
  scratchRoot,
  githubGitRemote,
  env = process.env,
  now = () => performance.now(),
  pause = (delay, signal) => sleep(delay, undefined, { signal }),
  budgetMs = 15 * 60_000,
  requestMs = 30_000,
} = {}) {
  return async function executeLanding({
    params,
    candidate,
    workspace,
    target,
    signal,
    mode = "execute",
    beforeWrite,
    fence,
    recoveredWriteState = "none",
    githubToken = env.SILVERMOON_PROPOSER_GITHUB_TOKEN,
  }) {
    const observed = { writeState: recoveredWriteState };
    let writeGuardFailed = false;
    let directory;
    const started = now();
    const deadline = AbortSignal.timeout(Math.min(budgetMs, 15 * 60_000));
    const task = signal ? AbortSignal.any([signal, deadline]) : deadline;
    const ctx = {
      mode,
      workspace,
      observed,
      fence,
      signal: task,
      step: "input",
      remaining: () => Math.min(budgetMs, 15 * 60_000) - (now() - started),
      sleep: pause,
      requestSignal() {
        task.throwIfAborted();
        return AbortSignal.any([
          task,
          AbortSignal.timeout(
            Math.max(
              1,
              Math.floor(Math.min(requestMs, 30_000, ctx.remaining())),
            ),
          ),
        ]);
      },
      async runGit(cwd, args, options) {
        const request = ctx.requestSignal();
        try {
          return await git(cwd, args, { ...options, signal: request });
        } catch (error) {
          if (request.aborted && !signal?.aborted) stop("external-unavailable");
          throw error;
        }
      },
      async authorizeWrite() {
        if (mode !== "execute" || typeof beforeWrite !== "function")
          deny("target-denied");
        task.throwIfAborted();
        try {
          await beforeWrite();
        } catch (error) {
          writeGuardFailed = true;
          throw error;
        }
        task.throwIfAborted();
      },
      isUnknown(error) {
        return (
          !writeGuardFailed &&
          !signal?.aborted &&
          error instanceof LandingStop &&
          ["unknown-write", "external-unavailable"].includes(error.message)
        );
      },
    };
    try {
      if (
        !capabilities.has(target) ||
        !shape(params, ["remote", "branch"]) ||
        target.remote !== params.remote ||
        target.branch !== params.branch
      )
        deny("target-denied");
      if (
        !shape(candidate, ["sha", "stageId", "consensusId", "artifactCid"]) ||
        !isCheckCommitSha(candidate.sha) ||
        candidate.stageId !== "implementation" ||
        !validId(candidate.consensusId) ||
        typeof candidate.artifactCid !== "string" ||
        !cidPattern.test(candidate.artifactCid) ||
        !["execute", "observe"].includes(mode) ||
        (target.mode === "github-pr" && candidate.sha.length !== 40)
      )
        deny("invalid-binding");
      ctx.candidate = candidate.sha;
      observed.candidate = candidate.sha;
      ctx.step = "target";
      task.throwIfAborted();
      let github;
      let remote = target.remote;
      let header;
      if (target.mode === "github-pr") {
        const [, owner, repo] = githubPattern.exec(remote);
        const token = githubToken;
        if (typeof token !== "string" || !/^[A-Za-z0-9_-]{1,512}$/u.test(token))
          deny("permission-denied");
        github = makeGitHub(ctx, target, owner, repo, token, fetch);
        remote = githubGitRemote ?? `https://github.com/${owner}/${repo}.git`;
        if (!githubGitRemote) {
          const basic = Buffer.from(`x-access-token:${token}`).toString(
            "base64",
          );
          header = { remote, value: `Authorization: Basic ${basic}` };
        }
      }
      const root =
        scratchRoot ??
        join(env.SILVERMOON_HOME || join(homedir(), ".silvermoon"), "landing");
      await mkdir(root, { mode: 0o700, recursive: true });
      const scratch = join(root, `attempt-${randomUUID()}`);
      await mkdir(scratch, { mode: 0o700 });
      directory = scratch;
      const history = makeHistory(ctx, directory, remote, header);
      await history.init();
      if (github) await github.policy();
      const ref = `refs/heads/${target.branch}`;
      const initialTip = await history.tip(ref);
      observed.tip = initialTip;
      const already =
        (await history.has(candidate.sha)) &&
        (await history.contains(candidate.sha, initialTip));
      if (github) {
        const landing = await githubLanding(
          ctx,
          github,
          history,
          ref,
          initialTip,
          already,
        );
        return evidenceFor(
          ctx,
          target,
          candidate,
          initialTip,
          landing,
          landing.checks,
        );
      }
      if (already)
        return evidenceFor(ctx, target, candidate, initialTip, {
          tip: initialTip,
          landedSha: candidate.sha,
          method: "already-present",
        });
      if (mode === "observe") stop("interrupted");
      ctx.step = "prepare";
      const { alternate, fast } = await history.prepare(initialTip, workspace);
      if (!fast) stop("not-fast-forward");
      ctx.step = "push";
      if ((await history.tip(ref)) !== initialTip) stop("judgment-required");
      let updated;
      try {
        updated = await history.push(ref, alternate, initialTip);
        observed.writeState =
          updated === "updated" ? "confirmed" : updated ? "none" : "unknown";
      } catch (error) {
        if (!ctx.isUnknown(error)) throw error;
        observed.writeState = "unknown";
      }
      ctx.step = "evidence";
      const tip = await history.tip(ref);
      observed.tip = tip;
      if (
        !(await history.has(candidate.sha)) ||
        !(await history.contains(candidate.sha, tip))
      )
        stop(
          observed.writeState === "unknown"
            ? "unknown-write"
            : "evidence-incomplete",
        );
      return evidenceFor(ctx, target, candidate, initialTip, {
        tip,
        landedSha: candidate.sha,
        method: updated === "updated" ? "fast-forward" : "already-present",
      });
    } catch (error) {
      if (writeGuardFailed) throw error;
      signal?.throwIfAborted();
      if (error instanceof LandingStop && error.denied)
        return { outcome: "denied", code: error.message };
      if (!(error instanceof LandingStop) && !deadline.aborted) throw error;
      const code =
        mode === "observe"
          ? "interrupted"
          : deadline.aborted &&
              ["checks", "evidence"].includes(ctx.step) &&
              observed.ciState
            ? "ci-timeout"
            : error instanceof LandingStop
              ? error.message
              : "external-unavailable";
      return {
        outcome: "fallback",
        diagnostic: {
          code,
          step: mode === "observe" ? "recovery" : ctx.step,
          observed,
        },
      };
    } finally {
      if (directory) await rm(directory, { recursive: true, force: true });
    }
  };
}

export const executeLanding = createLandingExecutor();
