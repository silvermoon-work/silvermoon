import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import {
  archiveError,
  assertArchiveSlug,
  parseUniqueJson,
  pathParts,
} from "./archive-format.mjs";
import {
  applyProjectIdentity,
  CURRENT_SEGMENT_FILENAME,
  loadLedgerState,
  readEvents,
} from "./events.mjs";
import { assertSafeCid, resolveLocalObject } from "./objects.mjs";
import { isObjectCid } from "./ipab-store.mjs";
import { OBJECT_INDEX } from "./object-index.mjs";
import { readProposerBundle } from "./proposer-contract.mjs";
import {
  assertAndonEventVersion,
  isCanonicalTaskId,
  reduceEvents,
} from "./tower.mjs";
import {
  extractAssetReferences,
  validateDeliverableName,
  validateRoleId,
  validateStageId,
} from "./validate.mjs";

const decode = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

function requireFile(path) {
  if (!lstatSync(path).isFile()) throw new Error("Expected a ledger file.");
}

function verifyBundle(root, required = true) {
  const path = join(root, ".bundle.yaml");
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat && !required) return;
  if (!stat?.isFile() || stat.size > 1024 ** 2)
    throw new Error("Invalid bundle manifest.");
  const manifest = parseYaml(decode.decode(readFileSync(path)), {
    maxAliasCount: 0,
  });
  requireFile(join(root, ...pathParts(manifest?.entry)));
  if (manifest.type !== undefined)
    requireFile(join(root, ...pathParts(manifest.type)));
}

function eventReferences(event, refs) {
  const p = event.payload;
  const checkTower = (spec) => {
    for (const stage of spec.stages) {
      if (
        validateStageId(stage.id) !== stage.id ||
        validateDeliverableName(stage.deliverable) !== stage.deliverable ||
        validateRoleId(stage.proposer) !== stage.proposer
      )
        throw new Error("Invalid stage path or role in ledger history.");
      pathParts(stage.deliverable);
      for (const approver of stage.approvers ?? [])
        if (approver !== "user" && validateRoleId(approver) !== approver)
          throw new Error("Invalid approver in ledger history.");
      for (const check of [
        ...(stage.checks ?? []),
        ...(stage.checkSlots ?? []),
      ])
        add(check.cid, { bundle: true });
      if (stage.mechanicalProposer != null)
        add(stage.mechanicalProposer.cid, { bundle: true, proposer: true });
    }
    for (const item of extractAssetReferences(spec))
      add(item.sourceCid, { path: item.path });
  };
  const add = (cid, { path, bundle = false, proposer = false } = {}) => {
    if (typeof cid !== "string" || assertSafeCid(cid) !== cid)
      throw new Error("Invalid ledger object reference.");
    if (!refs.has(cid)) refs.set(cid, { bundle: false, assets: new Set() });
    const ref = refs.get(cid);
    ref.bundle ||= bundle;
    if (proposer) ref.proposer = true;
    if (path !== undefined) ref.assets.add(pathParts(path).join("/"));
  };
  switch (event.type) {
    case "project.initialized":
      add(p.wikiCid, { bundle: true });
      break;
    case "wiki.updated":
    case "role.defined":
    case "template.defined":
      add(p.cid, { bundle: true });
      break;
    case "stage.proposed":
      add(p.artifactCid, { bundle: true });
      if (p.source === "mechanical")
        add(p.proposerCid, { bundle: true, proposer: true });
      for (const check of p.gatePlan?.checks ?? [])
        add(check.cid, { bundle: true });
      break;
    case "mechanical.started":
      add(p.proposerCid, { bundle: true, proposer: true });
      break;
    case "check.recorded":
      add(p.resultCid, { bundle: true });
      add(p.cid, { bundle: true });
      break;
    case "preset.imported":
      add(p.sourceCid);
      for (const item of [
        ...p.roles,
        ...p.templates,
        ...(p.roleMappings ?? []),
        ...(p.templateMappings ?? []),
      ])
        add(item.cid, { bundle: true });
      for (const template of p.templates) checkTower(template.towerSpec);
      break;
  }
  for (const item of p.assetReferences ?? [])
    add(item.sourceCid, { path: item.path });
  if (p.origin?.kind === "template")
    add(p.origin.templateCid, { bundle: true });
  if (p.towerSpec) checkTower(p.towerSpec);
  if (p.stage) checkTower({ stages: [p.stage] });
}

export function collectObjectReferences(events) {
  const refs = new Map();
  for (const event of events) eventReferences(event, refs);
  return refs;
}

