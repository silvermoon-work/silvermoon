import { existsSync, statSync } from "node:fs";
import { join, normalize, resolve } from "node:path";
import { resolveObject } from "./objects.mjs";
import {
  bindTaskParameters,
  normalizeCheckSchema,
  normalizeStageChecks,
  validateCheckBinding,
} from "./check-contract.mjs";
import { loadCheckBundle } from "./check-bundle.mjs";
import { makeError } from "./errors.mjs";
import {
  assertMechanicalCheckTarget,
  loadProposerBundle,
  normalizeMechanicalProposer,
  validateMechanicalBinding,
  validateMechanicalPredecessors,
  validateMechanicalTaskParameters,
} from "./proposer-contract.mjs";

export const ROLE_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const STAGE_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SAFE_DELIVERABLE_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
export const RESERVED_ROLE_IDS = new Set(["user", "silvermoon"]);
export const RESERVED_DELIVERABLE_NAMES = new Set(["context", ".", ".."]);
export const WORKSPACE_MODES = new Set(["none", "dir", "git-worktree"]);

export { detectJointDependencyCycle } from "./dependency-graph.mjs";
export { normalizeTaskTag, normalizeTaskTags } from "./task-tags.mjs";

export function validateRoleId(id) {
  const val = String(id || "").trim();
  if (!val) {
    throw new Error("Role id cannot be empty.");
  }
  if (RESERVED_ROLE_IDS.has(val)) {
    throw new Error(
      `Role id "${val}" is reserved and cannot be used as a worker role.`,
    );
  }
  if (!ROLE_ID_RE.test(val)) {
    throw new Error(
      `Invalid role id "${val}". Must match ${ROLE_ID_RE.toString()}.`,
    );
  }
  return val;
}

export function validateStageId(id) {
  const val = String(id || "").trim();
  if (!val || !STAGE_ID_RE.test(val)) {
    throw new Error(
      `Invalid stage id "${id}". Must match ${STAGE_ID_RE.toString()}.`,
    );
  }
  return val;
}

export function validateDeliverableName(name) {
  const val = String(name || "").trim();
  if (
    !val ||
    val.includes("/") ||
    val.includes("\\") ||
    val.includes("..") ||
    RESERVED_DELIVERABLE_NAMES.has(val) ||
    !SAFE_DELIVERABLE_RE.test(val)
  ) {
    throw new Error(
      `Invalid stage deliverable "${name}". Must be a safe single relative directory name and cannot be "context".`,
    );
  }
  return val;
}

export function normalizeAttachmentPath(rawPath) {
  const val = String(rawPath || "")
    .trim()
    .replace(/\\/g, "/");
  if (!val || val.startsWith("/") || val.includes("\0")) {
    throw new Error(`Invalid attachment path "${rawPath}".`);
  }
  const segments = val.split("/");
  if (segments.some((seg) => !seg || seg === "." || seg === "..")) {
    throw new Error(
      `Invalid attachment path "${rawPath}": path traversal is forbidden.`,
    );
  }
  return segments.join("/");
}

