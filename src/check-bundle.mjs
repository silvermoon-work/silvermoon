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

const FILES = [".bundle-type.yaml", ".bundle.yaml", "check.json"];
const MAX_BUNDLE = 1024 * 1024;
const decode = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

function metadata(bytes) {
  const document = parseDocument(decode.decode(bytes), { schema: "core" });
  if (document.errors.length || document.warnings.length)
    throw checkError("CHECK_BUNDLE_METADATA");
  visit(document, (_, node) => {
    if (isAlias(node) || node?.tag || node?.anchor)
      throw checkError("CHECK_BUNDLE_METADATA");
  });
  return document.toJS({ maxAliasCount: 0 });
}

export async function readCheckBundle(directory, cid) {
  if (!lstatSync(directory).isDirectory())
    throw checkError("CHECK_BUNDLE_FILES");
  const names = readdirSync(directory).sort();
  if (
    names.length !== FILES.length ||
    names.some((name, i) => name !== FILES[i])
  )
    throw checkError("CHECK_BUNDLE_FILES");
  let left = MAX_BUNDLE;
  const entries = FILES.map((path) => {
    const file = join(directory, path);
    const info = lstatSync(file);
    if (!info.isFile() || info.nlink !== 1)
      throw checkError("CHECK_BUNDLE_FILES");
    const content = readRegularFile(file, {
      limit: path === "check.json" ? left : 4096,
    });
    left -= content.length;
    return { path, content };
  });
  if ((await computeDirectoryEntriesCid(entries)) !== cid)
    throw checkError("CHECK_BUNDLE_CID");
  const [type, manifest, check] = entries;
  const typeFields = metadata(type.content);
  const fields = metadata(manifest.content);
  if (
    !shape(typeFields, ["contentType"]) ||
    typeFields.contentType !== "application/json" ||
    !shape(fields, ["title", "entry", "type"], ["description"]) ||
    typeof fields.title !== "string" ||
    !fields.title ||
    (fields.description !== undefined &&
      typeof fields.description !== "string") ||
    fields.entry !== "check.json" ||
    fields.type !== ".bundle-type.yaml"
  )
    throw checkError("CHECK_BUNDLE_METADATA");
  const plan = parseCheckJson(check.content, left + check.content.length);
  compileCheckPlan(plan);
  return plan;
}

export async function loadCheckBundle(cid, { signal } = {}) {
  if ((await inspectIpabRetention(cid, { signal })).status !== "bound")
    throw checkError("CHECK_BUNDLE_RETENTION");
  const staging = await mkdtemp(join(tmpdir(), "silvermoon-check-"));
  try {
    const directory = join(staging, "tree");
    await checkoutIpabObject(cid, directory, { signal });
    const plan = await readCheckBundle(directory, cid);
    signal?.throwIfAborted();
    return plan;
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}