export function replayArchiveLedger(root, { restoring = false } = {}) {
  const events = readEvents(root, { restoring });
  if (
    events[0]?.type !== "project.initialized" ||
    events.slice(1).some(({ type }) => type === "project.initialized")
  )
    throw new Error(
      "Expected exactly one project initialization at the start of history.",
    );
  const historySlug = assertArchiveSlug(
    events[0].payload.slug,
    "LEDGER_INVALID",
  );
  const raw = reduceEvents(events);
  const state = applyProjectIdentity(root, raw);
  return { historySlug, state, events };
}

export async function verifyLedger(
  root,
  manifest,
  slug,
  { restoring = false } = {},
) {
  try {
    if (lstatSync(join(root, OBJECT_INDEX), { throwIfNoEntry: false }))
      throw new Error(
        "Archives must contain object bytes, not an active IPAB index.",
      );
    for (const dir of [
      "events",
      "roles",
      "templates",
      "tasks",
      "wiki",
      "objects",
    ])
      if (!lstatSync(join(root, dir)).isDirectory())
        throw new Error("Missing ledger directory.");
    verifyBundle(root);
    verifyBundle(join(root, "wiki"));
    requireFile(join(root, "README.md"));
    for (const name of readdirSync(join(root, "events"))) {
      if (!/^(?:current|\d{6,}-\d{6,})\.jsonl$/.test(name))
        throw new Error("Unexpected event segment name.");
      const path = join(root, "events", name);
      requireFile(path);
      const text = decode.decode(readFileSync(path));
      if (
        name === CURRENT_SEGMENT_FILENAME &&
        text.length &&
        !text.endsWith("\n")
      )
        throw new Error("Current event segment is missing its final newline.");
      for (const line of text.split(/\r?\n/)) {
        if (!line.trim()) continue;
        const event = parseUniqueJson(line);
        if (
          !Number.isSafeInteger(event?.seq) ||
          typeof event.actor !== "string" ||
          typeof event.type !== "string" ||
          !Number.isFinite(Date.parse(event.ts)) ||
          !event.payload ||
          Array.isArray(event.payload) ||
          typeof event.payload !== "object"
        )
          throw new Error("Malformed ledger event.");
        assertAndonEventVersion(event);
      }
    }
    const { historySlug, state, events } = replayArchiveLedger(root, {
      restoring,
    });
    if (
      historySlug !== manifest.historySlug ||
      state.latestSeq !== manifest.latestSeq ||
      state.project.slug !== slug
    )
      throw new Error("Archive manifest does not match ledger history.");
    const refs = new Map();
    for (const event of events) {
      const { payload } = event;
      for (const id of [
        ...(event.type === "task.created" ? [payload.id] : []),
        ...(event.type !== "directive.added" && "taskId" in payload
          ? [payload.taskId]
          : []),
        ...(payload.parentId == null ? [] : [payload.parentId]),
        ...(payload.dependsOn ?? []),
        ...(payload.dependencies ?? []).map(({ taskId }) => taskId),
        ...(event.type === "project.waits.migrated"
          ? payload.mappings.flatMap(({ taskId, dependencies }) => [
              taskId,
              ...dependencies.map((edge) => edge.taskId),
            ])
          : []),
        ...(payload.relatedTo ?? []),
      ]) {
        if (!isCanonicalTaskId(id))
          throw new Error("Invalid task ID in event history.");
      }
      eventReferences(event, refs);
    }
    for (const task of state.tasks.values()) {
      if (!isCanonicalTaskId(task.id))
        throw new Error("Invalid task directory ID.");
      verifyBundle(join(root, "tasks", String(task.id)));
    }
    for (const [cid, { bundle, assets, proposer }] of refs) {
      const object = await resolveLocalObject(root, cid);
      if (proposer) await readProposerBundle(object, cid);
      else verifyBundle(object, bundle);
      for (const path of assets) {
        const stat = lstatSync(join(object, ...pathParts(path)));
        if (!(stat.isFile() || stat.isDirectory()))
          throw new Error("Missing or invalid tower asset.");
      }
    }
    for (const cid of readdirSync(join(root, "objects"))) {
      if (isObjectCid(cid) && !refs.has(cid))
        await resolveLocalObject(root, cid);
    }
    const loaded = loadLedgerState(root, { restoring });
    if (
      loaded.latestSeq !== state.latestSeq ||
      JSON.stringify(loaded.project) !== JSON.stringify(state.project) ||
      JSON.stringify([...loaded.tasks]) !== JSON.stringify([...state.tasks])
    )
      throw new Error("Restored ledger does not match full replay.");
    return state;
  } catch (cause) {
    if (cause.code === "ANDON_LEDGER_INCOMPATIBLE") throw cause;
    throw archiveError(
      "LEDGER_INVALID",
      "Project ledger failed full history or artifact verification.",
      { cause },
    );
  }
}
