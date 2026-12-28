import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import {
  assertReferencedSlotsUnchanged,
  effectiveChecks,
  gateSatisfied,
  normalizeAdditions,
  proposalGatePlan,
} from "./check-contract.mjs";
import { loadCheckBundle, readCheckBundle } from "./check-bundle.mjs";
import { readProposerBundle } from "./proposer-contract.mjs";
import {
  canonicalJson,
  checkDigest,
  checkError,
  parseCheckJson,
  shape,
} from "./check-json.mjs";
import {
  authorizeCheckRelease,
  checkRuntime,
  evaluateCheckInstance,
  recheckCheckResults,
} from "./check-lifecycle.mjs";
import { readRegularFile } from "./read-regular-file.mjs";
import { resolveWorkspaceRuntime } from "./workspace.mjs";
import { computeDirectoryCid } from "./cid.mjs";
import {
  ensureValidBundle,
  ensureValidStageBundle,
  parseFrontmatter,
  scaffoldProjectBundle,
  scaffoldTaskBundle,
  writeBundleManifest,
} from "./bundle.mjs";
import { recommendModel, readUserConfig } from "./config.mjs";
import {
  edgeKey,
  sortDependencies,
  wholeTaskDependencies,
} from "./dependency-graph.mjs";
import { assertDispatchSource } from "./dispatch-source.mjs";
import { currentStop, stageBasis } from "./stage-basis.mjs";
import {
  assertActiveDispatch,
  clearActiveDispatch,
} from "./active-dispatch.mjs";
import { makeError } from "./errors.mjs";
import {
  isLedgerInitialized,
  loadLedgerState,
  readEventsAfter,
  transact,
  withExclusiveLock,
} from "./events.mjs";
import {
  copyDirSync,
  resolveBoundObject,
  resolveObject,
  stageObject,
  storeObject,
  withObjectSnapshots,
} from "./objects.mjs";
import { readObjectIndex, writeObjectIndex } from "./object-index.mjs";
import { publishObjectViews } from "./object-views.mjs";
import { mechanicalHandoff } from "./proposer-state.mjs";
import { validateRoleSkillTree } from "./role-skills.mjs";
import {
  assertMasterTaskPriority,
  DEFAULT_TASK_PRIORITY,
  validateTaskPriority,
} from "./task-priority.mjs";
import { applyTagEdits, parseTagEdits } from "./task-tags.mjs";
import {
  assertStageDependencies,
  assertTaskNotClosed,
  changesStageContract,
  currentStageIndex,
  currentWorkerAction,
  evaluateDependencies,
  getMaxRelevantDirectiveSeq,
  getNearestActiveUpstreamConsensusId,
  getRetirableDirective,
  isCanonicalTaskId,
  isStageConsensusValid,
  basisChangeIndex,
  validateStageReason,
  isTerminalStatus,
  parseTaskResolution,
  requireEditableDependencyTask,
  validateTaskPriorityChange,
} from "./tower.mjs";
import {
  assertNoLegacyWaitFields,
  bindTowerParameters,
  extractAssetReferences,
  normalizeStageSpec,
  normalizeTaskTags,
  normalizeTowerSpec,
  normalizeWorkspaceSpec,
  validateRoleId,
  validateStageId,
  validateTowerSpec,
} from "./validate.mjs";

function resolveValidatedAckDirectiveSeq(
  state,
  taskId,
  role,
  ackDirectiveSeq,
  dispatchPreconditions,
  stageId,
) {
  if (dispatchPreconditions) {
    const requiredWatermark = dispatchPreconditions.directiveWatermarkSeq;
    if (
      typeof requiredWatermark !== "number" ||
      !Number.isSafeInteger(requiredWatermark) ||
      requiredWatermark < 0
    ) {
      throw makeError(
        "INVALID_DISPATCH_PRECONDITIONS",
        `Dispatch directiveWatermarkSeq must be a non-negative safe integer (got ${JSON.stringify(requiredWatermark)}).`,
      );
    }
    const maxRelevant = getMaxRelevantDirectiveSeq(
      state,
      taskId,
      role,
      dispatchPreconditions.stageId,
    );
    if (requiredWatermark !== maxRelevant) {
      throw makeError(
        requiredWatermark > maxRelevant
          ? "INVALID_DIRECTIVE_ACK"
          : "STALE_DISPATCH",
        `Dispatch directiveWatermarkSeq=${requiredWatermark} does not match latest applicable directive addition seq=${maxRelevant} for (${taskId}, ${role}).`,
        { requiredWatermark, maxRelevant },
      );
    }
    if (
      ackDirectiveSeq !== null &&
      ackDirectiveSeq !== undefined &&
      Number(ackDirectiveSeq) !== requiredWatermark
    ) {
      throw makeError(
        "INVALID_DIRECTIVE_ACK",
        `Cannot override Runner directiveWatermarkSeq=${requiredWatermark} with --ack-directives ${ackDirectiveSeq}.`,
        {
          requiredWatermark,
          provided: ackDirectiveSeq,
        },
      );
    }
    return requiredWatermark;
  }

  if (ackDirectiveSeq === null || ackDirectiveSeq === undefined) {
    return 0;
  }
  const num = Number(ackDirectiveSeq);
  if (!Number.isSafeInteger(num) || num < 0) {
    throw makeError(
      "INVALID_DIRECTIVE_ACK",
      `--ack-directives must be a non-negative safe integer (got ${ackDirectiveSeq}).`,
    );
  }
  const maxRelevant = getMaxRelevantDirectiveSeq(state, taskId, role, stageId);
  if (num > maxRelevant) {
    throw makeError(
      "INVALID_DIRECTIVE_ACK",
      `--ack-directives ${num} exceeds latest applicable directive addition seq=${maxRelevant} for (${taskId}, ${role}).`,
      { provided: num, maxRelevant },
    );
  }
  return num;
}

const REQUIRED_DISPATCH_KEYS = [
  "dispatchId",
  "taskId",
  "stageId",
  "action",
  "role",
  "roleCid",
  "dispatchEpoch",
  "towerRevision",
  "contractRevision",
  "approvalPolicyRevision",
  "expectedUpstreamConsensusId",
  "expectedProposalId",
  "workspaceRevision",
  "directiveWatermarkSeq",
  "basisCid",
];

function assertDispatchPreconditions(
  state,
  task,
  stage,
  stageIdx,
  action,
  role,
  pre,
) {
  if (!pre) return;

  const missingKeys = REQUIRED_DISPATCH_KEYS.filter(
    (k) => !(k in pre) || pre[k] === undefined,
  );
  if (missingKeys.length > 0) {
    throw makeError(
      "INVALID_DISPATCH_PRECONDITIONS",
      `Dispatch preconditions missing required fields: ${missingKeys.join(", ")}.`,
      { missingKeys },
    );
  }

  const mismatches = [];
  if (pre.basisCid !== stageBasis(state._raw, task, stageIdx)) {
    mismatches.push("stage basis changed");
  }
  if (String(pre.taskId) !== String(task.id)) {
    mismatches.push(`taskId: expected=${pre.taskId}, actual=${task.id}`);
  }
  if (String(pre.stageId) !== stage.stageId) {
    mismatches.push(
      `stageId: expected=${pre.stageId}, actual=${stage.stageId}`,
    );
  }
  if (String(pre.action) !== action) {
    mismatches.push(`action: expected=${pre.action}, actual=${action}`);
  }
  if (String(pre.role) !== role) {
    mismatches.push(`role: expected=${pre.role}, actual=${role}`);
  }
  if (state.roles.get(role)?.cid !== pre.roleCid) {
    mismatches.push(
      `roleCid: expected=${pre.roleCid}, actual=${state.roles.get(role)?.cid || null}`,
    );
  }
  if (Number(pre.dispatchEpoch) !== task.dispatchEpoch) {
    mismatches.push(
      `dispatchEpoch: expected=${pre.dispatchEpoch}, actual=${task.dispatchEpoch}`,
    );
  }
  if (Number(pre.towerRevision) !== task.towerRevision) {
    mismatches.push(
      `towerRevision: expected=${pre.towerRevision}, actual=${task.towerRevision}`,
    );
  }
  if (Number(pre.contractRevision) !== stage.contractRevision) {
    mismatches.push(
      `contractRevision: expected=${pre.contractRevision}, actual=${stage.contractRevision}`,
    );
  }
  if (Number(pre.approvalPolicyRevision) !== stage.approvalPolicyRevision) {
    mismatches.push(
      `approvalPolicyRevision: expected=${pre.approvalPolicyRevision}, actual=${stage.approvalPolicyRevision}`,
    );
  }
  if (Number(pre.workspaceRevision) !== task.workspaceRevision) {
    mismatches.push(
      `workspaceRevision: expected=${pre.workspaceRevision}, actual=${task.workspaceRevision}`,
    );
  }
  const actualUpstream = getNearestActiveUpstreamConsensusId(task, stageIdx);
  const expectedUpstream =
    pre.expectedUpstreamConsensusId === null ||
    pre.expectedUpstreamConsensusId === "null" ||
    pre.expectedUpstreamConsensusId === ""
      ? null
      : Number(pre.expectedUpstreamConsensusId);
  if (expectedUpstream !== actualUpstream) {
    mismatches.push(
      `expectedUpstreamConsensusId: expected=${expectedUpstream}, actual=${actualUpstream}`,
    );
  }
  const expectedProp =
    pre.expectedProposalId === null ||
    pre.expectedProposalId === "null" ||
    pre.expectedProposalId === ""
      ? null
      : Number(pre.expectedProposalId);
  if (expectedProp !== stage.currentProposalId) {
    mismatches.push(
      `expectedProposalId: expected=${expectedProp}, actual=${stage.currentProposalId}`,
    );
  }
  const dispatchedWatermark = pre.directiveWatermarkSeq;
  if (
    typeof dispatchedWatermark !== "number" ||
    !Number.isSafeInteger(dispatchedWatermark) ||
    dispatchedWatermark < 0
  ) {
    throw makeError(
      "INVALID_DISPATCH_PRECONDITIONS",
      `Dispatch directiveWatermarkSeq must be a non-negative safe integer (got ${JSON.stringify(dispatchedWatermark)}).`,
    );
  }
  const actualMaxDir = getMaxRelevantDirectiveSeq(
    state,
    task.id,
    role,
    stage.stageId,
  );
  if (dispatchedWatermark > actualMaxDir) {
    throw makeError(
      "INVALID_DIRECTIVE_ACK",
      `Dispatch directiveWatermarkSeq=${dispatchedWatermark} exceeds latest applicable directive addition seq=${actualMaxDir} for (${task.id}, ${role}).`,
      { dispatchedWatermark, actualMaxDir },
    );
  }
  if (dispatchedWatermark < actualMaxDir) {
    mismatches.push(
      `directiveWatermarkSeq: dispatchedAt=${dispatchedWatermark}, latestRelevant=${actualMaxDir}`,
    );
  }

  if (mismatches.length > 0) {
    throw makeError(
      "STALE_DISPATCH",
      `In-flight dispatch is stale and rejected (draft preserved): ${mismatches.join("; ")}`,
      {
        dispatchId: pre.dispatchId || null,
        taskId: task.id,
        stageId: stage.stageId,
        mismatches,
      },
    );
  }
}

function readRoleFromDir(roleDir, overrides = {}) {
  const indexPath = join(roleDir, "index.md");
  if (!existsSync(indexPath)) {
    throw new Error(`Role directory missing index.md: ${roleDir}`);
  }
  const raw = readFileSync(indexPath, "utf8");
  const { meta } = parseFrontmatter(raw);
  const id = validateRoleId(
    overrides.id || meta.id || overrides.fallbackId || basename(roleDir),
  );
  const title = String(overrides.title || meta.title || id).trim();
  const summary = String(overrides.summary || meta.summary || "").trim();
  const modelProfile = String(
    overrides.modelProfile || meta.modelProfile || "balanced",
  ).trim();
  return {
    id,
    title,
    summary,
    modelProfile,
  };
}

function readTemplateFromDir(templateDir, overrides = {}) {
  const tplJsonPath = join(templateDir, "template.json");
  if (!existsSync(tplJsonPath)) {
    throw new Error(`Template directory missing template.json: ${templateDir}`);
  }
  const raw = parseCheckJson(readFileSync(tplJsonPath), 1024 * 1024);
  if (raw.schemaVersion !== undefined && raw.schemaVersion !== 1) {
    throw new Error(
      `Unsupported template schemaVersion ${raw.schemaVersion} in ${tplJsonPath}.`,
    );
  }
  const id = String(
    overrides.id || raw.id || overrides.fallbackId || basename(templateDir),
  ).trim();
  if (!id) {
    throw new Error(`Template id cannot be empty (${tplJsonPath}).`);
  }
  return {
    id,
    title: String(overrides.title || raw.title || id).trim(),
    description: String(overrides.description || raw.description || "").trim(),
    workspace: raw.workspace || { mode: "none" },
    rawSpec: raw,
  };
}

async function resolveTowerInput(state, ledgerDir, { templateId, towerJson }) {
  if (templateId && towerJson) {
    throw new Error("Specify either --template or --tower, not both.");
  }
  if (templateId) {
    const tpl = state.templates.get(templateId);
    if (!tpl) {
      throw new Error(`Unknown template "${templateId}".`);
    }
    const towerSpec = normalizeTowerSpec(tpl.towerSpec, {
      templateCid: tpl.cid,
    });
    await validateTowerSpec(towerSpec, { roles: state.roles, ledgerDir });
    const assetReferences = extractAssetReferences(towerSpec);
    return {
      towerSpec,
      origin: { kind: "template", templateId: tpl.id, templateCid: tpl.cid },
      assetReferences,
      templateWorkspace: tpl.workspace || { mode: "none" },
    };
  }
  if (towerJson) {
    const parsed =
      typeof towerJson === "string"
        ? parseCheckJson(towerJson, 1024 * 1024)
        : towerJson;
    const towerSpec = normalizeTowerSpec(parsed);
    await validateTowerSpec(towerSpec, { roles: state.roles, ledgerDir });
    const assetReferences = extractAssetReferences(towerSpec);
    return {
      towerSpec,
      origin: { kind: "custom" },
      assetReferences,
      templateWorkspace: parsed.workspace || { mode: "none" },
    };
  }
  return null;
}

