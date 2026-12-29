import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { atomicWriteSync } from "./atomic-write.mjs";
import { checkDigest, shape } from "./check-json.mjs";
import { makeError } from "./errors.mjs";

const unknownWriter = () =>
  makeError(
    "MECHANICAL_WRITE_UNCONFIRMED",
    "A previous external write may still be in flight.",
  );
const positive = (n) => Number.isSafeInteger(n) && n > 0;

export function observeProposerWriter(path) {
  let state;
  try {
    state = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return "none";
    throw unknownWriter();
  }
  if (
    !shape(state, ["attemptSeq", "phase"], ["group"]) ||
    !positive(state.attemptSeq) ||
    (state.phase === "local"
      ? !positive(state.group)
      : state.phase !== "settled" || Object.hasOwn(state, "group"))
  )
    throw unknownWriter();
  if (state.phase === "local") {
    if (process.platform === "win32") throw unknownWriter();
    try {
      process.kill(-state.group, 0);
    } catch (error) {
      if (error.code === "ESRCH") return "unknown";
    }
    throw unknownWriter();
  }
  return "unknown";
}

export function proposerWriteFence(ledger, remote, attemptSeq) {
  const directory = join(ledger, ".proposer-writers");
  // PR head refs are shared by all landing branches in a repository.
  const path = join(directory, checkDigest(remote));

  function save(phase, group) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    atomicWriteSync(path, JSON.stringify({ attemptSeq, phase, group }), {
      mode: 0o600,
    });
  }
  return {
    observe: () => observeProposerWriter(path),
    start() {
      observeProposerWriter(path);
      // The intent is durable before Git spawn / HTTP send. A crash before
      // registering a process group is indistinguishable from an in-flight write.
      save("pending");
    },
    spawned(pid) {
      if (process.platform !== "win32" && positive(pid)) save("local", pid);
    },
    settled() {
      save("settled");
    },
  };
}