function normalizeAttachments(rawList, defaultSourceCid = null) {
  if (!rawList) return [];
  if (!Array.isArray(rawList)) {
    throw new Error("Stage attachments must be an array.");
  }
  const seen = new Set();
  const out = [];
  for (const item of rawList) {
    let path;
    let sourceCid;
    if (typeof item === "string") {
      path = normalizeAttachmentPath(item);
      sourceCid = defaultSourceCid ? String(defaultSourceCid).trim() : null;
    } else if (item && typeof item === "object") {
      path = normalizeAttachmentPath(item.path);
      sourceCid = item.sourceCid
        ? String(item.sourceCid).trim()
        : defaultSourceCid
          ? String(defaultSourceCid).trim()
          : null;
    } else {
      throw new Error(`Invalid attachment entry: ${JSON.stringify(item)}`);
    }
    if (!sourceCid) {
      throw new Error(
        `Attachment "${path}" is missing sourceCid (cannot freeze reference without templateCid/sourceCid).`,
      );
    }
    const key = `${sourceCid}:${path}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push({ path, sourceCid });
    }
  }
  return out;
}

export function normalizeWorkspaceSpec(raw) {
  if (!raw) {
    return { mode: "none" };
  }
  if (typeof raw !== "object") {
    throw new Error("Workspace specification must be an object.");
  }
  const mode = String(raw.mode || "none").trim();
  if (!WORKSPACE_MODES.has(mode)) {
    throw new Error(
      `Invalid workspace mode "${mode}". Expected one of: none, dir, git-worktree.`,
    );
  }
  if (mode === "none") {
    return { mode: "none" };
  }
  const wsPath = raw.path ? String(raw.path).trim() : "";
  if (!wsPath) {
    throw new Error(`Workspace mode "${mode}" requires a non-empty "path".`);
  }
  const spec = { mode, path: resolve(wsPath) };
  if (mode === "git-worktree" && raw.baseRef) {
    spec.baseRef = String(raw.baseRef).trim();
  }
  return spec;
}

function assertStrictBoolean(value, fieldName, stageId, defaultValue = false) {
  if (value === undefined) return defaultValue;
  if (typeof value !== "boolean") {
    throw new Error(
      `Stage "${stageId}" field "${fieldName}" must be a boolean (got ${typeof value}: ${JSON.stringify(value)}).`,
    );
  }
  return value;
}

function normalizeReviewByRole(raw, stageId, roleRenameMap) {
  const field = `Stage "${stageId}" field "review.byRole"`;
  if (
    !raw ||
    typeof raw !== "object" ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(raw))
  ) {
    throw new Error(`${field} must be an object.`);
  }
  const checkKey = (key) => {
    try {
      if (validateRoleId(key) === key) return;
    } catch (error) {
      throw new Error(
        `${field} has invalid key ${JSON.stringify(key)}: ${error.message}`,
        { cause: error },
      );
    }
    throw new Error(
      `${field} key ${JSON.stringify(key)} must be a worker role ID without surrounding whitespace.`,
    );
  };
  const entries = Object.entries(raw);
  for (const [key, text] of entries) {
    checkKey(key);
    if (typeof text !== "string" || !text.trim()) {
      throw new Error(
        `${field} value for ${JSON.stringify(key)} must be a non-blank string.`,
      );
    }
  }
  const normalized = new Map();
  for (const [key, text] of entries) {
    const target = roleRenameMap?.get(key) ?? key;
    if (target !== key) checkKey(target);
    if (normalized.has(target)) {
      throw new Error(
        `${field} role rename collision on ${JSON.stringify(target)}.`,
      );
    }
    normalized.set(target, text.trim());
  }
  return Object.fromEntries(normalized);
}

export function normalizeStageSpec(
  rawStage,
  { templateCid = null, roleRenameMap = null } = {},
) {
  if (!rawStage || typeof rawStage !== "object") {
    throw new Error("Each stage in TowerSpec must be an object.");
  }
  assertNoLegacyWaitFields(rawStage);
  const id = validateStageId(rawStage.id);
  const label = String(rawStage.label || id).trim();
  const deliverable = validateDeliverableName(rawStage.deliverable || id);
  const proposer = String(rawStage.proposer || "").trim();
  const rawApprovers = rawStage.approvers;
  if (rawApprovers !== undefined && !Array.isArray(rawApprovers)) {
    throw new Error(
      `Stage "${id}" field "approvers" must be an array (got ${typeof rawApprovers}).`,
    );
  }
  const approvers = [];
  const seenApprovers = new Set();
  for (const a of rawApprovers || []) {
    if (typeof a !== "string" || !a.trim()) {
      throw new Error(
        `Stage "${id}" field "approvers" must contain only non-empty strings.`,
      );
    }
    const clean = a.trim();
    if (seenApprovers.has(clean)) continue;
    seenApprovers.add(clean);
    approvers.push(clean);
  }

  const rawPropose =
    rawStage.propose && typeof rawStage.propose === "object"
      ? rawStage.propose
      : {};
  const rawReview =
    rawStage.review && typeof rawStage.review === "object"
      ? rawStage.review
      : {};
  const mechanicalProposer = normalizeMechanicalProposer(
    rawStage.mechanicalProposer,
  );

  return {
    id,
    label,
    deliverable,
    ...normalizeStageChecks(rawStage),
    ...(mechanicalProposer === undefined ? {} : { mechanicalProposer }),
    proposer,
    approvers,
    allowSelfReview: assertStrictBoolean(
      rawStage.allowSelfReview,
      "allowSelfReview",
      id,
      false,
    ),
    skipped: assertStrictBoolean(rawStage.skipped, "skipped", id, false),
    propose: {
      inputs: Array.isArray(rawPropose.inputs)
        ? rawPropose.inputs.map((x) => String(x))
        : [],
      instructions: String(rawPropose.instructions || "").trim(),
      output: String(
        rawPropose.output ||
          "Write index.md in draftDir and publish via worker propose-stage.",
      ).trim(),
      attachments: normalizeAttachments(rawPropose.attachments, templateCid),
    },
    review: {
      instructions: String(rawReview.instructions || "").trim(),
      attachments: normalizeAttachments(rawReview.attachments, templateCid),
      ...(Object.hasOwn(rawReview, "byRole")
        ? { byRole: normalizeReviewByRole(rawReview.byRole, id, roleRenameMap) }
        : {}),
    },
  };
}

/**
 * Normalize a raw TowerSpec (or Template JSON) into canonical deterministic form.
 * Freezes attachment references to `{ path, sourceCid }`.
 */
export function normalizeTowerSpec(
  rawSpec,
  { templateCid = null, roleRenameMap = null } = {},
) {
  if (!rawSpec || typeof rawSpec !== "object") {
    throw new Error("TowerSpec must be an object with a stages array.");
  }
  if (!Array.isArray(rawSpec.stages)) {
    throw new Error("TowerSpec.stages must be an array.");
  }
  assertNoLegacyWaitFields(rawSpec);
  const stages = rawSpec.stages.map((s) =>
    normalizeStageSpec(s, { templateCid, roleRenameMap }),
  );
  return { stages, ...normalizeCheckSchema(rawSpec.parametersSchema) };
}

export function assertNoLegacyWaitFields(spec) {
  if (
    spec &&
    ["parentId", "blocksParent", "waitForChildren", "reopenParent"].some(
      (key) => Object.hasOwn(spec, key),
    )
  ) {
    throw makeError(
      "LEGACY_WAIT_SYNTAX",
      "Parent/child waiting was removed. Use tags for grouping, set-task-deps --at for stage waits, or retry-stage to redo a stage.",
    );
  }
}

export function extractAssetReferences(towerSpec) {
  const seen = new Set();
  const refs = [];
  for (const stage of towerSpec.stages || []) {
    for (const att of [
      ...(stage.propose?.attachments || []),
      ...(stage.review?.attachments || []),
    ]) {
      const key = `${att.sourceCid}:${att.path}`;
      if (!seen.has(key)) {
        seen.add(key);
        refs.push({ path: att.path, sourceCid: att.sourceCid });
      }
    }
  }
  return refs;
}

export function bindTowerParameters(spec, params) {
  const binding = bindTaskParameters(spec, params);
  validateMechanicalTaskParameters(spec?.stages, binding.params);
  return binding;
}

/**
 * Unified TowerSpec validator shared across all template/task/tower mutation entrypoints.
 */
export async function validateTowerSpec(spec, options = {}) {
  const { roles, ledgerDir, params } = options;
  if (!spec || typeof spec !== "object" || !Array.isArray(spec.stages)) {
    throw new Error("Invalid TowerSpec: missing stages array.");
  }
  if (spec.stages.length === 0) {
    throw new Error("Invalid TowerSpec: stages must not be empty.");
  }

  const stageIds = new Set();
  const plans = new Map();
  const proposers = new Set();
  const deliverables = new Set();
  let activeCount = 0;

  validateMechanicalPredecessors(spec.stages);
  if (Object.hasOwn(options, "params"))
    validateMechanicalTaskParameters(spec.stages, params);

  for (const stage of spec.stages) {
    validateStageId(stage.id);
    validateDeliverableName(stage.deliverable);
    if (stage.mechanicalProposer !== undefined) {
      const { cid } = stage.mechanicalProposer;
      validateMechanicalBinding(
        stage.mechanicalProposer,
        spec.parametersSchema,
      );
      if (!proposers.has(cid)) {
        await loadProposerBundle(cid);
        proposers.add(cid);
      }
    }
    for (const item of [...(stage.checks ?? []), ...(stage.checkSlots ?? [])]) {
      if (!plans.has(item.cid))
        plans.set(item.cid, await loadCheckBundle(item.cid));
      const plan = plans.get(item.cid);
      validateCheckBinding(item, plan.parameter.schema, spec.parametersSchema);
      if (
        stage.mechanicalProposer !== undefined &&
        plan.facts.includes("targetHistory")
      )
        assertMechanicalCheckTarget(stage.mechanicalProposer, item);
    }

    if (stageIds.has(stage.id)) {
      throw new Error(`Duplicate stage id in TowerSpec: "${stage.id}".`);
    }
    stageIds.add(stage.id);

    if (deliverables.has(stage.deliverable)) {
      throw new Error(
        `Duplicate stage deliverable in TowerSpec: "${stage.deliverable}".`,
      );
    }
    deliverables.add(stage.deliverable);

    if (!stage.skipped) {
      activeCount += 1;
    }

    assertNoLegacyWaitFields(stage);

    // Proposer validation
    if (!stage.proposer || RESERVED_ROLE_IDS.has(stage.proposer)) {
      throw new Error(
        `Stage "${stage.id}" has invalid proposer "${stage.proposer}". "user" and "silvermoon" cannot be proposers.`,
      );
    }
    if (roles) {
      const proposerRole = roles.get(stage.proposer);
      if (!proposerRole) {
        throw new Error(
          `Stage "${stage.id}" references unknown proposer role "${stage.proposer}".`,
        );
      }
      if (proposerRole.status !== "active") {
        throw new Error(
          `Stage "${stage.id}" references retired proposer role "${stage.proposer}".`,
        );
      }
    }

    // Approvers validation
    if (!Array.isArray(stage.approvers)) {
      throw new Error(`Stage "${stage.id}" approvers must be an array.`);
    }
    const seenApprovers = new Set();
    for (const approver of stage.approvers) {
      if (seenApprovers.has(approver)) {
        throw new Error(
          `Stage "${stage.id}" has duplicate approver "${approver}".`,
        );
      }
      seenApprovers.add(approver);
      if (approver === "silvermoon") {
        throw new Error(
          `Stage "${stage.id}" cannot use reserved role "silvermoon" as an approver.`,
        );
      }
      if (approver !== "user" && roles) {
        const approverRole = roles.get(approver);
        if (!approverRole) {
          throw new Error(
            `Stage "${stage.id}" references unknown approver role "${approver}".`,
          );
        }
        if (approverRole.status !== "active") {
          throw new Error(
            `Stage "${stage.id}" references retired approver role "${approver}".`,
          );
        }
      }
      if (!stage.allowSelfReview && approver === stage.proposer) {
        throw new Error(
          `Stage "${stage.id}" forbids self-review: proposer "${stage.proposer}" cannot be in approvers unless allowSelfReview=true.`,
        );
      }
    }

    // Attachment resolution against immutable object store
    if (ledgerDir) {
      const allAtts = [
        ...(stage.propose?.attachments || []),
        ...(stage.review?.attachments || []),
      ];
      for (const att of allAtts) {
        const normPath = normalizeAttachmentPath(att.path);
        const objDir = await resolveObject(ledgerDir, att.sourceCid);
        const fullPath = resolve(join(objDir, normPath));
        const normalizedObj = normalize(objDir);
        if (
          !fullPath.startsWith(normalizedObj) ||
          !existsSync(fullPath) ||
          !statSync(fullPath).isFile()
        ) {
          throw new Error(
            `Stage "${stage.id}" attachment "${normPath}" not found in object ${att.sourceCid}.`,
          );
        }
      }
    }
  }

  if (activeCount < 1) {
    throw new Error(
      "Invalid TowerSpec: at least 1 stage must be active (not skipped).",
    );
  }

  return true;
}