function parseRenameMap(renames = []) {
  const map = new Map();
  for (const entry of renames) {
    const idx = String(entry).indexOf("=");
    if (idx <= 0 || idx === entry.length - 1) {
      throw new Error(
        `Invalid --rename "${entry}". Expected format: oldId=newId.`,
      );
    }
    const oldId = entry.slice(0, idx).trim();
    const newId = entry.slice(idx + 1).trim();
    if (!oldId || !newId) {
      throw new Error(
        `Invalid --rename "${entry}". Expected format: oldId=newId.`,
      );
    }
    if (map.has(oldId) && map.get(oldId) !== newId) {
      throw new Error(`Conflicting --rename targets for "${oldId}".`);
    }
    map.set(oldId, newId);
  }
  return map;
}

function resolvePresetTargets(sourceIds, renameMap, entity) {
  const sourcesByTarget = new Map();
  return sourceIds.map((sourceId) => {
    const renamed = renameMap.get(sourceId) || sourceId;
    const targetId = entity === "role" ? validateRoleId(renamed) : renamed;
    if (sourcesByTarget.has(targetId)) {
      const previous = sourcesByTarget.get(targetId);
      throw makeError(
        "PRESET_CONFLICT",
        `Conflicting --rename targets: preset ${entity} IDs "${previous}" and "${sourceId}" both target "${targetId}". Give each ${entity} a distinct target ID.`,
      );
    }
    sourcesByTarget.set(targetId, sourceId);
    return { sourceId, targetId };
  });
}

function remapTowerRoles(rawSpec, roleRenameMap) {
  if (!roleRenameMap || roleRenameMap.size === 0) return rawSpec;
  const copy = JSON.parse(JSON.stringify(rawSpec));
  for (const s of copy.stages || []) {
    if (roleRenameMap.has(s.proposer)) {
      s.proposer = roleRenameMap.get(s.proposer);
    }
    if (Array.isArray(s.approvers)) {
      s.approvers = s.approvers.map((a) =>
        roleRenameMap.has(a) ? roleRenameMap.get(a) : a,
      );
    }
  }
  return copy;
}

function resolveWorkspaceForTask(explicitWs, templateWs) {
  if (explicitWs) {
    return normalizeWorkspaceSpec(explicitWs);
  }
  if (templateWs && templateWs.mode && templateWs.mode !== "none") {
    if (templateWs.path) {
      return normalizeWorkspaceSpec(templateWs);
    }
    // Template specifies git-worktree/dir without path; keep mode with path=null until set-workspace or activate
    return { mode: templateWs.mode, path: null };
  }
  return { mode: "none" };
}

function assertWorkspaceReadyForActivation(ws) {
  if (!ws || ws.mode === "none") return;
  if ((ws.mode === "dir" || ws.mode === "git-worktree") && !ws.path) {
    throw new Error(
      `Task workspace mode "${ws.mode}" requires a valid --workspace-path before activation.`,
    );
  }
  normalizeWorkspaceSpec(ws);
}

// ============================================================================
// 1. RegisterDefinition: Project, Preset, Role, Model, Template
// ============================================================================

export async function initProject({ ledgerDir, slug, goal }) {
  return withProjectInitialization(ledgerDir, (stage) =>
    initializeProject({ ledgerDir: stage, slug, goal }),
  );
}

async function initializeProject({ ledgerDir, slug, goal }) {
  const absLedger = resolve(ledgerDir);
  if (isLedgerInitialized(absLedger)) {
    throw new Error(`Project ledger already initialized: ${absLedger}`);
  }
  scaffoldProjectBundle(absLedger, { slug, goal });
  writeObjectIndex(absLedger);
  const wikiObj = await storeObject(absLedger, join(absLedger, "wiki"));

  const { events, state } = await transact(absLedger, () => ({
    events: [
      {
        type: "project.initialized",
        actor: "silvermoon",
        payload: { slug, goal, wikiCid: wikiObj.cid, waitModel: 2 },
      },
    ],
  }));

  return {
    ledgerDir: absLedger,
    slug,
    goal,
    wikiCid: wikiObj.cid,
    seq: events[0].seq,
    state,
  };
}

function assertPresetRoleDirectory(path, { optional = false } = {}) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat && optional) return false;
  if (!stat?.isDirectory())
    throw new Error(`${path}: expected a real preset role directory.`);
  return true;
}

function validatePresetRoleTrees(presetDir) {
  const rolesDir = join(presetDir, "roles");
  const directories = new Set();
  if (assertPresetRoleDirectory(rolesDir, { optional: true })) {
    for (const entry of readdirSync(rolesDir, { withFileTypes: true })) {
      if (entry.isDirectory() || entry.isSymbolicLink()) {
        const path = join(rolesDir, entry.name);
        assertPresetRoleDirectory(path);
        validateRoleSkillTree(path);
        directories.add(entry.name);
      }
    }
  }
  return directories;
}

async function importPresetImpl({
  ledgerDir,
  presetRef,
  skillRoot,
  onConflict = "fail",
  renames = [],
}) {
  const absLedger = resolve(ledgerDir);
  let presetDir = resolve(presetRef);
  if (!existsSync(presetDir) && skillRoot) {
    const builtinCandidate = join(skillRoot, "presets", presetRef);
    if (existsSync(builtinCandidate)) {
      presetDir = builtinCandidate;
    }
  }
  if (!existsSync(presetDir) || !statSync(presetDir).isDirectory()) {
    throw new Error(`Preset directory not found: ${presetRef}`);
  }
  validatePresetRoleTrees(presetDir);
  presetDir = await stageObject(presetDir);
  const packPath = join(presetDir, "pack.json");
  if (!existsSync(packPath)) {
    throw new Error(`Invalid preset bundle (missing pack.json): ${presetDir}`);
  }
  const pack = parseCheckJson(readFileSync(packPath), 1024 * 1024);
  if (pack.schemaVersion !== 1 || !pack.id) {
    throw new Error(`Invalid pack.json in ${presetDir}`);
  }
  for (const [field, kind, verify] of [
    ["checks", "CHECK", readCheckBundle],
    ["proposers", "PROPOSER", readProposerBundle],
  ]) {
    if (pack[field] === undefined) continue;
    if (
      !pack[field] ||
      typeof pack[field] !== "object" ||
      Array.isArray(pack[field])
    )
      throw checkError(`${kind}_PRESET_MANIFEST`);
    for (const [name, cid] of Object.entries(pack[field])) {
      if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/u.test(name))
        throw checkError(`${kind}_PRESET_MANIFEST`);
      const directory = join(presetDir, field, name);
      await verify(directory, cid);
      if ((await storeObject(absLedger, directory)).cid !== cid)
        throw checkError(`${kind}_BUNDLE_CID`);
    }
  }

  const renameMap = parseRenameMap(renames);
  const presetIds = new Set([...(pack.roles || []), ...(pack.templates || [])]);
  for (const id of renameMap.keys()) {
    if (!presetIds.has(id)) {
      throw new Error(
        `Unknown --rename source "${id}". Use an ID from the preset.`,
      );
    }
  }
  const roleTargets = resolvePresetTargets(pack.roles || [], renameMap, "role");
  const templateTargets = resolvePresetTargets(
    pack.templates || [],
    renameMap,
    "template",
  );
  const roleDirectories = validatePresetRoleTrees(presetDir);
  for (const { sourceId } of roleTargets) {
    if (!roleDirectories.has(sourceId)) {
      throw new Error(
        `Missing preset role directory: ${JSON.stringify(sourceId)}.`,
      );
    }
  }
  const stagedRoles = [];
  for (const { sourceId, targetId } of roleTargets) {
    const rDir = join(presetDir, "roles", sourceId);
    ensureValidBundle(rDir, {
      fallbackTitle: `Role: ${sourceId}`,
      fallbackEntry: "index.md",
    });
    const obj = await storeObject(absLedger, rDir);
    const meta = readRoleFromDir(rDir, { id: targetId });
    stagedRoles.push({
      sourceId,
      targetId,
      cid: obj.cid,
      objectDir: obj.objectDir,
      meta,
    });
  }

  const stagedTemplates = [];
  for (const { sourceId, targetId } of templateTargets) {
    if (
      typeof sourceId !== "string" ||
      !/^[a-z0-9][a-z0-9_-]*$/i.test(sourceId)
    )
      throw new Error(
        `Invalid preset template directory: ${JSON.stringify(sourceId)}.`,
      );
    const tDir = join(presetDir, "templates", sourceId);
    ensureValidBundle(tDir, {
      fallbackTitle: `Template: ${sourceId}`,
      fallbackEntry: "template.json",
      contentType: "application/json",
    });
    const obj = await storeObject(absLedger, tDir);
    const meta = readTemplateFromDir(tDir, { id: targetId });
    stagedTemplates.push({
      sourceId,
      targetId,
      cid: obj.cid,
      objectDir: obj.objectDir,
      meta,
    });
  }
  const presetObj = await storeObject(absLedger, presetDir, {
    bundle: existsSync(join(presetDir, ".bundle.yaml")),
  });
  const { events, result } = await publishObjectViews(
    absLedger,
    async (state) => {
      const roleMappings = [];
      const rolesToCommit = [];
      const mergedRoles = new Map(state.roles);

      for (const sr of stagedRoles) {
        const existing = state.roles.get(sr.targetId);
        if (existing) {
          if (existing.cid === sr.cid && existing.status === "active") {
            roleMappings.push({
              sourceId: sr.sourceId,
              targetId: sr.targetId,
              cid: sr.cid,
              action: "reused",
            });
            continue;
          }
          if (onConflict === "reuse") {
            roleMappings.push({
              sourceId: sr.sourceId,
              targetId: sr.targetId,
              cid: existing.cid,
              action: "reused",
            });
            continue;
          }
          if (onConflict !== "overwrite") {
            throw makeError(
              "PRESET_CONFLICT",
              `Role conflict on "${sr.targetId}" (existing cid=${existing.cid}, incoming cid=${sr.cid}). Pass --on-conflict reuse|overwrite or --rename ${sr.sourceId}=<newId>.`,
              {
                entity: "role",
                id: sr.targetId,
                existingCid: existing.cid,
                incomingCid: sr.cid,
              },
            );
          }
        }
        const roleRec = {
          id: sr.targetId,
          title: sr.meta.title,
          summary: sr.meta.summary,
          modelProfile: sr.meta.modelProfile,
          cid: sr.cid,
          status: "active",
        };
        rolesToCommit.push(roleRec);
        mergedRoles.set(sr.targetId, roleRec);
        roleMappings.push({
          sourceId: sr.sourceId,
          targetId: sr.targetId,
          cid: sr.cid,
          action: existing ? "overwritten" : "imported",
        });
      }

      const templateMappings = [];
      const templatesToCommit = [];
      for (const st of stagedTemplates) {
        const existing = state.templates.get(st.targetId);
        if (existing) {
          if (existing.cid === st.cid) {
            templateMappings.push({
              sourceId: st.sourceId,
              targetId: st.targetId,
              cid: st.cid,
              action: "reused",
            });
            continue;
          }
          if (onConflict === "reuse") {
            templateMappings.push({
              sourceId: st.sourceId,
              targetId: st.targetId,
              cid: existing.cid,
              action: "reused",
            });
            continue;
          }
          if (onConflict !== "overwrite") {
            throw makeError(
              "PRESET_CONFLICT",
              `Template conflict on "${st.targetId}" (existing cid=${existing.cid}, incoming cid=${st.cid}). Pass --on-conflict reuse|overwrite or --rename ${st.sourceId}=<newId>.`,
              {
                entity: "template",
                id: st.targetId,
                existingCid: existing.cid,
                incomingCid: st.cid,
              },
            );
          }
        }
        const remapped = remapTowerRoles(st.meta.rawSpec, renameMap);
        const towerSpec = normalizeTowerSpec(remapped, {
          templateCid: st.cid,
          roleRenameMap: renameMap,
        });
        await validateTowerSpec(towerSpec, {
          roles: mergedRoles,
          ledgerDir: absLedger,
        });
        templatesToCommit.push({
          id: st.targetId,
          title: st.meta.title,
          description: st.meta.description,
          cid: st.cid,
          workspace: st.meta.workspace,
          towerSpec,
        });
        templateMappings.push({
          sourceId: st.sourceId,
          targetId: st.targetId,
          cid: st.cid,
          action: existing ? "overwritten" : "imported",
        });
      }

      return {
        events: [
          {
            type: "preset.imported",
            actor: "silvermoon",
            payload: {
              id: pack.id,
              title: pack.title || pack.id,
              sourceCid: presetObj.cid,
              roleMappings,
              templateMappings,
              roles: rolesToCommit,
              templates: templatesToCommit,
            },
          },
        ],
        result: {
          presetId: pack.id,
          sourceCid: presetObj.cid,
          roleMappings,
          templateMappings,
        },
        views: [
          ...rolesToCommit.map(({ id, cid }) => ({
            parts: ["roles", id],
            cid,
            source: stagedRoles.find(({ targetId }) => targetId === id)
              .objectDir,
          })),
          ...templatesToCommit.map(({ id, cid }) => ({
            parts: ["templates", id],
            cid,
            source: stagedTemplates.find(({ targetId }) => targetId === id)
              .objectDir,
          })),
        ],
      };
    },
  );

  return { ...result, seq: events[0].seq };
}

