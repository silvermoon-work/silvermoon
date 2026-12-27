import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { sampleCheckFacts } from "../src/check-facts.mjs";
import { runCheckThread } from "../src/check-execution.mjs";

const planFor = async (name) =>
  JSON.parse(
    await readFile(
      new URL(
        `../presets/software-dev/checks/${name}/check.json`,
        import.meta.url,
      ),
    ),
  );
const run = async (plan, parameter, facts) =>
  JSON.parse(
    await runCheckThread(
      plan,
      JSON.stringify({ version: 1, parameter, facts }),
    ),
  );

test("landing facts use the explicitly allowed remote and branch, not local or other remote refs", async () => {
  const root = await mkdtemp(join(tmpdir(), "sm-check-remotes-"));
  const directory = join(root, "work");
  const a = join(root, "remote-a");
  const b = join(root, "remote-b");
  const shallow = join(root, "shallow");
  const git = (...args) =>
    execFileSync("git", args, {
      cwd: directory,
      encoding: "utf8",
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  try {
    await mkdir(directory);
    git("init", "-b", "primary");
    git("init", "--bare", a);
    git("init", "--bare", b);
    const commit = (message) =>
      git(
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.invalid",
        "-c",
        "commit.gpgsign=false",
        "-c",
        "core.hooksPath=.git/no-hooks",
        "commit",
        "--allow-empty",
        "-m",
        message,
      );
    commit("base");
    git("push", a, "HEAD:refs/heads/primary");
    commit("candidate");
    git("push", b, "HEAD:refs/heads/primary");
    const sha = git("rev-parse", "HEAD");
    git("update-ref", "refs/remotes/origin/primary", sha);
    git(
      "clone",
      "--bare",
      "--depth=1",
      "--branch=primary",
      pathToFileURL(b).href,
      shallow,
    );
    const proof = join(root, "implementation");
    await mkdir(proof);
    await writeFile(join(proof, "candidate.json"), JSON.stringify({ sha }));
    const plan = await planFor("landing");
    const snapshot = () => [
      git("rev-parse", "HEAD"),
      git("show-ref"),
      git("--git-dir", a, "show-ref"),
      git("--git-dir", b, "show-ref"),
    ];
    const before = snapshot();
    const verdict = async (
      remote,
      branch = "primary",
      allowedRemotes = [a, b],
    ) => {
      const parameter = { remote, branch };
      const facts = await sampleCheckFacts(plan.facts, {
        parameter,
        upstreamDirectory: proof,
        allowedRemotes,
        recheck: async () => {},
        signal: AbortSignal.timeout(15_000),
      });
      return run(plan, parameter, facts);
    };
    assert.equal((await verdict(a)).rules[0].code, "landing.notContained");
    assert.equal(await verdict(b), "PASS");
    // A draft's landing claim is not the candidate bound by upstream consensus.
    await writeFile(
      join(proof, "landing.json"),
      JSON.stringify({
        landedSha: git("--git-dir", a, "rev-parse", "refs/heads/primary"),
      }),
    );
    assert.equal((await verdict(a)).rules[0].code, "landing.notContained");
    await assert.rejects(verdict(a, "unknown"));
    await assert.rejects(
      verdict(join(root, "missing"), "primary", [join(root, "missing")]),
    );
    await assert.rejects(verdict(shallow, "primary", [shallow]));
    const unsafe = "https://synthetic:user@example.invalid/repo";
    await assert.rejects(verdict(unsafe, "primary", [unsafe]), {
      code: "CHECK_FACT_TARGET",
    });
    await assert.rejects(verdict(b, "primary", [a]), {
      code: "CHECK_FACT_TARGET",
    });
    assert.deepEqual(snapshot(), before);
    assert.equal(git("status", "--porcelain"), "");
    const implementation = await planFor("implementation");
    const checkWorktree = async () =>
      run(
        implementation,
        {},
        await sampleCheckFacts(implementation.facts, {
          cwd: directory,
          proposalDirectory: proof,
          recheck: async () => {},
          signal: AbortSignal.timeout(15_000),
        }),
      );
    assert.equal(await checkWorktree(), "PASS");
    await writeFile(join(directory, "untracked"), "untracked");
    assert.deepEqual((await checkWorktree()).rules[0].evidence, {
      head: sha,
      candidate: sha,
      clean: false,
    });
    const deliverable = await planFor("deliverable");
    const checkFiles = async () =>
      run(
        deliverable,
        {},
        await sampleCheckFacts(deliverable.facts, {
          proposalDirectory: proof,
          recheck: async () => {},
          signal: AbortSignal.timeout(15_000),
        }),
      );
    assert.deepEqual(
      (await checkFiles()).rules.map(({ code }) => code),
      ["deliverable.index", "deliverable.evidence"],
    );
    await writeFile(join(proof, "index.md"), "Candidate.");
    await writeFile(join(proof, "evidence.md"), "Checks passed.");
    assert.equal(await checkFiles(), "PASS");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
