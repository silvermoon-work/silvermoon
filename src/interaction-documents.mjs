import { basename, dirname, join } from "node:path";
import { computeBytesCid } from "./cid.mjs";
import { withExclusiveLock } from "./events.mjs";
import { interactionWriteHint, lstatIfPresent } from "./interaction-files.mjs";
import {
  commitPreferences,
  inspectPreferences,
  preferencesPath,
  preferencesReplacement,
  preferencesView,
  readPreferencesBytes,
} from "./preferences.mjs";
import {
  commitSoul,
  getUserSoulPath,
  isRegularSoulFile,
  readSoulBytes,
  soulReplacement,
  soulView,
} from "./soul.mjs";

const patchDecoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

function documentError(code, message, details) {
  return Object.assign(new Error(message), { code, details });
}

export function parseInteractionExpectedCid(value) {
  if (value === undefined) return undefined;
  if (value === "none") return null;
  // CIDv1 DAG-PB root with the UnixFS importer's standard 32-byte multihash.
  if (
    typeof value !== "string" ||
    value.length !== 59 ||
    !/^bafybei[a-z2-7]{51}[aeimquy4]$/.test(value)
  ) {
    throw documentError(
      "INVALID_EXPECTED_CID",
      "--expected-cid requires one canonical file CID or lowercase none.",
    );
  }
  return value;
}

function parsePatch(source) {
  const invalid = () =>
    documentError(
      "INVALID_PATCH",
      "Supply one JSON patch: append with text, replace with match and text, or delete with match. Values must be non-empty Unicode strings.",
    );
  let patch;
  try {
    patch = JSON.parse(source);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw invalid();
  }
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
    throw invalid();
  }
  const fields =
    patch.op === "append"
      ? ["text"]
      : patch.op === "replace"
        ? ["match", "text"]
        : patch.op === "delete"
          ? ["match"]
          : null;
  if (
    !fields ||
    Object.keys(patch).length !== fields.length + 1 ||
    fields.some(
      (key) =>
        !Object.hasOwn(patch, key) ||
        typeof patch[key] !== "string" ||
        !patch[key] ||
        !patch[key].isWellFormed(),
    )
  ) {
    throw invalid();
  }
  return patch;
}

function missingPatchDocument() {
  return documentError(
    "PATCH_DOCUMENT_MISSING",
    "Patch requires an existing document. To create it, use --from with --expected-cid none.",
  );
}

function applyPatch(bytes, patch) {
  if (bytes === null) throw missingPatchDocument();
  let body;
  try {
    body = patchDecoder.decode(bytes);
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    throw documentError(
      "INVALID_UTF8",
      "Save the document as UTF-8 before patching.",
    );
  }
  if (patch.op === "append") return body + patch.text;
  const start = body.indexOf(patch.match);
  if (start === -1) {
    throw documentError(
      "PATCH_TARGET_NOT_FOUND",
      "Patch match was not found. Check the original document text.",
    );
  }
  if (body.indexOf(patch.match, start + 1) !== -1) {
    throw documentError(
      "PATCH_TARGET_AMBIGUOUS",
      "Patch match occurs more than once. Use a unique fragment.",
    );
  }
  return (
    body.slice(0, start) +
    (patch.text ?? "") +
    body.slice(start + patch.match.length)
  );
}

function interactionDocument(command) {
  if (command.endsWith("-soul")) {
    const path = getUserSoulPath();
    return {
      path,
      inspect: () => isRegularSoulFile(path),
      read: (present) => readSoulBytes(path, present),
      view: (bytes) => soulView(path, bytes),
      replacement: soulReplacement,
      commit: (content, present) => {
        try {
          return commitSoul(path, content, present);
        } catch (cause) {
          throw Object.assign(
            documentError(
              content === null ? "CLEAR_FAILED" : "WRITE_FAILED",
              content === null
                ? "Check the Soul directory permissions and free space, then retry."
                : interactionWriteHint(cause),
            ),
            { cause },
          );
        }
      },
    };
  }
  const path = preferencesPath(command);
  return {
    path,
    inspect: () => inspectPreferences(command, path),
    read: (present) => readPreferencesBytes(command, path, present),
    view: preferencesView,
    replacement: preferencesReplacement,
    commit: (content, present) => commitPreferences(path, content, present),
  };
}

async function snapshotCid(bytes) {
  if (bytes === null) return null;
  try {
    return await computeBytesCid(bytes);
  } catch {
    throw documentError("CID_FAILED", "Could not compute the document CID.");
  }
}

export async function showInteractionDocument(command, json) {
  const document = interactionDocument(command);
  const bytes = document.read();
  const view = document.view(bytes);
  return json ? { ...view, cid: await snapshotCid(bytes) } : view;
}

function checkExpectedCid(command, expectedCid, headCid) {
  if (expectedCid !== undefined && expectedCid !== headCid) {
    throw documentError(
      "INTERACTION_CAS_CONFLICT",
      `Document changed. Re-read it with show-${command.slice(4)} --json, reconcile the edit, and retry with the current CID (or none if absent).`,
      { expectedCid, headCid },
    );
  }
}

export function prepareInteractionDocumentUpdate(command, expectedCid) {
  const document = interactionDocument(command);
  document.inspect();
  const home = dirname(document.path);
  const lockPath = join(home, `.${basename(document.path)}.lock`);
  return async ({ from, patch: source }) => {
    const patch = source === undefined ? null : parsePatch(source);
    const replacement = from === undefined ? null : document.replacement(from);

    if (patch || replacement === null) {
      let homeEntry;
      try {
        homeEntry = lstatIfPresent(home);
      } catch {
        throw documentError(
          "ACCESS_FAILED",
          "Check configuration directory permissions.",
        );
      }
      if (!homeEntry) {
        // The absence check is the linearization point for a nonexistent home.
        checkExpectedCid(command, expectedCid, null);
        if (patch) throw missingPatchDocument();
        return document.commit(null, false);
      }
    }

    let updateError;
    try {
      return await withExclusiveLock(lockPath, async ({ check }) => {
        try {
          const present = document.inspect();
          const bytes =
            patch || expectedCid !== undefined ? document.read(present) : null;
          if (expectedCid !== undefined) {
            checkExpectedCid(command, expectedCid, await snapshotCid(bytes));
          }
          const content = patch ? applyPatch(bytes, patch) : replacement;
          check();
          return document.commit(content, present);
        } catch (error) {
          updateError = error;
          throw error;
        }
      });
    } catch (error) {
      if (error === updateError) throw error;
      throw documentError(
        error?.code === "LOCK_TIMEOUT" ? "LOCK_TIMEOUT" : "LOCK_FAILED",
        "Could not lock the document. Check configuration directory permissions and retry.",
      );
    }
  };
}