async function exportPresetImpl({
  ledgerDir,
  outputDir,
  id,
  title,
  description = "",
  defaultTemplate = null,
  defaultTaskKind = "task",
}) {
  const absLedger = resolve(ledgerDir);
  const finalOut = resolve(outputDir);
  const state = loadLedgerState(absLedger);
  const index = readObjectIndex(absLedger);
  if (!index)
    throw makeError(
      "OBJECT_MIGRATION_REQUIRED",
      "Run migrate-objects offline before exporting from this legacy ledger.",
    );
  const occupied = () =>
    makeError(
      "PRESET_EXPORT_DESTINATION",
      `${finalOut}: use an empty export directory; the destination must not change during export.`,
    );
  const original = lstatSync(finalOut, { throwIfNoEntry: false });
  if (original && (!original.isDirectory() || readdirSync(finalOut).length))
    throw occupied();
  const parent = dirname(finalOut);
  mkdirSync(parent, { recursive: true });
  const absOut = await stageObject(null, parent);

  const activeRoles = [...state.roles.values()].filter(
    (r) => r.status === "active",
  );
  const templates = [...state.templates.values()];

  const rolesDir = join(absOut, "roles");
  const checks = {};
  const proposers = {};
  const exportBundle = async (cid, manifest, directory, verify) => {
    if (Object.hasOwn(manifest, cid)) return;
    const path = await resolveObject(absLedger, cid, { fresh: true });
    await verify(path, cid);
    const bundleDir = join(absOut, directory);
    mkdirSync(bundleDir, { recursive: true });
    copyDirSync(path, join(bundleDir, cid));
    manifest[cid] = cid;
  };
  mkdirSync(rolesDir);
  mkdirSync(join(absOut, "templates"));
  for (const r of activeRoles) {
    const objDir = await resolveObject(absLedger, r.cid);
    validateRoleSkillTree(objDir);
    copyDirSync(objDir, join(rolesDir, r.id));
  }
  for (const t of templates) {
    const objDir = await resolveObject(absLedger, t.cid);
    copyDirSync(objDir, join(absOut, "templates", t.id));
    for (const stage of t.towerSpec.stages) {
      for (const { cid } of [
        ...(stage.checks ?? []),
        ...(stage.checkSlots ?? []),
      ]) {
        await exportBundle(cid, checks, "checks", readCheckBundle);
      }
      if (stage.mechanicalProposer !== undefined)
        await exportBundle(
          stage.mechanicalProposer.cid,
          proposers,
          "proposers",
          readProposerBundle,
        );
    }
  }

  const presetId = id || state.project?.slug || "exported-preset";
  const pack = {
    schemaVersion: 1,
    id: presetId,
    title: title || presetId,
    description:
      description ||
      `Exported preset from ${state.project?.slug || "project"}.`,
    defaultTemplate: defaultTemplate || templates[0]?.id || null,
    defaultTaskKind,
    guide: "guide.md",
    roles: activeRoles.map((r) => r.id),
    templates: templates.map((t) => t.id),
    ...(Object.keys(checks).length ? { checks } : {}),
    ...(Object.keys(proposers).length ? { proposers } : {}),
  };

  writeFileSync(
    join(absOut, "pack.json"),
    `${JSON.stringify(pack, null, 2)}\n`,
    "utf8",
  );
  writeFileSync(
    join(absOut, "guide.md"),
    `# ${pack.title}\n\n${pack.description}\n`,
    "utf8",
  );
  writeBundleManifest(absOut, {
    title: pack.title,
    description: pack.description,
    entry: "guide.md",
  });

  validatePresetRoleTrees(absOut);
  const stored = await storeObject(absLedger, absOut);
  await transact(absLedger, () => {
    const latest = readObjectIndex(absLedger);
    latest.extra.add(stored.cid);
    writeObjectIndex(absLedger, latest);
    return { events: [] };
  });
  const current = lstatSync(finalOut, { throwIfNoEntry: false });
  if (original) {
    if (
      !current?.isDirectory() ||
      current.dev !== original.dev ||
      current.ino !== original.ino ||
      current.birthtimeMs !== original.birthtimeMs ||
      readdirSync(finalOut).length
    )
      throw occupied();
    rmdirSync(finalOut);
  } else if (current) throw occupied();
  // Unlike a working-view swap, rename never replaces a nonempty directory.
  renameSync(absOut, finalOut);
  return {
    outputDir: finalOut,
    id: presetId,
    cid: stored.cid,
    roles: pack.roles,
    templates: pack.templates,
  };
}

async function defineRoleImpl({
  ledgerDir,
  fromDir,
  id,
  title,
  summary,
  modelProfile,
}) {
  const absLedger = resolve(ledgerDir);
  validateRoleSkillTree(resolve(fromDir));
  const absFrom = await stageObject(fromDir);
  validateRoleSkillTree(absFrom);
  const meta = readRoleFromDir(absFrom, {
    id,
    title,
    summary,
    modelProfile,
    fallbackId: basename(resolve(fromDir)),
  });

  ensureValidBundle(absFrom, {
    fallbackTitle: `Role: ${meta.title}`,
    fallbackDescription: meta.summary,
    fallbackEntry: "index.md",
  });
  const obj = await storeObject(absLedger, absFrom);

  const { events } = await publishObjectViews(absLedger, () => ({
    events: [
      {
        type: "role.defined",
        actor: "silvermoon",
        payload: {
          id: meta.id,
          title: meta.title,
          summary: meta.summary,
          modelProfile: meta.modelProfile,
          cid: obj.cid,
        },
      },
    ],
    views: [{ parts: ["roles", meta.id], cid: obj.cid, source: obj.objectDir }],
  }));

  return { ...meta, cid: obj.cid, seq: events[0].seq };
}

export async function retireRole({ ledgerDir, id }) {
  const absLedger = resolve(ledgerDir);
  const { events } = await transact(absLedger, (state) => {
    const role = state.roles.get(id);
    if (!role) {
      throw new Error(`Unknown role "${id}".`);
    }
    if (role.status === "retired") {
      throw new Error(`Role "${id}" is already retired.`);
    }
    const referencing = [];
    for (const task of state.tasks.values()) {
      if (isTerminalStatus(task.status) || !task.tower) continue;
      for (const s of task.tower.stages) {
        if (s.proposer === id || (s.approvers || []).includes(id)) {
          referencing.push(`${task.id}:${s.stageId}`);
        }
      }
    }
    if (referencing.length > 0) {
      throw makeError(
        "ROLE_IN_USE",
        `Cannot retire role "${id}": still referenced by incomplete task stages: ${referencing.join(", ")}.`,
        { role: id, references: referencing },
      );
    }
    return {
      events: [{ type: "role.retired", actor: "silvermoon", payload: { id } }],
    };
  });
  return { id, status: "retired", seq: events[0].seq };
}

export async function setRoleModel({
  ledgerDir,
  harness,
  role,
  model,
  reason = null,
}) {
  const absLedger = resolve(ledgerDir);
  if (!harness || !role || !model) {
    throw new Error("set-role-model requires --harness, --role, and --model.");
  }
  const { events } = await transact(absLedger, (state) => {
    if (!state.roles.has(role)) {
      throw new Error(`Unknown role "${role}". Define or import it first.`);
    }
    return {
      events: [
        {
          type: "role.model.set",
          actor: "silvermoon",
          payload: { harness, role, model, reason },
        },
      ],
    };
  });
  return { harness, role, model, reason, seq: events[0].seq };
}

export async function syncRoleModels({
  ledgerDir,
  harness,
  localConfig = readUserConfig(),
}) {
  const absLedger = resolve(ledgerDir);
  if (!harness) {
    throw new Error("sync-role-models requires --harness <id>.");
  }
  const { events, result } = await transact(absLedger, (state) => {
    const pending = [];
    const bound = [];
    const skipped = [];
    for (const role of state.roles.values()) {
      if (role.status !== "active") continue;
      const rec = recommendModel(harness, role, localConfig);
      if (rec.model) {
        pending.push({
          type: "role.model.set",
          actor: "silvermoon",
          payload: {
            harness,
            role: role.id,
            model: rec.model,
            reason: `Synced from local config (${rec.profile})`,
          },
        });
        bound.push({ role: role.id, model: rec.model, profile: rec.profile });
      } else {
        skipped.push({ role: role.id, profile: rec.profile });
      }
    }
    return { events: pending, result: { harness, bound, skipped } };
  });
  return { ...result, eventCount: events.length };
}

async function defineTemplateImpl({ ledgerDir, fromDir, id }) {
  const absLedger = resolve(ledgerDir);
  const absFrom = await stageObject(fromDir);
  const meta = readTemplateFromDir(absFrom, {
    id,
    fallbackId: basename(resolve(fromDir)),
  });
  ensureValidBundle(absFrom, {
    fallbackTitle: `Template: ${meta.title}`,
    fallbackDescription: meta.description,
    fallbackEntry: "template.json",
    contentType: "application/json",
  });
  const obj = await storeObject(absLedger, absFrom);

  const { events, result } = await publishObjectViews(
    absLedger,
    async (state) => {
      const towerSpec = normalizeTowerSpec(meta.rawSpec, {
        templateCid: obj.cid,
      });
      await validateTowerSpec(towerSpec, {
        roles: state.roles,
        ledgerDir: absLedger,
      });
      return {
        events: [
          {
            type: "template.defined",
            actor: "silvermoon",
            payload: {
              id: meta.id,
              title: meta.title,
              description: meta.description,
              cid: obj.cid,
              workspace: meta.workspace,
              towerSpec,
            },
          },
        ],
        result: {
          id: meta.id,
          cid: obj.cid,
          stageCount: towerSpec.stages.length,
        },
        views: [
          {
            parts: ["templates", meta.id],
            cid: obj.cid,
            source: obj.objectDir,
          },
        ],
      };
    },
  );

  return { ...result, seq: events[0].seq };
}

// ============================================================================
// 2. CreateTask
// ============================================================================

async function createTaskImpl({
  ledgerDir,
  actor = "silvermoon",
  isWorker = false,
  title,
  kind = "task",
  description = "",
  tags = [],
  priority,
  dependsOn = [],
  relatedTo = [],
  templateId = null,
  towerJson = null,
  params,
  workspace = null,
  activate = false,
  dispatchPreconditions = null,
  ...options
}) {
  assertNoLegacyWaitFields(options);
  const absLedger = resolve(ledgerDir);
  if (!title || !String(title).trim()) {
    throw new Error("create-task requires --title.");
  }
  const effectiveActivate = isWorker ? false : Boolean(activate);
  if (isWorker && params !== undefined)
    throw makeError("FORBIDDEN", "Only the Master may bind task parameters.");
  const initialTags = normalizeTaskTags(tags, "--tags");
  const effectivePriority =
    priority === undefined
      ? DEFAULT_TASK_PRIORITY
      : validateTaskPriority(priority);
  if (priority !== undefined) assertMasterTaskPriority(actor, isWorker);

  const { events, result } = await transact(absLedger, async (state) => {
    assertWorkerSourceAvailable(absLedger, state, dispatchPreconditions);
    const id = String(state.nextTaskSeq);

    for (const dep of dependsOn) {
      if (!state.tasks.has(String(dep))) {
        throw new Error(`Unknown dependency task "${dep}" (--depends-on).`);
      }
    }
    for (const rel of relatedTo) {
      if (!state.tasks.has(String(rel))) {
        throw new Error(`Unknown related task "${rel}" (--related).`);
      }
    }

    const resolvedTower = await resolveTowerInput(state, absLedger, {
      templateId,
      towerJson,
    });
    const binding = bindTowerParameters(resolvedTower?.towerSpec, params);
    const resolvedWs = resolveWorkspaceForTask(
      workspace,
      resolvedTower?.templateWorkspace,
    );

    if (effectiveActivate) {
      if (!resolvedTower) {
        throw new Error(
          "Cannot --activate a task without a bound tower (provide --template or --tower).",
        );
      }
      assertWorkspaceReadyForActivation(resolvedWs);
    }

    return {
      events: [
        {
          type: "task.created",
          actor,
          payload: {
            id,
            title: String(title).trim(),
            kind,
            description,
            tags: initialTags,
            ...(priority === undefined ? {} : { priority }),
            dependencies: wholeTaskDependencies([
              ...new Set(dependsOn.map(String)),
            ]),
            relatedTo: relatedTo.map(String),
            status: effectiveActivate ? "active" : "backlog",
            workspace: resolvedWs,
            towerSpec: resolvedTower?.towerSpec || null,
            ...binding,
            origin: resolvedTower?.origin || null,
            assetReferences: resolvedTower?.assetReferences || [],
          },
        },
      ],
      result: {
        id,
        title: String(title).trim(),
        tags: initialTags,
        priority: effectivePriority,
        status: effectiveActivate ? "active" : "backlog",
        hasTower: Boolean(resolvedTower),
      },
    };
  });

  scaffoldTaskBundle(absLedger, {
    id: result.id,
    title: result.title,
    kind,
    description,
  });

  return { ...result, seq: events[0].seq };
}

export async function setTaskPriority({
  ledgerDir,
  taskId,
  priority,
  actor = "silvermoon",
  isWorker = false,
}) {
  assertMasterTaskPriority(actor, isWorker);
  validateTaskPriority(priority);
  const payload = { taskId, priority };
  const { events, state } = await transact(ledgerDir, (current) => {
    const task = validateTaskPriorityChange(current, "silvermoon", payload);
    return {
      events:
        task.priority === priority
          ? []
          : [{ type: "task.priority.set", actor: "silvermoon", payload }],
    };
  });
  return {
    ok: true,
    taskId,
    priority: state.tasks.get(taskId).priority,
    changed: events.length > 0,
    seq: events[0]?.seq ?? null,
  };
}

