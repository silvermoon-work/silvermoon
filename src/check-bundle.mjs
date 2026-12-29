import { lstatSync, readdirSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isAlias, parseDocument, visit } from "yaml";
import { computeDirectoryEntriesCid } from "./cid.mjs";
import { checkoutIpabObject, inspectIpabRetention } from "./ipab-store.mjs";
import { readRegularFile } from "./read-regular-file.mjs";
import { checkError, parseCheckJson, shape } from "./check-json.mjs";
import { compileCheckPlan } from "./check-plan.mjs";

const MAX_BUNDLE = 1024 * 1024;
const decode = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

function metadata(bytes, invalid) {
  let document;
  try {
    document = parseDocument(decode.decode(bytes), { schema: "core" });
  } catch {
    throw invalid("METADATA");
  }
  if (document.errors.length || document.warnings.length)
    throw invalid("METADATA");
  visit(document, (_, node) => {
    if (isAlias(node) || node?.tag || node?.anchor) throw invalid("METADATA");
  });
  return document.toJS({ maxAliasCount: 0 });
}

export async function readClosedJsonBundle(directory, cid, entry, kind) {
  const invalid = (suffix) => checkError(`${kind}_BUNDLE_${suffix}`);
  const files = [".bundle-type.yaml", ".bundle.yaml", entry];
  if (!lstatSync(directory).isDirectory()) throw invalid("FILES");
  const names = readdirSync(directory).sort();
  if (
    names.length !== files.length ||
    names.some((name, i) => name !== files[i])
  )
    throw invalid("FILES");
  let left = MAX_BUNDLE;
  const entries = files.map((path) => {
    const file = join(directory, path);
    const info = lstatSync(file);
    if (!info.isFile() || info.nlink !== 1) throw invalid("FILES");
    const content = readRegularFile(file, {
      limit: path === entry ? left : 4096,
    });
    left -= content.length;
    return { path, content };
  });
  if ((await computeDirectoryEntriesCid(entries)) !== cid) throw invalid("CID");
  const [type, manifest, json] = entries;
  const typeFields = metadata(type.content, invalid);
  const fields = metadata(manifest.content, invalid);
  if (
    !shape(typeFields, ["contentType"]) ||
    typeFields.contentType !== "application/json" ||
    !shape(fields, ["title", "entry", "type"], ["description"]) ||
    typeof fields.title !== "string" ||
    !fields.title ||
    (fields.description !== undefined &&
      typeof fields.description !== "string") ||
    fields.entry !== entry ||
    fields.type !== ".bundle-type.yaml"
  )
    throw invalid("METADATA");
  return parseCheckJson(json.content, left + json.content.length);
}

export async function readCheckBundle(directory, cid) {
  const plan = await readClosedJsonBundle(
    directory,
    cid,
    "check.json",
    "CHECK",
  );
  compileCheckPlan(plan);
  return plan;
}

export async function loadRetainedBundle(cid, { kind, signal, verify }) {
  if ((await inspectIpabRetention(cid, { signal })).status !== "bound")
    throw checkError(`${kind}_BUNDLE_RETENTION`);
  const staging = await mkdtemp(
    join(tmpdir(), `silvermoon-${kind.toLowerCase()}-`),
  );
  try {
    const directory = join(staging, "tree");
    return await checkoutIpabObject(cid, directory, {
      signal,
      verify,
    });
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

export function loadCheckBundle(cid, { signal } = {}) {
  return loadRetainedBundle(cid, {
    kind: "CHECK",
    signal,
    verify: readCheckBundle,
  });
}
