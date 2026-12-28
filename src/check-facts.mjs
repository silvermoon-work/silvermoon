import { execFile } from "node:child_process";
import { lstatSync, readdirSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { promisify } from "node:util";
import { checkError, parseCheckJson, shape } from "./check-json.mjs";
import { readRegularFile } from "./read-regular-file.mjs";
import { checkPath } from "./check-plan.mjs";

const execute = promisify(execFile);
export const isCheckCommitSha = (value) =>
  typeof value === "string" && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u.test(value);
const git = async (cwd, args, signal) => {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) =>
      /^(?:path|pathext|systemroot|windir|temp|tmp|tmpdir)$/iu.test(key),
    ),
  );
  const { stdout } = await execute(
    "git",
    [
      "-c",
      "core.fsmonitor=false",
      "-c",
      "credential.helper=",
      "-c",
      "protocol.allow=never",
      ...args,
    ],
    {
      cwd,
      signal,
      windowsHide: true,
      maxBuffer: 1024 * 1024,
      env: {
        ...env,
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null",
        GIT_TERMINAL_PROMPT: "0",
        GIT_OPTIONAL_LOCKS: "0",
        GIT_NO_REPLACE_OBJECTS: "1",
      },
    },
  );
  return stdout.trim();
};

export function collectProposalFiles(root) {
  const out = [];
  let count = 0;
  function visit(dir, prefix, depth) {
    if (depth > 16 || !lstatSync(dir).isDirectory())
      throw checkError("CHECK_FACT_TREE");
    for (const basename of readdirSync(dir).sort()) {
      const path = prefix ? `${prefix}/${basename}` : basename;
      const full = join(dir, basename);
      if (
        ++count > 1024 ||
        !checkPath(path) ||
        basename.toLowerCase() === ".git"
      )
        throw checkError("CHECK_FACT_TREE");
      const entry = lstatSync(full);
      if (entry.isDirectory()) visit(full, path, depth + 1);
      else if (entry.isFile() && entry.nlink === 1) out.push(path);
      else throw checkError("CHECK_FACT_TREE");
    }
  }
  visit(root, "", 0);
  return out;
}

async function sampleWorktree(cwd, signal) {
  if (!cwd || !isAbsolute(cwd)) throw checkError("CHECK_FACT_WORKSPACE");
  const head = await git(cwd, ["rev-parse", "--verify", "HEAD"], signal);
  // Git status may otherwise invoke filters or inspect nested repositories.
  try {
    const filters = await git(
      cwd,
      [
        "config",
        "--includes",
        "--name-only",
        "--get-regexp",
        "^filter\\..*\\.(clean|smudge|process|required)$",
      ],
      signal,
    );
    if (filters) throw checkError("CHECK_FACT_WORKSPACE_POLICY");
  } catch (error) {
    if (error.code !== 1) throw error;
  }
  const entries = await git(cwd, ["ls-files", "--stage", "-z"], signal);
  if (/(?:^|\0)160000 /u.test(entries))
    throw checkError("CHECK_FACT_WORKSPACE_POLICY");
  const status = await git(
    cwd,
    ["status", "--porcelain=v1", "-z", "--untracked-files=all"],
    signal,
  );
  if (
    !isCheckCommitSha(head) ||
    head !== (await git(cwd, ["rev-parse", "--verify", "HEAD"], signal))
  )
    throw checkError("CHECK_FACT_DRIFT");
  return { head, clean: status === "" };
}

async function sampleTargetHistory(
  { remote, branch, sha: candidate },
  allowed,
  signal,
) {
  if (
    !isCheckCommitSha(candidate) ||
    typeof remote !== "string" ||
    !allowed.includes(remote) ||
    typeof branch !== "string" ||
    !/^[A-Za-z0-9][A-Za-z0-9._/-]{0,239}$/u.test(branch)
  )
    throw checkError("CHECK_FACT_TARGET");
  const local =
    isAbsolute(remote) &&
    !remote.startsWith("\\\\") &&
    !remote.startsWith("//");
  const url = local ? null : URL.parse(remote);
  if (
    !local &&
    (!url ||
      url.protocol !== "https:" ||
      !url.hostname ||
      url.username ||
      url.password ||
      url.search ||
      url.hash)
  )
    throw checkError("CHECK_FACT_TARGET");
  const directory = await mkdtemp(join(tmpdir(), "silvermoon-check-git-"));
  try {
    const ref = `refs/heads/${branch}`;
    const protocol = local ? "file" : "https";
    await git(directory, ["check-ref-format", ref], signal);
    await git(
      directory,
      [
        "init",
        "--bare",
        "--template=",
        `--object-format=${candidate.length === 40 ? "sha1" : "sha256"}`,
      ],
      signal,
    );
    await git(
      directory,
      [
        "-c",
        `protocol.${protocol}.allow=always`,
        "-c",
        "http.followRedirects=false",
        "fetch",
        "--no-tags",
        "--no-recurse-submodules",
        "--",
        remote,
        `${ref}:refs/check/tip`,
      ],
      signal,
    );
    const tip = await git(
      directory,
      ["rev-parse", "--verify", "refs/check/tip^{commit}"],
      signal,
    );
    if (
      !isCheckCommitSha(tip) ||
      (await git(
        directory,
        ["rev-parse", "--is-shallow-repository"],
        signal,
      )) !== "false"
    )
      throw checkError("CHECK_FACT_HISTORY");
    // Verify the complete reachable graph before classifying a missing candidate.
    await git(directory, ["rev-list", "--quiet", tip, "--"], signal);
    let exists = true;
    try {
      await git(directory, ["cat-file", "-e", `${candidate}^{commit}`], signal);
    } catch (error) {
      if (error.code !== 128) throw error;
      exists = false;
    }
    if (!exists) return { candidate, tip, contains: false };
    try {
      await git(
        directory,
        ["merge-base", "--is-ancestor", candidate, tip],
        signal,
      );
      return { candidate, tip, contains: true };
    } catch (error) {
      if (error.code !== 1) throw error;
      return { candidate, tip, contains: false };
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export function readCandidate(directory) {
  const proof = parseCheckJson(
    readRegularFile(join(directory, "candidate.json"), { limit: 4096 }),
    4096,
  );
  if (!shape(proof, ["sha"]) || !isCheckCommitSha(proof.sha))
    throw checkError("CHECK_FACT_CANDIDATE");
  return proof.sha;
}

export async function sampleCheckFacts(
  names,
  {
    proposalDirectory,
    cwd,
    parameter,
    allowedRemotes,
    upstreamDirectory,
    signal,
    recheck,
  },
) {
  const result = {};
  for (const name of names) {
    await recheck();
    signal.throwIfAborted();
    switch (name) {
      case "proposalFiles":
        result[name] = collectProposalFiles(proposalDirectory);
        break;
      case "worktree":
        result[name] = await sampleWorktree(cwd, signal);
        if (proposalDirectory)
          result[name].candidate = readCandidate(proposalDirectory);
        break;
      case "targetHistory": {
        const candidate = upstreamDirectory && readCandidate(upstreamDirectory);
        if (
          candidate &&
          parameter.sha !== undefined &&
          candidate !== parameter.sha
        )
          throw checkError("CHECK_FACT_CANDIDATE");
        result[name] = await sampleTargetHistory(
          { ...parameter, sha: candidate ?? parameter.sha },
          allowedRemotes,
          signal,
        );
        break;
      }
      default:
        throw checkError("CHECK_FACT_UNKNOWN");
    }
  }
  return result;
}