export async function tagTask({ ledgerDir, taskId, add = [], remove = [] }) {
  const edits = parseTagEdits(add, remove);
  const id = String(taskId ?? "").trim();
  if (!id) throw new Error("tag-task requires --task <id>.");

  const { events, state } = await transact(ledgerDir, (current) => {
    const task = current.tasks.get(id);
    if (!task) throw new Error(`Unknown task "${id}".`);
    const delta = applyTagEdits(task.tags, edits);
    return {
      events:
        delta.add.length || delta.remove.length
          ? [
              {
                type: "task.tags.updated",
                actor: "silvermoon",
                payload: { taskId: id, ...delta },
              },
            ]
          : [],
    };
  });
  return {
    ok: true,
    taskId: id,
    tags: state.tasks.get(id).tags,
    changed: events.length > 0,
    seq: events[0]?.seq ?? null,
  };
}

export async function setTaskDeps({
  ledgerDir,
  taskId,
  at = null,
  add = [],
  remove = [],
  clear = false,
}) {
  if (at !== null) validateStageId(at);
  const parse = (values, option) =>
    new Map(
      values.map((value) => {
        const [target, stageId = null, ...extra] =
          typeof value === "string" ? value.split(":") : [];
        if (
          !isCanonicalTaskId(target) ||
          extra.length ||
          (at === null && stageId !== null)
        )
          throw makeError(
            "INVALID_ARGUMENT",
            `${option} expects one task ID per occurrence, or task:stage with --at.`,
          );
        if (stageId !== null) validateStageId(stageId);
        const edge = { at, taskId: target, stageId };
        return [edgeKey(edge), edge];
      }),
    );
  const additions = parse(add, "--add");
  const removals = parse(remove, "--remove");
  if (typeof clear !== "boolean") throw new Error("--clear must be a boolean.");
  if (clear && (add.length || remove.length)) {
    throw new Error("--clear cannot be combined with --add or --remove.");
  }
  if (!clear && !add.length && !remove.length) {
    throw new Error("set-task-deps requires --add, --remove, or --clear.");
  }
  const conflict = [...additions.keys()].find((key) => removals.has(key));
  if (conflict)
    throw new Error(`Cannot add and remove dependency "${conflict}".`);

  const { events, state } = await transact(ledgerDir, (current) => {
    const task = requireEditableDependencyTask(current, taskId);
    if (
      at !== null &&
      !task.tower?.stages.some(
        (stage) => stage.stageId === at && !stage.skipped,
      )
    ) {
      throw makeError(
        "INVALID_DEPENDENCY",
        `Unknown dependency gate ${taskId}:${at}.`,
      );
    }
    for (const { taskId: targetId, stageId } of [
      ...additions.values(),
      ...removals.values(),
    ]) {
      const target = current.tasks.get(targetId);
      if (!target)
        throw makeError(
          "INVALID_DEPENDENCY",
          `Unknown dependency task "${targetId}".`,
        );
      if (
        stageId !== null &&
        !target.tower?.stages.some(
          (stage) => stage.stageId === stageId && !stage.skipped,
        )
      )
        throw makeError(
          "INVALID_DEPENDENCY",
          `Unknown dependency target ${targetId}:${stageId}.`,
        );
    }
    const existing = new Set(task.dependencies.map(edgeKey));
    const next = new Map(
      task.dependencies
        .filter((edge) =>
          clear ? edge.at !== at : !removals.has(edgeKey(edge)),
        )
        .map((edge) => [edgeKey(edge), edge]),
    );
    for (const [key, edge] of additions) next.set(key, edge);
    if (
      existing.size === next.size &&
      [...next.keys()].every((key) => existing.has(key))
    ) {
      return { events: [] };
    }
    return {
      events: [
        {
          type: "task.waits.updated",
          actor: "silvermoon",
          payload: { taskId, dependencies: sortDependencies(next.values()) },
        },
      ],
    };
  });
  return {
    ok: true,
    taskId,
    dependsOn: state.tasks.get(taskId).dependsOn,
    dependencies: state.tasks.get(taskId).dependencies,
    dispatchEpoch: state.tasks.get(taskId).dispatchEpoch,
    changed: events.length > 0,
    seq: events[0]?.seq ?? null,
  };
}

export function countTaskTags(tasks) {
  const counts = new Map();
  for (const task of tasks) {
    for (const tag of task.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return [...counts.keys()]
    .sort()
    .map((tag) => ({ tag, count: counts.get(tag) }));
}

// ============================================================================
// 3. BindTower & Workspace
// ============================================================================

export async function setTower({
  ledgerDir,
  taskId,
  templateId,
  towerJson,
  params,
}) {
  const absLedger = resolve(ledgerDir);
  const { events, result } = await transact(absLedger, async (state) => {
    const task = state.tasks.get(String(taskId));
    if (!task) throw new Error(`Unknown task "${taskId}".`);
    const replaceUnstarted =
      task.tower &&
      task.params !== undefined &&
      task.tower.stages.every(({ proposals }) => proposals.length === 0);
    if (
      task.status !== "backlog" ||
      (task.tower !== null && !replaceUnstarted)
    ) {
      throw makeError(
        "INVALID_STATE",
        `set-tower is only allowed when status === "backlog" && tower === null (task ${task.id} has status=${task.status}, hasTower=${Boolean(task.tower)}).`,
      );
    }
    if (replaceUnstarted && params !== undefined)
      throw makeError(
        "CHECK_PARAMS_FROZEN",
        "Already-bound task parameters cannot be changed.",
      );
    const resolved = await resolveTowerInput(state, absLedger, {
      templateId,
      towerJson,
    });
    if (!resolved) {
      throw new Error("set-tower requires --template or --tower.");
    }
    const batch = [
      {
        type: "task.tower.set",
        actor: "silvermoon",
        payload: {
          taskId: task.id,
          towerSpec: resolved.towerSpec,
          ...bindTowerParameters(
            resolved.towerSpec,
            replaceUnstarted ? task.params : params,
          ),
          origin: resolved.origin,
          assetReferences: resolved.assetReferences,
        },
      },
    ];

    // Persist template/tower workspace onto task if task currently has mode="none" and template specifies one
    const currentWs = task.workspace || { mode: "none" };
    if (
      currentWs.mode === "none" &&
      resolved.templateWorkspace &&
      resolved.templateWorkspace.mode &&
      resolved.templateWorkspace.mode !== "none"
    ) {
      const mergedWs = resolveWorkspaceForTask(
        null,
        resolved.templateWorkspace,
      );
      batch.push({
        type: "task.workspace.set",
        actor: "silvermoon",
        payload: { taskId: task.id, workspace: mergedWs },
      });
    }

    return {
      events: batch,
      result: {
        taskId: task.id,
        origin: resolved.origin,
        stageCount: resolved.towerSpec.stages.length,
      },
    };
  });
  return { ...result, seq: events[0].seq };
}

export async function setWorkspace({ ledgerDir, taskId, workspace }) {
  const absLedger = resolve(ledgerDir);
  const normalized = normalizeWorkspaceSpec(workspace);
  const { events, state } = await transact(absLedger, (st) => {
    const task = st.tasks.get(String(taskId));
    if (!task) throw new Error(`Unknown task "${taskId}".`);
    assertTaskNotClosed(task);
    return {
      events: [
        {
          type: "task.workspace.set",
          actor: "silvermoon",
          payload: { taskId: task.id, workspace: normalized },
        },
      ],
    };
  });
  const updated = state.tasks.get(String(taskId));
  return {
    taskId: String(taskId),
    workspace: updated.workspace,
    workspaceRevision: updated.workspaceRevision,
    seq: events[0].seq,
  };
}

// ============================================================================
// 4. ChangeSchedule: activate / deactivate / directive / pause / resume
// ============================================================================

export async function activateTask({
  ledgerDir,
  taskId,
  templateId = null,
  towerJson = null,
  params,
  workspace = null,
}) {
  const absLedger = resolve(ledgerDir);
  const { events, state } = await transact(absLedger, async (st) => {
    const task = st.tasks.get(String(taskId));
    if (!task) throw new Error(`Unknown task "${taskId}".`);
    if (task.status !== "backlog") {
      throw makeError(
        "INVALID_STATE",
        `Task ${task.id} is already "${task.status}" (expected "backlog").`,
      );
    }

    const batch = [];
    let effectiveWs = task.workspace || { mode: "none" };
    let workspaceChanged = false;

    if (templateId || towerJson) {
      if (task.tower !== null) {
        throw makeError(
          "INVALID_STATE",
          `Task ${task.id} already has a bound tower; cannot pass --template/--tower on activate-task.`,
        );
      }
      const resolved = await resolveTowerInput(st, absLedger, {
        templateId,
        towerJson,
      });
      batch.push({
        type: "task.tower.set",
        actor: "silvermoon",
        payload: {
          taskId: task.id,
          towerSpec: resolved.towerSpec,
          ...bindTowerParameters(resolved.towerSpec, params),
          origin: resolved.origin,
          assetReferences: resolved.assetReferences,
        },
      });
      if (!workspace && (!effectiveWs || effectiveWs.mode === "none")) {
        const fromTpl = resolveWorkspaceForTask(
          null,
          resolved.templateWorkspace,
        );
        if (JSON.stringify(fromTpl) !== JSON.stringify(effectiveWs)) {
          effectiveWs = fromTpl;
          workspaceChanged = true;
        }
      }
    } else {
      if (params !== undefined)
        throw makeError(
          "CHECK_PARAMS_FROZEN",
          "Already-bound task parameters cannot be changed.",
        );
      if (!task.tower) {
        throw makeError(
          "INVALID_STATE",
          `Task ${task.id} has no tower. Provide --template/--tower or call set-tower first.`,
        );
      }
      // Re-validate existing tower against active roles & objects
      bindTowerParameters(task.tower, task.params);
      await validateTowerSpec(
        {
          parametersSchema: task.tower.parametersSchema,
          stages: taskStagesToSpec(task),
        },
        { roles: st.roles, ledgerDir: absLedger },
      );
    }

    if (workspace) {
      effectiveWs = normalizeWorkspaceSpec(workspace);
      workspaceChanged = true;
    }

    assertWorkspaceReadyForActivation(effectiveWs);

    if (workspaceChanged) {
      batch.push({
        type: "task.workspace.set",
        actor: "silvermoon",
        payload: { taskId: task.id, workspace: effectiveWs },
      });
    }

    batch.push({
      type: "task.activated",
      actor: "silvermoon",
      payload: { taskId: task.id },
    });

    return { events: batch };
  });

  const updated = state.tasks.get(String(taskId));
  return {
    taskId: updated.id,
    status: updated.status,
    workspace: updated.workspace,
    towerRevision: updated.towerRevision,
    events: events.map((e) => ({ seq: e.seq, type: e.type })),
  };
}

export async function deactivateTask({ ledgerDir, taskId, reason = null }) {
  const absLedger = resolve(ledgerDir);
  const { events, state } = await transact(absLedger, (st) => {
    const task = st.tasks.get(String(taskId));
    if (!task) throw new Error(`Unknown task "${taskId}".`);
    if (task.status !== "active") {
      throw makeError(
        "INVALID_STATE",
        `deactivate-task is only allowed for active tasks (task ${task.id} is "${task.status}"; completed tasks require explicit --reopen).`,
      );
    }
    return {
      events: [
        {
          type: "task.deactivated",
          actor: "silvermoon",
          payload: { taskId: task.id, reason },
        },
      ],
    };
  });
  const updated = state.tasks.get(String(taskId));
  return {
    taskId: updated.id,
    status: updated.status,
    dispatchEpoch: updated.dispatchEpoch,
    dependsOn: updated.dependsOn,
    seq: events[0].seq,
  };
}

export async function closeTask({ ledgerDir, taskId, resolution, reason }) {
  const parsedResolution = parseTaskResolution(resolution);
  const id = String(taskId);
  const { events, state } = await transact(resolve(ledgerDir), () => ({
    events: [
      {
        type: "task.closed",
        actor: "silvermoon",
        payload: { taskId: id, ...parsedResolution, reason },
      },
    ],
  }));
  const task = state.tasks.get(id);
  const affectedDependencies = [];
  for (const [taskId, edges] of state._raw.waiters.get(id) ?? []) {
    const waiter = state.tasks.get(taskId);
    if (isTerminalStatus(waiter.status)) continue;
    const unreachable = evaluateDependencies(state._raw, waiter).filter(
      (edge) =>
        edge.taskId === id &&
        edge.reasonCode === "closed-without-consensus" &&
        edge.scope !== "passed",
    );
    if (edges.length && unreachable.length)
      affectedDependencies.push({ taskId, dependencies: unreachable });
  }
  return {
    taskId: id,
    status: task.status,
    dispatchEpoch: task.dispatchEpoch,
    seq: events[0].seq,
    closure: task.closure,
    affectedDependencies,
  };
}

export async function addDirective({
  ledgerDir,
  scope = "task",
  taskId = null,
  stageId = null,
  role = null,
  text,
}) {
  const absLedger = resolve(ledgerDir);
  if (!text || !String(text).trim()) {
    throw new Error("add-directive requires --text <file|->.");
  }
  if (scope !== "task" && scope !== "project") {
    throw new Error(
      `Invalid directive scope "${scope}". Use "task" or "project".`,
    );
  }
  if (scope === "task" && !taskId) {
    throw new Error(
      "Task-scoped directive requires --task <id> (or use --scope project).",
    );
  }
  if (stageId != null && scope !== "task")
    throw makeError("INVALID_ARGUMENT", "--stage requires task scope.");
  const { events } = await transact(absLedger, (st) => {
    if (scope === "task" && !st.tasks.has(String(taskId))) {
      throw new Error(`Unknown task "${taskId}".`);
    }
    if (role && !st.roles.has(role)) {
      throw new Error(`Unknown role "${role}".`);
    }
    const id = `dir-${st.latestSeq + 1}`;
    return {
      events: [
        {
          type: "directive.added",
          actor: "silvermoon",
          payload: {
            id,
            scope,
            taskId: scope === "project" ? null : String(taskId),
            stageId,
            role: role || null,
            text: String(text),
          },
        },
      ],
    };
  });
  return {
    id: events[0].payload.id,
    seq: events[0].seq,
    scope,
    taskId: scope === "project" ? null : String(taskId),
    stageId,
    role: role || null,
  };
}

export async function retireDirective({ ledgerDir, id }) {
  const {
    events: [event],
  } = await transact(resolve(ledgerDir), (state) => {
    const directive = getRetirableDirective(state, id);
    return {
      events: [
        {
          type: "directive.retired",
          actor: "silvermoon",
          payload: { id: directive.id, addedSeq: directive.seq },
        },
      ],
    };
  });
  return { ...event.payload, retiredSeq: event.seq };
}

export async function pauseRunner({ ledgerDir, reason = null }) {
  const absLedger = resolve(ledgerDir);
  const { events } = await transact(absLedger, () => ({
    events: [
      { type: "runner.paused", actor: "silvermoon", payload: { reason } },
    ],
  }));
  return { paused: true, reason, seq: events[0].seq };
}

export async function resumeRunner({ ledgerDir }) {
  const absLedger = resolve(ledgerDir);
  const { events } = await transact(absLedger, () => ({
    events: [{ type: "runner.resumed", actor: "silvermoon", payload: {} }],
  }));
  return { paused: false, seq: events[0].seq };
}

export async function setRunnerConcurrency({ ledgerDir, concurrency }) {
  if (!Number.isSafeInteger(concurrency) || concurrency < 1) {
    throw Object.assign(
      new Error("Runner concurrency must be in 1..9007199254740991."),
      {
        code: "INVALID_ARGUMENT",
      },
    );
  }
  const { events } = await transact(resolve(ledgerDir), () => ({
    events: [
      {
        type: "runner.concurrency.set",
        actor: "silvermoon",
        payload: { concurrency },
      },
    ],
  }));
  return { concurrency, seq: events[0].seq };
}

// ============================================================================
// 5. ChangeTower: configure / enable / approvers / insert / update
// ============================================================================

function taskStagesToSpec(task) {
  return task.tower.stages.map((s) => ({
    id: s.stageId,
    label: s.label,
    deliverable: s.deliverable,
    proposer: s.proposer,
    approvers: [...s.approvers],
    allowSelfReview: s.allowSelfReview,
    skipped: s.skipped,
    propose: s.propose,
    review: s.review,
    checks: s.checks,
    checkSlots: s.checkSlots,
    ...(s.mechanicalProposer === undefined
      ? {}
      : { mechanicalProposer: s.mechanicalProposer }),
  }));
}

export async function configureTower({
  ledgerDir,
  actor = "silvermoon",
  taskId,
  skip = [],
  enable = [],
  reopen = false,
  monotonicOnly = false,
  dispatchPreconditions = null,
}) {
  const absLedger = resolve(ledgerDir);
  if (monotonicOnly && skip.length > 0) {
    throw makeError(
      "FORBIDDEN",
      "Worker enable-stage only allows re-enabling skipped stages (monotonic tightening).",
    );
  }
  const { events, state } = await transact(absLedger, async (st) => {
    assertWorkerSourceAvailable(absLedger, st, dispatchPreconditions);
    const task = st.tasks.get(String(taskId));
    assertTaskNotClosed(task);
    if (!task || !task.tower) {
      throw new Error(`Task "${taskId}" not found or has no tower.`);
    }
    if (task.status === "completed" && !reopen) {
      throw makeError(
        "REOPEN_REQUIRED",
        `Task ${task.id} is completed. Pass --reopen to modify its tower.`,
      );
    }

    const stageIds = new Set(task.tower.stages.map((s) => s.stageId));
    for (const [option, stages] of [
      ["--skip", skip],
      [monotonicOnly ? "--stage" : "--enable", enable],
    ]) {
      for (const sId of stages) {
        if (!stageIds.has(sId)) {
          throw new Error(
            `${option}: Unknown stage "${sId}" on task ${task.id}.`,
          );
        }
      }
    }

    const skipSet = new Set(skip);
    const enableSet = new Set(enable);
    const overlap = [...skipSet].filter((id) => enableSet.has(id));
    if (overlap.length > 0) {
      throw makeError(
        "INVALID_ARGUMENT",
        `--skip and --enable cannot both include the same stage: ${overlap.map((id) => JSON.stringify(id)).join(", ")}. Choose one option per stage.`,
      );
    }
    const simulated = taskStagesToSpec(task).map((s) => ({
      ...s,
      skipped: skipSet.has(s.id)
        ? true
        : enableSet.has(s.id)
          ? false
          : s.skipped,
    }));
    if (
      simulated.every(
        (s, index) => s.skipped === task.tower.stages[index].skipped,
      )
    )
      return { events: [] };
    await validateTowerSpec(
      { stages: simulated, parametersSchema: task.tower.parametersSchema },
      { roles: st.roles, ledgerDir: absLedger },
    );

    return {
      events: [
        {
          type: "task.tower.configured",
          actor,
          payload: { taskId: task.id, skip, enable, reopen: Boolean(reopen) },
        },
      ],
    };
  });

  const updated = state.tasks.get(String(taskId));
  return {
    taskId: updated.id,
    status: updated.status,
    towerRevision: updated.towerRevision,
    seq: events[0]?.seq ?? null,
  };
}

export async function setStageApprovers({
  ledgerDir,
  actor = "silvermoon",
  taskId,
  stageId,
  approvers = [],
  addOnly = false,
  reopen = false,
  dispatchPreconditions = null,
}) {
  const absLedger = resolve(ledgerDir);
  const { events, state } = await transact(absLedger, async (st) => {
    assertWorkerSourceAvailable(absLedger, st, dispatchPreconditions);
    const task = st.tasks.get(String(taskId));
    assertTaskNotClosed(task);
    if (!task || !task.tower) {
      throw new Error(`Task "${taskId}" not found or has no tower.`);
    }
    if (task.status === "completed" && !reopen) {
      throw makeError(
        "REOPEN_REQUIRED",
        `Task ${task.id} is completed. Pass --reopen to change stage approvers.`,
      );
    }
    const idx = task.tower.stages.findIndex((s) => s.stageId === stageId);
    if (idx < 0) {
      throw new Error(`Unknown stage "${stageId}" on task ${task.id}.`);
    }
    const stage = task.tower.stages[idx];
    const nextApprovers = addOnly
      ? [...new Set([...stage.approvers, ...approvers])]
      : [...new Set(approvers)];

    const simulated = taskStagesToSpec(task);
    simulated[idx].approvers = nextApprovers;
    try {
      await validateTowerSpec(
        { stages: simulated, parametersSchema: task.tower.parametersSchema },
        { roles: st.roles, ledgerDir: absLedger },
      );
    } catch (error) {
      const option = addOnly ? "--approver" : "--approvers";
      error.message = `${option}: ${error.message}`;
      throw error;
    }

    if (
      canonicalJson([...stage.approvers].sort()) ===
      canonicalJson([...nextApprovers].sort())
    )
      return { events: [] };

    return {
      events: [
        {
          type: "task.stage.approvers.set",
          actor,
          payload: {
            taskId: task.id,
            stageId,
            approvers: nextApprovers,
            reopen: Boolean(reopen),
          },
        },
      ],
    };
  });

  const updated = state.tasks.get(String(taskId));
  const updatedStage = updated.tower.stages.find((s) => s.stageId === stageId);
  return {
    taskId: updated.id,
    stageId,
    approvers: updatedStage.approvers,
    approvalPolicyRevision: updatedStage.approvalPolicyRevision,
    currentConsensusId: updatedStage.currentConsensusId,
    towerRevision: updated.towerRevision,
    seq: events[0]?.seq ?? null,
  };
}

export async function insertStage({
  ledgerDir,
  taskId,
  stageSpec,
  beforeStageId = null,
  afterStageId = null,
  index = null,
  reopen = false,
}) {
  const absLedger = resolve(ledgerDir);
  const { events, state } = await transact(absLedger, async (st) => {
    const task = st.tasks.get(String(taskId));
    assertTaskNotClosed(task);
    if (!task || !task.tower) {
      throw new Error(`Task "${taskId}" not found or has no tower.`);
    }
    if (task.status === "completed" && !reopen) {
      throw makeError(
        "REOPEN_REQUIRED",
        `Task ${task.id} is completed. Pass --reopen to insert a stage.`,
      );
    }
    const normalizedStage = normalizeStageSpec(stageSpec);
    const simulated = taskStagesToSpec(task);

    let insertIdx = simulated.length;
    if (beforeStageId) {
      const i = simulated.findIndex((s) => s.id === beforeStageId);
      if (i < 0) throw new Error(`Unknown --before stage "${beforeStageId}".`);
      insertIdx = i;
    } else if (afterStageId) {
      const i = simulated.findIndex((s) => s.id === afterStageId);
      if (i < 0) throw new Error(`Unknown --after stage "${afterStageId}".`);
      insertIdx = i + 1;
    } else if (Number.isInteger(index)) {
      insertIdx = Math.max(0, Math.min(index, simulated.length));
    }

    simulated.splice(insertIdx, 0, normalizedStage);
    await validateTowerSpec(
      { stages: simulated, parametersSchema: task.tower.parametersSchema },
      { roles: st.roles, ledgerDir: absLedger, params: task.params },
    );
    const assetReferences = extractAssetReferences({
      stages: [normalizedStage],
    });

    return {
      events: [
        {
          type: "task.stage.inserted",
          actor: "silvermoon",
          payload: {
            taskId: task.id,
            index: insertIdx,
            stage: normalizedStage,
            assetReferences,
            reopen: Boolean(reopen),
          },
        },
      ],
    };
  });

  const updated = state.tasks.get(String(taskId));
  return {
    taskId: updated.id,
    stageId: events[0].payload.stage.id,
    index: events[0].payload.index,
    towerRevision: updated.towerRevision,
    seq: events[0].seq,
  };
}

export async function updateStage({
  ledgerDir,
  taskId,
  stageId,
  patch,
  reopen = false,
}) {
  const absLedger = resolve(ledgerDir);
  const { events, state } = await transact(absLedger, async (st) => {
    const task = st.tasks.get(String(taskId));
    assertTaskNotClosed(task);
    if (!task || !task.tower) {
      throw new Error(`Task "${taskId}" not found or has no tower.`);
    }
    const idx = task.tower.stages.findIndex((s) => s.stageId === stageId);
    if (idx < 0) {
      throw new Error(`Unknown stage "${stageId}" on task ${task.id}.`);
    }
    const stage = task.tower.stages[idx];
    const correction = patch?.checkCorrection;
    let recordedCorrection;
    if (correction !== undefined) {
      if (
        !shape(patch, ["checkCorrection"]) ||
        !shape(
          correction,
          ["andonSeq", "basisCid", "gateDigest", "key", "reason"],
          ["sourceSeq", "args", "bind", "remove"],
        )
      )
        throw checkError("CHECK_CORRECTION_CONFLICT");
      const {
        andonSeq,
        basisCid,
        gateDigest,
        key,
        reason,
        sourceSeq,
        args,
        bind,
        remove,
      } = correction;
      const livePlan = proposalGatePlan(task, idx);
      const instance = livePlan?.checks.find((check) => check.key === key);
      validateStageReason(reason);
      if (
        currentStop(st._raw, task, idx)?.source !== "andon" ||
        task.andon?.seq !== andonSeq ||
        task.andon?.basisCid !== basisCid ||
        (task.andon?.checkKey != null && task.andon.checkKey !== key) ||
        livePlan?.gateDigest !== gateDigest ||
        !instance ||
        [remove === true, args !== undefined, bind !== undefined].filter(
          Boolean,
        ).length !== 1 ||
        (remove !== undefined && remove !== true)
      )
        throw checkError("CHECK_CORRECTION_CONFLICT");
      if (instance.source) {
        if (sourceSeq !== instance.source.seq || bind !== undefined)
          throw checkError("CHECK_CORRECTION_CONFLICT");
        if (remove !== true) {
          const plans = new Map([
            [instance.cid, await loadCheckBundle(instance.cid)],
          ]);
          normalizeAdditions(
            task,
            idx - 1,
            [
              {
                target: stageId,
                slot: instance.slot,
                key: "correction",
                args,
              },
            ],
            plans,
          );
        }
        recordedCorrection = {
          andonSeq,
          basisCid,
          gateDigest,
          key,
          sourceSeq,
          sourceConsensusId: instance.source.consensusId,
          reason,
          ...(remove === true ? { remove: true } : { args }),
        };
      } else {
        if (sourceSeq !== undefined || args !== undefined)
          throw checkError("CHECK_CORRECTION_CONFLICT");
        patch = {
          checks: stage.checks.flatMap((entry) =>
            entry.key !== key
              ? [entry]
              : remove === true
                ? []
                : [{ ...entry, bind }],
          ),
        };
        recordedCorrection = {
          andonSeq,
          basisCid,
          gateDigest,
          key,
          reason,
          ...(remove === true ? { remove: true } : { bind }),
        };
      }
    }
    if (
      (task.status === "completed" || stage.currentConsensusId !== null) &&
      !reopen
    ) {
      throw makeError(
        "REOPEN_REQUIRED",
        `Stage "${stageId}" already has consensus or task ${task.id} is completed. Pass --reopen to update its contract.`,
      );
    }

    const simulated = taskStagesToSpec(task);
    const mergedRaw = {
      ...simulated[idx],
      ...patch,
      id: simulated[idx].id,
      propose: patch.propose
        ? { ...simulated[idx].propose, ...patch.propose }
        : simulated[idx].propose,
      review: patch.review
        ? { ...simulated[idx].review, ...patch.review }
        : simulated[idx].review,
    };
    if (patch.mechanicalProposer === null) delete mergedRaw.mechanicalProposer;
    else if (patch.mechanicalProposer === undefined)
      mergedRaw.mechanicalProposer = simulated[idx].mechanicalProposer;
    const normalized = normalizeStageSpec(mergedRaw);
    simulated[idx] = normalized;
    assertReferencedSlotsUnchanged(task, idx, normalized.checkSlots);
    await validateTowerSpec(
      { stages: simulated, parametersSchema: task.tower.parametersSchema },
      { roles: st.roles, ledgerDir: absLedger, params: task.params },
    );

    const stagePatch =
      patch.mechanicalProposer === null
        ? { ...normalized, mechanicalProposer: null }
        : normalized;
    if (!recordedCorrection && !changesStageContract(stage, stagePatch))
      return { events: [] };

    return {
      events: [
        {
          type: "task.stage.updated",
          actor: "silvermoon",
          payload: {
            taskId: task.id,
            stageId,
            stage: stagePatch,
            ...(recordedCorrection
              ? { checkCorrection: recordedCorrection }
              : {}),
            reopen: Boolean(reopen),
          },
        },
      ],
    };
  });

  const updated = state.tasks.get(String(taskId));
  const updatedStage = updated.tower.stages.find((s) => s.stageId === stageId);
  return {
    taskId: updated.id,
    stageId,
    contractRevision: updatedStage.contractRevision,
    towerRevision: updated.towerRevision,
    seq: events[0]?.seq ?? null,
  };
}

// ============================================================================
// 6. SubmitProposal
// ============================================================================

function assertStageDispatchAvailable(ledgerDir, state, task, stageId, pre) {
  const stop = currentStop(state._raw, task, currentStageIndex(task));
  if (stop?.stageId === stageId) {
    throw makeError(
      pre ? "STALE_DISPATCH" : "STAGE_BLOCKED",
      `Task ${task.id} stage "${stageId}" is stopped. Change its inputs or use retry-stage.`,
    );
  }
  if (!pre) return;
  assertCurrentWorkerDispatch(state, pre);
  assertActiveDispatch(ledgerDir, state, task.id, pre);
  if (
    task.andon?.dispatchId === pre.dispatchId ||
    (pre.dispatchStartSeq !== undefined &&
      readEventsAfter(ledgerDir, pre.dispatchStartSeq).some(
        (ev) =>
          ev.payload.taskId === task.id &&
          ev.payload.dispatchId === pre.dispatchId &&
          (ev.type === "stage.andon" || STAGE_RESULTS.includes(ev.type)),
      ))
  ) {
    throw makeError("STALE_DISPATCH", "This dispatch has already ended.");
  }
}

function assertWorkerSourceAvailable(ledgerDir, state, pre) {
  if (!pre) return;
  const { task } = assertCurrentWorkerDispatch(state, pre);
  assertStageDispatchAvailable(ledgerDir, state, task, pre.stageId, pre);
}

function assertCurrentWorkerDispatch(state, pre) {
  assertDispatchSource(state, pre);
  const task = state.tasks.get(pre.taskId);
  const idx = currentStageIndex(task);
  const stage = task?.tower?.stages[idx];
  if (
    !stage ||
    stage.stageId !== pre.stageId ||
    currentStop(state._raw, task, idx) ||
    currentWorkerAction(task, idx, pre.role) !== pre.action
  ) {
    throw makeError(
      "STALE_DISPATCH",
      "The dispatched action is no longer available.",
    );
  }
  assertDispatchPreconditions(
    state,
    task,
    stage,
    idx,
    pre.action,
    pre.role,
    pre,
  );
  assertStageDependencies(state._raw, task, stage.stageId, true);
  return { task, idx, stage };
}

// Caller holds the ledger lock through starting the replacement process.
export function canRetryWorkerDispatch(ledgerDir, state, pre) {
  if (state.runner.paused || state.latestSeq !== pre.dispatchStartSeq)
    return false;
  try {
    assertActiveDispatch(ledgerDir, state, pre.taskId, pre);
    assertCurrentWorkerDispatch(state, pre);
    return true;
  } catch (error) {
    if (["STALE_DISPATCH", "CHILDREN_INCOMPLETE"].includes(error.code))
      return false;
    throw error;
  }
}

const STAGE_RESULTS = ["stage.proposed", "stage.approved", "stage.rejected"];

function eventsSinceDispatch(ledgerDir, pre) {
  return readEventsAfter(ledgerDir, pre.dispatchStartSeq).filter(
    (ev) =>
      ev.payload.taskId === pre.taskId && ev.payload.stageId === pre.stageId,
  );
}

function dispatchEventPayload(pre, stage) {
  const { taskId, stageId, action, role, dispatchId, dispatchEpoch } = pre;
  return {
    taskId,
    stageId,
    action,
    role,
    dispatchId,
    dispatchEpoch,
    basisCid: pre.basisCid,
    proposalId: stage.currentProposalId,
  };
}

function stageResultDispatch(pre, task, stage) {
  if (!pre) return { dispatchId: null };
  return {
    dispatchId: pre.dispatchId,
    dispatchFence: {
      roleCid: pre.roleCid,
      dispatchEpoch: task.dispatchEpoch,
      towerRevision: task.towerRevision,
      workspaceRevision: task.workspaceRevision,
      contractRevision: stage.contractRevision,
      approvalPolicyRevision: stage.approvalPolicyRevision,
      expectedProposalId: stage.currentProposalId,
    },
  };
}

export async function raiseAndon({
  ledgerDir,
  taskId,
  stageId,
  role,
  dispatchPreconditions: pre,
  reason,
  checkKey = null,
}) {
  validateStageReason(reason);
  if (
    !pre ||
    pre.taskId !== taskId ||
    pre.stageId !== stageId ||
    pre.role !== role
  ) {
    throw makeError(
      "STALE_DISPATCH",
      "andon requires the Worker's own active Runner dispatch.",
    );
  }
  const { events, result } = await transact(ledgerDir, (state) => {
    assertActiveDispatch(ledgerDir, state, taskId, pre);
    const { task, idx, stage } = assertCurrentWorkerDispatch(state, pre);
    if (
      checkKey !== null &&
      (pre.action !== "propose" ||
        !effectiveChecks(task, idx).some(({ key }) => key === checkKey))
    )
      throw makeError(
        "FORBIDDEN",
        "Only the current proposer may challenge an effective check.",
      );
    if (
      eventsSinceDispatch(ledgerDir, pre).some(
        (ev) =>
          ev.payload.dispatchId === pre.dispatchId &&
          (STAGE_RESULTS.includes(ev.type) || ev.type === "stage.andon"),
      )
    ) {
      throw makeError(
        "STALE_DISPATCH",
        "The stage has progressed since dispatch.",
      );
    }
    return {
      events: [
        {
          type: "stage.andon",
          actor: role,
          payload: {
            ...dispatchEventPayload(pre, stage),
            reason,
            ...(checkKey !== null
              ? { kind: "challenged", checkKey }
              : { kind: "reported" }),
          },
        },
      ],
      result: {
        taskId,
        stageId,
        role,
        action: pre.action,
        basisCid: pre.basisCid,
      },
    };
  });
  return { ...result, andonSeq: events[0].seq };
}

export async function settleWorkerDispatch({
  ledgerDir,
  preconditions: pre,
  ownerToken,
  diagnostic,
  exitCode,
  signal,
  onExit,
}) {
  const { result } = await transact(ledgerDir, (state) => {
    const cleared = clearActiveDispatch(
      ledgerDir,
      pre.taskId,
      pre.dispatchId,
      ownerToken,
      { allowStale: true },
    );
    if (cleared) onExit?.();
    const stageEvents = eventsSinceDispatch(ledgerDir, pre);
    const matched = stageEvents.find(
      (ev) =>
        ev.payload.dispatchId === pre.dispatchId &&
        (ev.type === "stage.andon" ||
          (pre.action === "propose"
            ? ev.type === "stage.proposed"
            : ["stage.approved", "stage.rejected"].includes(ev.type))),
    );
    if (matched) {
      return {
        result: {
          outcome: matched.type === "stage.andon" ? "blocked" : "completed",
          matchedEvent: { seq: matched.seq, type: matched.type },
        },
      };
    }
    const stale = { result: { outcome: "stale", matchedEvent: null } };
    if (
      !cleared ||
      diagnostic.stale ||
      stageEvents.some(
        (ev) =>
          STAGE_RESULTS.includes(ev.type) ||
          ev.payload.dispatchId === pre.dispatchId,
      )
    )
      return stale;
    let stage;
    try {
      ({ stage } = assertCurrentWorkerDispatch(state, pre));
    } catch (error) {
      if (["STALE_DISPATCH", "CHILDREN_INCOMPLETE"].includes(error.code))
        return stale;
      throw error;
    }
    const outcome = diagnostic.blocked ? "blocked" : "failed";
    return {
      events: [
        {
          type: "stage.dispatch.failed",
          actor: "silvermoon",
          payload: {
            ...dispatchEventPayload(pre, stage),
            outcome,
            exitCode,
            signal,
          },
        },
      ],
      result: { outcome, matchedEvent: null },
    };
  });
  return result;
}

export async function retryStage({ ledgerDir, taskId, stageId, reason }) {
  validateStageReason(reason);
  if (!isCanonicalTaskId(taskId))
    throw makeError("INVALID_ARGUMENT", "Invalid task ID.");
  const { events, state, result } = await transact(ledgerDir, (st) => {
    const task = st.tasks.get(taskId);
    const index = basisChangeIndex(st._raw, task, stageId, { retry: true });
    const previousBasisCid = stageBasis(st._raw, task, index);
    return {
      events: [
        {
          type: "stage.retried",
          actor: "silvermoon",
          payload: { taskId, stageId, reason, previousBasisCid },
        },
      ],
      result: { index, previousBasisCid },
    };
  });
  const task = state.tasks.get(taskId);
  return {
    taskId,
    stageId,
    seq: events[0].seq,
    status: task.status,
    previousBasisCid: result.previousBasisCid,
    basisCid: stageBasis(state._raw, task, result.index),
  };
}

async function prepareCheckReview(
  ledgerDir,
  taskId,
  stageId,
  proposalId,
  approver,
  pre,
) {
  const state = loadLedgerState(ledgerDir);
  const task = state.tasks.get(String(taskId));
  const idx =
    task?.tower?.stages.findIndex((stage) => stage.stageId === stageId) ?? -1;
  const stage = task?.tower?.stages[idx];
  const proposal = stage?.proposals.find(
    ({ proposalId }) => proposalId === stage.currentProposalId,
  );
  if (!proposal?.gatePlan) return null;
  assertStageDispatchAvailable(ledgerDir, state, task, stageId, pre);
  if (
    !stage.approvers.includes(approver) ||
    task.status !== "active" ||
    (proposalId !== null && Number(proposalId) !== proposal.proposalId)
  )
    throw checkError("CHECK_EVENT_FENCE");
  assertDispatchPreconditions(state, task, stage, idx, "review", approver, pre);
  return authorizeCheckRelease(ledgerDir, {
    taskId: task.id,
    stageId,
    expectedProposalId: proposal.proposalId,
    basisCid: stageBasis(state._raw, task, idx),
    dispatchEpoch: task.dispatchEpoch,
    towerRevision: task.towerRevision,
    workspaceRevision: task.workspaceRevision,
    dispatchPreconditions: pre,
  });
}

function assertCheckTicket(raw, task, idx, proposalId, ticket) {
  const proposal = task.tower.stages[idx].proposals.find(
    (prop) => prop.proposalId === proposalId,
  );
  if (!gateSatisfied(task, idx, proposal))
    throw checkError("CHECK_GATE_PENDING");
  if (
    proposal?.gatePlan &&
    (!ticket ||
      ticket.finishedSeq !== proposal.check.finishedSeq ||
      ticket.basisCid !== stageBasis(raw, task, idx) ||
      ticket.dispatchEpoch !== task.dispatchEpoch ||
      ticket.towerRevision !== task.towerRevision ||
      ticket.workspaceRevision !== task.workspaceRevision ||
      ticket.deadline <= performance.now())
  )
    throw checkError("CHECK_EVENT_FENCE");
}

function findCheckAppendEvent(ledgerDir, pre) {
  return eventsSinceDispatch(ledgerDir, pre).find(
    (event) =>
      event.payload.dispatchId === pre.dispatchId &&
      (STAGE_RESULTS.includes(event.type) || event.type === "stage.andon"),
  );
}

function assertCheckAppendReplay(event, pre, digest) {
  if (
    event.type !==
      (pre.action === "propose" ? "stage.proposed" : "stage.approved") ||
    event.actor !== pre.role ||
    event.payload.appendChecksDigest !== digest
  )
    throw checkError("CHECK_DISPATCH_CONSUMED");
}

function concurrentCheckAppend(ledgerDir, state, pre, addition) {
  if (!addition?.digest) return null;
  const event = findCheckAppendEvent(ledgerDir, pre);
  if (!event) return null;
  assertActiveDispatch(ledgerDir, state, pre.taskId, pre);
  assertCheckAppendReplay(event, pre, addition.digest);
  return event;
}

async function readCheckAdditions(ledgerDir, pre, from) {
  if (from === undefined) return null;
  if (!pre)
    throw makeError("FORBIDDEN", "--append-checks requires a live dispatch.");
  const state = loadLedgerState(ledgerDir);
  assertActiveDispatch(ledgerDir, state, pre.taskId, pre);
  const existing = findCheckAppendEvent(ledgerDir, pre);
  let items;
  try {
    items = parseCheckJson(
      readRegularFile(resolve(from), { limit: 64 * 1024 }),
      64 * 1024,
    );
  } catch (error) {
    if (existing) throw checkError("CHECK_DISPATCH_CONSUMED");
    return {
      error: error.code?.startsWith("CHECK_")
        ? error.code
        : "CHECK_ADDITION_FILE",
    };
  }
  const digest = checkDigest(items);
  if (existing) {
    assertCheckAppendReplay(existing, pre, digest);
    return { receipt: existing };
  }
  const { task, idx } = assertCurrentWorkerDispatch(state, pre);
  for (const item of Array.isArray(items) ? items : []) {
    if (typeof item?.target !== "string") continue;
    const target = task.tower.stages.findIndex(
      ({ stageId, skipped }) => !skipped && stageId === item.target,
    );
    if (target <= idx)
      throw makeError(
        "FORBIDDEN",
        "A Worker may append checks only to a downstream stage.",
      );
    if (
      typeof item.slot === "string" &&
      !task.tower.stages[target].checkSlots?.some(
        ({ slot }) => slot === item.slot,
      )
    )
      throw makeError(
        "FORBIDDEN",
        "The downstream stage does not allow this Check slot.",
      );
  }
  const single = Array.isArray(items) && items.length === 1 ? items[0] : null;
  const diagnostic =
    typeof single?.target === "string" &&
    typeof single?.key === "string" &&
    /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/u.test(single.key)
      ? { checkKey: single.key }
      : {};
  const plans = new Map();
  try {
    for (const item of Array.isArray(items) ? items : []) {
      const target = task.tower.stages.find(
        ({ stageId }) => stageId === item?.target,
      );
      const slot = target?.checkSlots?.find(({ slot }) => slot === item?.slot);
      if (slot && !plans.has(slot.cid))
        plans.set(slot.cid, await loadCheckBundle(slot.cid));
    }
    return {
      items: normalizeAdditions(task, idx, items, plans),
      diagnostic,
      digest,
    };
  } catch (error) {
    return {
      diagnostic,
      error: error.code?.startsWith("CHECK_")
        ? error.code
        : "CHECK_ADDITION_SCHEMA",
    };
  }
}

function checkAppendReceipt(ledgerDir, { type, seq, payload }) {
  const task = loadLedgerState(ledgerDir, { upToSeq: seq }).tasks.get(
    payload.taskId,
  );
  const stage = task.tower.stages.find(
    ({ stageId }) => stageId === payload.stageId,
  );
  return {
    taskId: task.id,
    stageId: stage.stageId,
    currentConsensusId: stage.currentConsensusId,
    taskStatus: task.status,
    seq,
    ...(type === "stage.proposed"
      ? { proposalId: seq, artifactCid: payload.artifactCid }
      : { proposalId: payload.proposalId, approver: payload.approver }),
  };
}

function additionBlock(ledgerDir, state, pre, addition) {
  if (!addition) return null;
  assertActiveDispatch(ledgerDir, state, pre.taskId, pre);
  const { task, idx, stage } = assertCurrentWorkerDispatch(state, pre);
  if (
    eventsSinceDispatch(ledgerDir, pre).some(
      (event) =>
        event.payload.dispatchId === pre.dispatchId &&
        (STAGE_RESULTS.includes(event.type) || event.type === "stage.andon"),
    )
  )
    throw checkError("CHECK_DISPATCH_CONSUMED");
  let errorCode = addition.error;
  if (!errorCode) {
    const projected = structuredClone(task);
    const source = projected.tower.stages[idx];
    const seq = state.latestSeq + 1;
    source.currentConsensusId = seq;
    if (pre.action === "propose") {
      source.currentProposalId = seq;
      source.proposals.push({
        proposalId: seq,
        seq,
        proposer: pre.role,
        appendChecks: addition.items,
      });
    } else {
      source.reviews.push({
        proposalId: source.currentProposalId,
        seq,
        approver: pre.role,
        decision: "approved",
        appendChecks: addition.items,
      });
    }
    try {
      for (const target of new Set(
        addition.items.map(({ target }) => target),
      )) {
        effectiveChecks(
          projected,
          projected.tower.stages.findIndex(({ stageId }) => stageId === target),
        );
      }
    } catch (error) {
      if (
        ![
          "CHECK_ADDITION_CONFLICT",
          "CHECK_CONTRACT_LIMIT",
          "CHECK_DANGLING_SLOT",
        ].includes(error.code)
      )
        throw error;
      errorCode = error.code;
    }
  }
  if (!errorCode) return null;
  return {
    events: [
      {
        type: "stage.andon",
        actor: pre.role,
        payload: {
          ...dispatchEventPayload(pre, stage),
          reason: errorCode,
          kind: "invalid-addition",
          ...addition.diagnostic,
        },
      },
    ],
    result: { error: errorCode },
  };
}

export async function preflightStageChecks({
  ledgerDir,
  taskId,
  stageId,
  role,
  fromDir,
  dispatchPreconditions: pre,
}) {
  if (
    !isCanonicalTaskId(taskId) ||
    !pre ||
    pre.action !== "propose" ||
    pre.taskId !== taskId ||
    pre.stageId !== stageId ||
    pre.role !== role
  )
    throw makeError(
      "FORBIDDEN",
      "run-check requires the current proposer dispatch.",
    );
  const preflightLock = join(
    ledgerDir,
    "tasks",
    taskId,
    ".check-preflight.lock",
  );
  return withExclusiveLock(
    preflightLock,
    () =>
      withObjectSnapshots(async () => {
        const state = loadLedgerState(ledgerDir);
        assertActiveDispatch(ledgerDir, state, pre.taskId, pre);
        const { task, idx } = assertCurrentWorkerDispatch(state, pre);
        const draftRoot = join(ledgerDir, "tasks", taskId, ".drafts");
        const source = resolve(fromDir);
        if (
          dirname(dirname(source)) !== draftRoot ||
          basename(source) !== "deliverable" ||
          !lstatSync(draftRoot).isDirectory() ||
          !lstatSync(dirname(source)).isDirectory()
        )
          throw checkError("CHECK_PREFLIGHT_DRAFT");
        const directory = await stageObject(source);
        const workspace = await resolveWorkspaceRuntime(ledgerDir, task, {
          ensure: false,
          projectSlug: state.project.slug,
        });
        const failed = [];
        const results = [];
        const signal = AbortSignal.timeout(120_000);
        const instances = effectiveChecks(task, idx);
        const runtime = instances.length ? checkRuntime() : null;
        const cid = await computeDirectoryCid(directory);
        for (const instance of instances) {
          const result = await evaluateCheckInstance({
            ledgerDir,
            runtime,
            instance,
            task,
            stageId,
            artifactCid: cid,
            directory,
            cwd: workspace.cwd,
            signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
          });
          results.push(result);
          if (result.decision === "FAIL")
            failed.push({ key: instance.key, rules: result.rules });
        }
        if (results.length > 1)
          await recheckCheckResults(runtime, results, signal);
        const latest = loadLedgerState(ledgerDir);
        assertActiveDispatch(ledgerDir, latest, pre.taskId, pre);
        assertCurrentWorkerDispatch(latest, pre);
        return failed.length ? { checks: failed } : "PASS";
      }),
    {
      onContention() {
        throw checkError("CHECK_PREFLIGHT_BUSY");
      },
    },
  );
}

export async function storeStageProposal(
  ledgerDir,
  fromDir,
  taskId,
  stageId,
  stageLabel,
) {
  const directory = await stageObject(fromDir);
  ensureValidStageBundle(directory, { taskId, stageId, stageLabel });
  return {
    directory,
    store: (options) => storeObject(ledgerDir, directory, options),
  };
}

export function stageProposalPlan(
  state,
  task,
  index,
  storedObj,
  summary,
  actor,
  fields,
) {
  const stage = task.tower.stages[index];
  const gatePlan = proposalGatePlan(task, index);
  return {
    events: [
      {
        type: "stage.proposed",
        actor,
        payload: {
          taskId: task.id,
          stageId: stage.stageId,
          proposer: stage.proposer,
          basisCid: stageBasis(state._raw, task, index),
          artifactCid: storedObj.cid,
          summary,
          contractRevision: stage.contractRevision,
          upstreamConsensusId: getNearestActiveUpstreamConsensusId(task, index),
          ...(gatePlan && { gatePlan }),
          ...fields,
        },
      },
    ],
    views: [
      {
        parts: ["tasks", task.id, stage.deliverable],
        cid: storedObj.cid,
        source: storedObj.objectDir,
      },
    ],
  };
}

async function proposeStageImpl({
  ledgerDir,
  role,
  taskId,
  stageId,
  fromDir,
  summary = null,
  dispatchPreconditions = null,
  ackDirectiveSeq = null,
  appendChecksFile,
}) {
  const absLedger = resolve(ledgerDir);
  const preState = loadLedgerState(absLedger);
  const preTask = preState.tasks.get(String(taskId));
  if (preTask?.status === "closed") {
    throw makeError(
      dispatchPreconditions ? "STALE_DISPATCH" : "INVALID_STATE",
      `Task ${preTask.id} is closed and cannot accept a proposal.`,
    );
  }
  const preStage = preTask?.tower?.stages.find((s) => s.stageId === stageId);
  const addition = await readCheckAdditions(
    absLedger,
    dispatchPreconditions,
    appendChecksFile,
  );
  const draft = await storeStageProposal(
    absLedger,
    fromDir,
    String(taskId),
    stageId,
    preStage?.label || stageId,
  );
  const replay = (event, cid) => {
    const { payload } = event;
    if (
      payload.taskId !== String(taskId) ||
      payload.stageId !== stageId ||
      payload.proposer !== role ||
      payload.summary !== summary ||
      cid !== payload.artifactCid
    )
      throw checkError("CHECK_DISPATCH_CONSUMED");
    return checkAppendReceipt(absLedger, event);
  };
  if (addition?.receipt)
    return replay(addition.receipt, await computeDirectoryCid(draft.directory));
  const storedObj = await draft.store();

  const { events, state, result } = await publishObjectViews(
    absLedger,
    (st) => {
      const receipt = concurrentCheckAppend(
        absLedger,
        st,
        dispatchPreconditions,
        addition,
      );
      if (receipt) return { views: [], result: replay(receipt, storedObj.cid) };
      const task = st.tasks.get(String(taskId));
      if (!task || !task.tower) {
        throw new Error(`Task "${taskId}" not found or has no tower.`);
      }
      if (task.status !== "active") {
        throw makeError(
          dispatchPreconditions ? "STALE_DISPATCH" : "INVALID_STATE",
          `Task ${task.id} is "${task.status}" (must be "active" to propose).`,
        );
      }
      const idx = task.tower.stages.findIndex((s) => s.stageId === stageId);
      if (idx < 0 || task.tower.stages[idx].skipped) {
        throw makeError(
          dispatchPreconditions ? "STALE_DISPATCH" : "INVALID_STATE",
          `Stage "${stageId}" does not exist or is skipped on task ${task.id}.`,
        );
      }
      const stage = task.tower.stages[idx];
      if (stage.proposer !== role) {
        throw makeError(
          dispatchPreconditions ? "STALE_DISPATCH" : "FORBIDDEN",
          `Role "${role}" is not the proposer for stage "${stageId}" (expected "${stage.proposer}").`,
        );
      }

      assertDispatchPreconditions(
        st,
        task,
        stage,
        idx,
        "propose",
        role,
        dispatchPreconditions,
      );
      const effectiveAck = resolveValidatedAckDirectiveSeq(
        st,
        task.id,
        role,
        ackDirectiveSeq,
        dispatchPreconditions,
        stageId,
      );
      assertStageDispatchAvailable(
        absLedger,
        st,
        task,
        stageId,
        dispatchPreconditions,
      );
      assertStageDependencies(
        st._raw,
        task,
        stageId,
        Boolean(dispatchPreconditions),
      );

      // Check upstream consensus
      for (let i = idx - 1; i >= 0; i -= 1) {
        if (!task.tower.stages[i].skipped) {
          if (!isStageConsensusValid(task, i)) {
            throw makeError(
              "UPSTREAM_INCOMPLETE",
              `Cannot propose stage "${stageId}" before upstream stage "${task.tower.stages[i].stageId}" reaches valid consensus.`,
            );
          }
          break;
        }
      }

      const block = additionBlock(
        absLedger,
        st,
        dispatchPreconditions,
        addition,
      );
      if (block) return { ...block, views: [] };

      const handoff = mechanicalHandoff(
        task,
        stage,
        stageBasis(st._raw, task, idx),
      );
      return stageProposalPlan(st, task, idx, storedObj, summary, role, {
        source: "llm",
        ...(handoff && { attemptSeq: handoff.attemptSeq }),
        ...(addition?.items?.length ? { appendChecks: addition.items } : {}),
        ...(addition?.digest ? { appendChecksDigest: addition.digest } : {}),
        ...stageResultDispatch(dispatchPreconditions, task, stage),
        ackDirectiveSeq: effectiveAck,
      });
    },
  );

  if (result) return result;
  if (events[0].type === "stage.andon")
    throw checkError(events[0].payload.reason);
  const updatedTask = state.tasks.get(String(taskId));
  const updatedStage = updatedTask.tower.stages.find(
    (s) => s.stageId === stageId,
  );
  return {
    taskId: updatedTask.id,
    stageId,
    proposalId: events[0].seq,
    artifactCid: storedObj.cid,
    currentConsensusId: updatedStage.currentConsensusId,
    taskStatus: updatedTask.status,
    seq: events[0].seq,
  };
}

// ============================================================================
// 7. SubmitReview: approveStage / rejectStage
// ============================================================================

export async function approveStage({
  ledgerDir,
  actor,
  approver,
  taskId,
  stageId,
  proposalId = null,
  comment = null,
  confirmation = null,
  dispatchPreconditions = null,
  ackDirectiveSeq = null,
  appendChecksFile,
}) {
  const absLedger = resolve(ledgerDir);
  if (approver === "user" && actor !== "silvermoon") {
    throw makeError(
      "FORBIDDEN",
      'Only the master CLI ("silvermoon") may record approvals on behalf of "user".',
    );
  }
  if (approver === "user" && (!confirmation || !String(confirmation).trim())) {
    throw new Error(
      'User approval requires --confirmation <file|-> ("human confirmation basis") to record audit evidence.',
    );
  }
  if (
    approver === "user" &&
    (proposalId === null || proposalId === undefined)
  ) {
    throw makeError(
      "PROPOSAL_ID_REQUIRED",
      "User approval requires explicit --proposal <proposalId> (never auto-approves latest proposal).",
    );
  }

  const addition = await readCheckAdditions(
    absLedger,
    dispatchPreconditions,
    appendChecksFile,
  );
  const replay = (event) => {
    const { payload } = event;
    if (
      payload.taskId !== String(taskId) ||
      payload.stageId !== stageId ||
      payload.approver !== approver ||
      event.actor !== actor ||
      (proposalId !== null && Number(proposalId) !== payload.proposalId) ||
      payload.comment !== comment
    )
      throw checkError("CHECK_DISPATCH_CONSUMED");
    return checkAppendReceipt(absLedger, event);
  };
  if (addition?.receipt) return replay(addition.receipt);
  const findReceipt = (st) =>
    concurrentCheckAppend(absLedger, st, dispatchPreconditions, addition);
  let ticket;
  try {
    ticket = await prepareCheckReview(
      absLedger,
      taskId,
      stageId,
      proposalId,
      approver,
      dispatchPreconditions,
    );
  } catch (error) {
    const receipt = addition?.digest && findReceipt(loadLedgerState(absLedger));
    if (receipt) return replay(receipt);
    throw error;
  }
  const { events, state, result } = await transact(absLedger, (st) => {
    const receipt = findReceipt(st);
    if (receipt) return { result: replay(receipt) };
    const task = st.tasks.get(String(taskId));
    if (!task || !task.tower) {
      throw new Error(`Task "${taskId}" not found or has no tower.`);
    }
    if (task.status !== "active") {
      throw makeError(
        dispatchPreconditions ? "STALE_DISPATCH" : "INVALID_STATE",
        `Task ${task.id} is "${task.status}" (must be "active" to approve).`,
      );
    }
    const idx = task.tower.stages.findIndex((s) => s.stageId === stageId);
    if (idx < 0 || task.tower.stages[idx].skipped) {
      throw makeError(
        dispatchPreconditions ? "STALE_DISPATCH" : "INVALID_STATE",
        `Stage "${stageId}" does not exist or is skipped on task ${task.id}.`,
      );
    }
    const stage = task.tower.stages[idx];
    if (!stage.approvers.includes(approver)) {
      throw makeError(
        dispatchPreconditions ? "STALE_DISPATCH" : "FORBIDDEN",
        `Role "${approver}" is not an approver for stage "${stageId}" (approvers: [${stage.approvers.join(", ")}]).`,
      );
    }

    assertDispatchPreconditions(
      st,
      task,
      stage,
      idx,
      "review",
      approver,
      dispatchPreconditions,
    );
    const effectiveAck = resolveValidatedAckDirectiveSeq(
      st,
      task.id,
      approver,
      ackDirectiveSeq,
      dispatchPreconditions,
      stageId,
    );
    assertStageDispatchAvailable(
      absLedger,
      st,
      task,
      stageId,
      dispatchPreconditions,
    );

    assertStageDependencies(
      st._raw,
      task,
      stageId,
      Boolean(dispatchPreconditions),
    );

    if (stage.currentProposalId === null) {
      throw makeError(
        dispatchPreconditions ? "STALE_DISPATCH" : "INVALID_STATE",
        `Stage "${stageId}" has no active proposal to approve.`,
      );
    }
    const targetProposalId =
      proposalId !== null && proposalId !== undefined
        ? Number(proposalId)
        : stage.currentProposalId;
    if (targetProposalId !== stage.currentProposalId) {
      throw makeError(
        "STALE_DISPATCH",
        `Proposal mismatch on stage "${stageId}": expected proposalId=${targetProposalId}, current=${stage.currentProposalId}.`,
      );
    }
    assertCheckTicket(st._raw, task, idx, targetProposalId, ticket);
    const propReviews = stage.reviews.filter(
      (r) => r.proposalId === targetProposalId,
    );
    if (propReviews.some((r) => r.decision === "rejected")) {
      throw makeError(
        "INVALID_STATE",
        `Proposal ${targetProposalId} on stage "${stageId}" was already rejected; wait for a new proposal.`,
      );
    }

    const block = additionBlock(absLedger, st, dispatchPreconditions, addition);
    if (block) return block;
    return {
      events: [
        {
          type: "stage.approved",
          actor,
          payload: {
            taskId: task.id,
            stageId,
            proposalId: targetProposalId,
            basisCid: stageBasis(st._raw, task, idx),
            approver,
            comment,
            ...(addition?.items?.length
              ? { appendChecks: addition.items }
              : {}),
            ...(addition?.digest
              ? { appendChecksDigest: addition.digest }
              : {}),
            confirmation: approver === "user" ? String(confirmation) : null,
            ...stageResultDispatch(dispatchPreconditions, task, stage),
            ackDirectiveSeq: effectiveAck,
          },
        },
      ],
    };
  });

  if (result) return result;
  if (events[0].type === "stage.andon")
    throw checkError(events[0].payload.reason);
  const updated = state.tasks.get(String(taskId));
  const updatedStage = updated.tower.stages.find((s) => s.stageId === stageId);
  return {
    taskId: updated.id,
    stageId,
    proposalId: events[0].payload.proposalId,
    approver,
    currentConsensusId: updatedStage.currentConsensusId,
    taskStatus: updated.status,
    seq: events[0].seq,
  };
}

export async function rejectStage({
  ledgerDir,
  actor,
  approver,
  taskId,
  stageId,
  proposalId = null,
  reason,
  confirmation = null,
  dispatchPreconditions = null,
  ackDirectiveSeq = null,
}) {
  const absLedger = resolve(ledgerDir);
  if (!reason || !String(reason).trim()) {
    throw new Error("reject-stage requires a non-empty --reason <file|->.");
  }
  if (approver === "user" && actor !== "silvermoon") {
    throw makeError(
      "FORBIDDEN",
      'Only the master CLI ("silvermoon") may record rejections on behalf of "user".',
    );
  }
  if (
    approver === "user" &&
    (proposalId === null || proposalId === undefined)
  ) {
    throw makeError(
      "PROPOSAL_ID_REQUIRED",
      "User rejection requires explicit --proposal <proposalId> (never auto-rejects latest proposal).",
    );
  }

  const ticket = await prepareCheckReview(
    absLedger,
    taskId,
    stageId,
    proposalId,
    approver,
    dispatchPreconditions,
  );
  const { events, state } = await transact(absLedger, (st) => {
    const task = st.tasks.get(String(taskId));
    if (!task || !task.tower) {
      throw new Error(`Task "${taskId}" not found or has no tower.`);
    }
    if (task.status !== "active") {
      throw makeError(
        dispatchPreconditions ? "STALE_DISPATCH" : "INVALID_STATE",
        `Task ${task.id} is "${task.status}" (must be "active" to reject).`,
      );
    }
    const idx = task.tower.stages.findIndex((s) => s.stageId === stageId);
    if (idx < 0 || task.tower.stages[idx].skipped) {
      throw makeError(
        dispatchPreconditions ? "STALE_DISPATCH" : "INVALID_STATE",
        `Stage "${stageId}" does not exist or is skipped on task ${task.id}.`,
      );
    }
    const stage = task.tower.stages[idx];
    if (!stage.approvers.includes(approver)) {
      throw makeError(
        dispatchPreconditions ? "STALE_DISPATCH" : "FORBIDDEN",
        `Role "${approver}" is not an approver for stage "${stageId}".`,
      );
    }

    assertDispatchPreconditions(
      st,
      task,
      stage,
      idx,
      "review",
      approver,
      dispatchPreconditions,
    );
    const effectiveAck = resolveValidatedAckDirectiveSeq(
      st,
      task.id,
      approver,
      ackDirectiveSeq,
      dispatchPreconditions,
      stageId,
    );
    assertStageDispatchAvailable(
      absLedger,
      st,
      task,
      stageId,
      dispatchPreconditions,
    );

    assertStageDependencies(
      st._raw,
      task,
      stageId,
      Boolean(dispatchPreconditions),
    );

    if (stage.currentProposalId === null) {
      throw makeError(
        dispatchPreconditions ? "STALE_DISPATCH" : "INVALID_STATE",
        `Stage "${stageId}" has no active proposal to reject.`,
      );
    }
    const targetProposalId =
      proposalId !== null && proposalId !== undefined
        ? Number(proposalId)
        : stage.currentProposalId;
    if (targetProposalId !== stage.currentProposalId) {
      throw makeError(
        "STALE_DISPATCH",
        `Proposal mismatch on stage "${stageId}": expected proposalId=${targetProposalId}, current=${stage.currentProposalId}.`,
      );
    }
    assertCheckTicket(st._raw, task, idx, targetProposalId, ticket);

    return {
      events: [
        {
          type: "stage.rejected",
          actor,
          payload: {
            taskId: task.id,
            stageId,
            proposalId: targetProposalId,
            basisCid: stageBasis(st._raw, task, idx),
            approver,
            reason: String(reason),
            confirmation: confirmation ? String(confirmation) : null,
            ...stageResultDispatch(dispatchPreconditions, task, stage),
            ackDirectiveSeq: effectiveAck,
          },
        },
      ],
    };
  });

  const updated = state.tasks.get(String(taskId));
  return {
    taskId: updated.id,
    stageId,
    proposalId: events[0].payload.proposalId,
    approver,
    reason: events[0].payload.reason,
    seq: events[0].seq,
  };
}

// ============================================================================
// 8. CommitKnowledge: prepareWikiDraft & updateWiki (Isolated Draft CAS)
// ============================================================================

async function prepareWikiDraftImpl({ ledgerDir, draftDir = null }) {
  const absLedger = resolve(ledgerDir);
  const state = loadLedgerState(absLedger);
  const baseCid = state.wiki?.cid || null;
  const targetDir = draftDir
    ? resolve(draftDir)
    : join(
        absLedger,
        ".wiki-drafts",
        `wiki-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      );
  mkdirSync(targetDir, { recursive: true });

  if (baseCid) {
    const objDir = await resolveBoundObject(
      absLedger,
      baseCid,
      join(absLedger, "wiki"),
      { stable: true },
    );
    copyDirSync(objDir, targetDir);
  } else {
    copyDirSync(join(absLedger, "wiki"), targetDir);
  }

  return {
    draftDir: targetDir,
    baseCid,
  };
}

async function updateWikiImpl({
  ledgerDir,
  actor = "silvermoon",
  fromDir,
  expectedCid,
  summary = null,
}) {
  const absLedger = resolve(ledgerDir);
  if (!expectedCid || !String(expectedCid).trim()) {
    throw new Error(
      "update-wiki requires --expected-cid <cid> for CAS safety.",
    );
  }
  if (!fromDir || !String(fromDir).trim()) {
    throw new Error(
      "update-wiki requires --from <draftDir> (prepare an isolated draft via prepare-wiki-draft; never edit shared wiki/ in place).",
    );
  }
  const source = resolve(fromDir);
  const sharedWikiDir = resolve(join(absLedger, "wiki"));
  if (source.toLowerCase() === sharedWikiDir.toLowerCase()) {
    throw makeError(
      "FORBIDDEN",
      "update-wiki --from cannot point to the shared wiki/ working view. Use an isolated draft directory from prepare-wiki-draft.",
    );
  }

  const absFrom = await stageObject(source);
  ensureValidBundle(absFrom, {
    fallbackTitle: "Project Wiki",
    fallbackEntry: "index.md",
  });
  const stored = await storeObject(absLedger, absFrom);

  const { events } = await publishObjectViews(absLedger, (st) => {
    if (st.wiki.cid !== expectedCid) {
      throw makeError(
        "WIKI_CAS_CONFLICT",
        `Wiki CAS conflict: expectedCid=${expectedCid}, currentHeadCid=${st.wiki.cid}. Re-read wiki and merge before retrying (shared wiki/ untouched).`,
        { expectedCid, headCid: st.wiki.cid },
      );
    }
    return {
      events: [
        {
          type: "wiki.updated",
          actor,
          payload: {
            cid: stored.cid,
            expectedCid,
            summary,
          },
        },
      ],
      views: [{ parts: ["wiki"], cid: stored.cid, source: stored.objectDir }],
    };
  });

  return {
    previousCid: expectedCid,
    cid: stored.cid,
    summary,
    seq: events[0].seq,
  };
}

// ============================================================================
// Helper: list available builtin + imported presets
// ============================================================================

const objectWriter = (fn) =>
  projectWriter((options) => withObjectSnapshots(() => fn(options)));
export const importPreset = objectWriter(importPresetImpl);
export const exportPreset = objectWriter(exportPresetImpl);
export const defineRole = objectWriter(defineRoleImpl);
export const defineTemplate = objectWriter(defineTemplateImpl);
export const createTask = projectWriter(createTaskImpl);
export const proposeStage = objectWriter(proposeStageImpl);
export const prepareWikiDraft = projectWriter(prepareWikiDraftImpl);
export const updateWiki = objectWriter(updateWikiImpl);

export function listAvailablePresets({ ledgerDir, skillRoot }) {
  const state =
    ledgerDir && isLedgerInitialized(ledgerDir)
      ? loadLedgerState(ledgerDir)
      : null;
  const imported = state ? [...state.presets.values()] : [];
  const builtin = [];
  if (skillRoot) {
    const presetsRoot = join(skillRoot, "presets");
    if (existsSync(presetsRoot)) {
      for (const entry of readdirSync(presetsRoot, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const packPath = join(presetsRoot, entry.name, "pack.json");
        if (!existsSync(packPath)) continue;
        try {
          const pack = JSON.parse(readFileSync(packPath, "utf8"));
          builtin.push({
            id: pack.id,
            title: pack.title || pack.id,
            description: pack.description || "",
            path: join(presetsRoot, entry.name),
            roles: pack.roles || [],
            templates: pack.templates || [],
          });
        } catch {
          // ignore malformed dir
        }
      }
    }
  }
  return { builtin, imported };
}
import {
  projectWriter,
  withProjectInitialization,
} from "./project-maintenance.mjs";
