import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { computeDirectoryCid } from "./cid.mjs";
import {
  SUBAGENT_ROLES,
  resolveEffectiveRoleModels,
  resolveLedgerDir,
  slugifyProjectName,
} from "./config.mjs";
import { appendEvent, readEvents } from "./events.mjs";
import {
  ensureValidStageBundle,
  scaffoldProjectBundle,
  scaffoldStageBundle,
  scaffoldWorkItemBundle,
} from "./bundle.mjs";
import {
  STAGES,
  VALID_KINDS,
  assertValidApprovers,
  assertValidStage,
  compareWorkItemIds,
  defaultTowerConfig,
  getPreviousActiveStage,
  normalizeWorkItemId,
  reduceEvents,
} from "./tower.mjs";

export function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--") {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (token.startsWith("--")) {
      const eq = token.indexOf("=");
      let key;
      let val;
      if (eq !== -1) {
        key = token.slice(2, eq);
        val = token.slice(eq + 1);
      } else {
        key = token.slice(2);
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith("--")) {
          val = next;
          i++;
        } else {
          val = true;
        }
      }
      if (Object.prototype.hasOwnProperty.call(flags, key)) {
        if (!Array.isArray(flags[key])) {
          flags[key] = [flags[key]];
        }
        flags[key].push(val);
      } else {
        flags[key] = val;
      }
    } else {
      positionals.push(token);
    }
  }
  return { positionals, flags };
}

function asArray(val) {
  if (val === undefined || val === false) return [];
  if (Array.isArray(val))
    return val
      .flatMap((v) => String(v).split(","))
      .map((s) => s.trim())
      .filter(Boolean);
  if (val === true) return [];
  return String(val)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function requireString(flags, key, label) {
  const v = flags[key];
  if (typeof v !== "string" || !v.trim()) {
    throw new Error(
      `Missing required option --${key}${label ? ` (${label})` : ""}.`,
    );
  }
  return v.trim();
}

function getLedger(flags) {
  return resolveLedgerDir(
    typeof flags.ledger === "string" ? flags.ledger : undefined,
    typeof flags.project === "string" ? flags.project : undefined,
  );
}

function loadState(ledgerDir) {
  const events = readEvents(ledgerDir);
  return reduceEvents(events);
}

function formatJson(data) {
  return JSON.stringify(data, null, 2);
}

function printResult(flags, data, humanFormatter) {
  if (flags.json) {
    console.log(formatJson(data));
  } else {
    console.log(humanFormatter(data));
  }
}

function formatStageLine(st) {
  const approverStr =
    st.approvers.length > 0 ? st.approvers.join(",") : "none(auto)";
  const cidStr = st.currentCid ? ` cid=${st.currentCid.slice(0, 16)}...` : "";
  const extra =
    st.status === "blocked"
      ? ` [blocked by: ${st.blockedByChildren.join(", ")}]`
      : st.status === "rejected"
        ? ` [rejected: ${st.rejections.map((r) => `${r.approver}: ${r.reason}`).join("; ")}]`
        : st.status === "proposed"
          ? ` [awaiting: ${st.pendingApprovers.join(", ")}]`
          : "";
  return `  - ${st.id.padEnd(15)} ${st.status.padEnd(12)} proposer=${st.proposer.padEnd(4)} approvers=${approverStr}${cidStr}${extra}`;
}

function formatWorkItemHuman(wi) {
  const lines = [
    `${wi.id} [${wi.kind}] ${wi.title} (${wi.complete ? "COMPLETE" : "IN PROGRESS"})`,
    `  parent: ${wi.parentId || "none"}  children: ${wi.children.length ? wi.children.join(", ") : "none"}`,
  ];
  if (wi.relatedTo) {
    lines.push(`  related: ${wi.relatedTo}`);
  }
  lines.push("  Consensus Tower (base -> tip):");
  for (const st of wi.stages) {
    lines.push(formatStageLine(st));
  }
  return lines.join("\n");
}

// --- Shared Action Handlers ---

export async function actionInitProject({ flags, actor }) {
  const goal = requireString(flags, "goal", "one-sentence project goal");
  const slug = slugifyProjectName(
    typeof flags.project === "string" && flags.project.trim()
      ? flags.project
      : typeof flags.name === "string" && flags.name.trim()
        ? flags.name
        : goal.slice(0, 40),
  );
  const ledgerDir = resolveLedgerDir(
    typeof flags.ledger === "string" ? flags.ledger : undefined,
    slug,
  );
  if (existsSync(join(ledgerDir, "events.jsonl"))) {
    throw new Error(`Project ledger already initialized at ${ledgerDir}`);
  }
  scaffoldProjectBundle(ledgerDir, { slug, goal });
  const event = appendEvent(ledgerDir, {
    type: "project.initialized",
    actor,
    payload: { slug, goal },
  });
  const effectiveModels = resolveEffectiveRoleModels({});
  const result = { ledgerDir, slug, goal, event, roleModels: effectiveModels };
  printResult(flags, result, (r) => {
    const lines = [
      `Initialized PMO project "${r.slug}"`,
      `  Ledger: ${r.ledgerDir}`,
      `  Goal:   ${r.goal}`,
      "  Role models (record via set-role-model):",
    ];
    for (const role of SUBAGENT_ROLES) {
      const m = r.roleModels[role];
      lines.push(
        `    - ${role}: ${m.model || "(unset - infer from provider)"} [${m.source}]`,
      );
    }
    return lines.join("\n");
  });
}

export async function actionSetRoleModel({ flags, actor }) {
  const ledgerDir = getLedger(flags);
  const role = requireString(
    flags,
    "role",
    SUBAGENT_ROLES.join("|"),
  ).toLowerCase();
  if (!SUBAGENT_ROLES.includes(role)) {
    throw new Error(
      `Invalid role "${role}". Valid subagent roles: ${SUBAGENT_ROLES.join(", ")}`,
    );
  }
  const model = requireString(flags, "model", "model identifier");
  const reason = typeof flags.reason === "string" ? flags.reason.trim() : "";
  loadState(ledgerDir);
  const event = appendEvent(ledgerDir, {
    type: "role.model.set",
    actor,
    payload: { role, model, reason },
  });
  printResult(
    flags,
    { role, model, reason, event },
    (r) =>
      `Set model for role "${r.role}" -> "${r.model}" (seq=${r.event.seq})`,
  );
}

export async function actionListRoleModels({ flags }) {
  const ledgerDir = getLedger(flags);
  const state = loadState(ledgerDir);
  const effective = resolveEffectiveRoleModels(state.roleModels);
  printResult(flags, effective, (models) => {
    const lines = ["Effective role models:"];
    for (const role of SUBAGENT_ROLES) {
      const m = models[role];
      lines.push(
        `  - ${role.padEnd(5)} ${String(m.model || "(unset)").padEnd(24)} [${m.source}]`,
      );
      lines.push(`          profile: ${m.profile}`);
    }
    return lines.join("\n");
  });
}

export async function actionCreateWorkItem({ flags, actor, forcedKind }) {
  const ledgerDir = getLedger(flags);
  const state = loadState(ledgerDir);
  const title = requireString(flags, "title", "work item title");
  const kind =
    forcedKind ||
    (typeof flags.kind === "string"
      ? flags.kind.trim().toLowerCase()
      : "feature");
  if (!VALID_KINDS.includes(kind)) {
    throw new Error(
      `Invalid kind "${kind}". Valid kinds: ${VALID_KINDS.join(", ")}`,
    );
  }
  const parentId =
    typeof flags.parent === "string" ? normalizeWorkItemId(flags.parent) : null;
  if (parentId && !state.workItems.has(parentId)) {
    throw new Error(`Parent work item "${parentId}" does not exist.`);
  }
  const relatedTo =
    typeof flags.related === "string"
      ? normalizeWorkItemId(flags.related)
      : null;
  if (relatedTo && !state.workItems.has(relatedTo)) {
    throw new Error(`Related work item "${relatedTo}" does not exist.`);
  }
  const description =
    typeof flags.description === "string" ? flags.description.trim() : "";

  const defaults = defaultTowerConfig(kind);
  let skippedStages = defaults.skippedStages;
  if (flags.skip !== undefined) {
    const requestedSkips = asArray(flags.skip);
    for (const s of requestedSkips) assertValidStage(s);
    skippedStages = [...new Set(requestedSkips)];
  }

  const id = state.nextWorkItemId;
  const wiDir = scaffoldWorkItemBundle(ledgerDir, {
    id,
    title,
    kind,
    parentId,
    description,
  });
  const event = appendEvent(ledgerDir, {
    type: "work_item.created",
    actor,
    payload: {
      id,
      title,
      kind,
      parentId,
      relatedTo,
      description,
      skippedStages,
      stageApprovers: defaults.stageApprovers,
    },
  });
  const nextState = loadState(ledgerDir);
  const wi = nextState.workItems.get(id);
  printResult(
    flags,
    { id, dir: wiDir, event, workItem: wi },
    (r) =>
      `Created ${r.id} (${r.workItem.kind}) at ${r.dir}\n${formatWorkItemHuman(r.workItem)}`,
  );
}

export async function actionConfigureTower({ flags, actor }) {
  const ledgerDir = getLedger(flags);
  const state = loadState(ledgerDir);
  const id = normalizeWorkItemId(
    requireString(flags, "work-item", "work item ID"),
  );
  const wi = state.workItems.get(id);
  if (!wi) throw new Error(`Work item "${id}" does not exist.`);

  const currentSkipped = new Set(
    wi.stages.filter((s) => s.skipped).map((s) => s.id),
  );
  const toSkip = asArray(flags.skip);
  const toEnable = asArray(flags.enable);
  if (toSkip.length === 0 && toEnable.length === 0) {
    throw new Error(
      "Provide at least one of --skip <stage,...> or --enable <stage,...>.",
    );
  }
  for (const s of [...toSkip, ...toEnable]) assertValidStage(s);
  for (const s of toSkip) currentSkipped.add(s);
  for (const s of toEnable) currentSkipped.delete(s);

  if (currentSkipped.size === STAGES.length) {
    throw new Error("Cannot skip all 6 stages of a work item.");
  }

  const skippedStages = STAGES.filter((s) => currentSkipped.has(s.id)).map(
    (s) => s.id,
  );
  const event = appendEvent(ledgerDir, {
    type: "work_item.tower.configured",
    actor,
    payload: { id, skippedStages },
  });
  const updated = loadState(ledgerDir).workItems.get(id);
  printResult(
    flags,
    { id, skippedStages, event, workItem: updated },
    (r) =>
      `Updated tower configuration for ${r.id}\n${formatWorkItemHuman(r.workItem)}`,
  );
}

export async function actionSetStageApprovers({ flags, actor }) {
  const ledgerDir = getLedger(flags);
  const state = loadState(ledgerDir);
  const id = normalizeWorkItemId(
    requireString(flags, "work-item", "work item ID"),
  );
  const wi = state.workItems.get(id);
  if (!wi) throw new Error(`Work item "${id}" does not exist.`);
  const stageDef = assertValidStage(requireString(flags, "stage", "stage ID"));

  let approvers;
  if (
    flags.none === true ||
    flags.approvers === "" ||
    flags.approvers === "none"
  ) {
    approvers = [];
  } else if (flags.approvers !== undefined) {
    approvers = assertValidApprovers(asArray(flags.approvers));
  } else {
    throw new Error(
      "Provide --approvers <role1,role2> or --none for 0 approvers.",
    );
  }

  const event = appendEvent(ledgerDir, {
    type: "work_item.stage.approvers.set",
    actor,
    payload: { id, stage: stageDef.id, approvers },
  });
  const updated = loadState(ledgerDir).workItems.get(id);
  printResult(
    flags,
    { id, stage: stageDef.id, approvers, event, workItem: updated },
    (r) =>
      `Set approvers for ${r.id}/${r.stage} -> [${r.approvers.join(", ") || "none"}]\n${formatWorkItemHuman(r.workItem)}`,
  );
}

function getManagedDraftsRoot() {
  return resolve(tmpdir(), "pmo-drafts");
}

function isInsideManagedDrafts(dirPath) {
  const rel = relative(getManagedDraftsRoot(), resolve(dirPath));
  return Boolean(
    rel &&
    !rel.startsWith("..") &&
    !rel.startsWith("/") &&
    !rel.startsWith("\\"),
  );
}

function replaceDirectory(srcDir, destDir) {
  const parent = resolve(destDir, "..");
  mkdirSync(parent, { recursive: true });
  const stagingDir = `${destDir}.staging-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const backupDir = `${destDir}.backup-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  cpSync(srcDir, stagingDir, { recursive: true });
  const hadDest = existsSync(destDir);
  if (hadDest) {
    renameSync(destDir, backupDir);
  }
  try {
    renameSync(stagingDir, destDir);
  } catch (err) {
    if (hadDest && existsSync(backupDir) && !existsSync(destDir)) {
      renameSync(backupDir, destDir);
    }
    rmSync(stagingDir, { recursive: true, force: true });
    throw err;
  }
  if (hadDest) {
    rmSync(backupDir, { recursive: true, force: true });
  }
}

export async function actionPrepareDraft({ flags, actor, defaultStageId }) {
  const ledgerDir = getLedger(flags);
  const state = loadState(ledgerDir);
  const id = normalizeWorkItemId(
    requireString(flags, "work-item", "work item ID"),
  );
  const wi = state.workItems.get(id);
  if (!wi) throw new Error(`Work item "${id}" does not exist.`);

  const rawStage =
    typeof flags.stage === "string" ? flags.stage.trim() : defaultStageId;
  if (!rawStage) {
    throw new Error("Missing required option --stage <stage-id>.");
  }
  const stageDef = assertValidStage(rawStage);
  if (stageDef.proposer !== actor) {
    throw new Error(
      `Role "${actor}" cannot prepare a draft for stage "${stageDef.id}". Fixed proposer is "${stageDef.proposer}".`,
    );
  }
  const stageState = wi.stages.find((s) => s.id === stageDef.id);
  if (stageState.skipped) {
    throw new Error(
      `Stage "${stageDef.id}" is skipped for work item ${id}. Enable it via configure-tower first.`,
    );
  }

  const draftsRoot = getManagedDraftsRoot();
  mkdirSync(draftsRoot, { recursive: true });
  const prefix = `${state.project.slug || "project"}-wi${id}-${stageDef.id}-`;
  const draftDir = mkdtempSync(join(draftsRoot, prefix));

  const publishedDir = join(ledgerDir, "work-items", id, stageDef.deliverable);
  let copiedFromPublished = false;
  if (existsSync(publishedDir)) {
    cpSync(publishedDir, draftDir, { recursive: true });
    copiedFromPublished = true;
  } else {
    scaffoldStageBundle(draftDir, {
      workItemId: id,
      stageId: stageDef.id,
      stageLabel: stageDef.label,
    });
  }

  printResult(
    flags,
    {
      id,
      stage: stageDef.id,
      deliverable: stageDef.deliverable,
      draftDir,
      copiedFromPublished,
    },
    (r) =>
      `Prepared draft bundle for work item ${r.id}/${r.stage} (${r.copiedFromPublished ? "copied from published" : "new scaffold"}):\n  ${r.draftDir}`,
  );
}

export async function actionProposeStage({ flags, actor, stageId }) {
  const ledgerDir = getLedger(flags);
  const state = loadState(ledgerDir);
  const id = normalizeWorkItemId(
    requireString(flags, "work-item", "work item ID"),
  );
  const wi = state.workItems.get(id);
  if (!wi) throw new Error(`Work item "${id}" does not exist.`);

  const stageDef = assertValidStage(stageId);
  if (stageDef.proposer !== actor) {
    throw new Error(
      `Role "${actor}" cannot propose stage "${stageDef.id}". Fixed proposer is "${stageDef.proposer}".`,
    );
  }

  const stageState = wi.stages.find((s) => s.id === stageDef.id);
  if (stageState.skipped) {
    throw new Error(
      `Stage "${stageDef.id}" is skipped for work item ${id}. Enable it via configure-tower first.`,
    );
  }

  const prevActive = getPreviousActiveStage(wi, stageDef.id);
  if (prevActive && prevActive.status !== "approved") {
    throw new Error(
      `Cannot propose "${stageDef.id}" for work item ${id}: prerequisite stage "${prevActive.id}" is "${prevActive.status}" (must be "approved").`,
    );
  }

  const fromDir = resolve(
    requireString(
      flags,
      "from",
      "path to draft bundle directory (from prepare-draft)",
    ),
  );
  if (!existsSync(fromDir) || !statSync(fromDir).isDirectory()) {
    throw new Error(
      `Draft bundle directory does not exist or is not a directory: ${fromDir}`,
    );
  }

  ensureValidStageBundle(fromDir, {
    workItemId: id,
    stageId: stageDef.id,
    stageLabel: stageDef.label,
  });

  const cid = await computeDirectoryCid(fromDir);
  const baseCid = prevActive ? prevActive.currentCid : null;
  const summary = typeof flags.summary === "string" ? flags.summary.trim() : "";

  const publishedDir = join(ledgerDir, "work-items", id, stageDef.deliverable);
  replaceDirectory(fromDir, publishedDir);

  const event = appendEvent(ledgerDir, {
    type: "stage.proposed",
    actor,
    payload: {
      id,
      stage: stageDef.id,
      cid,
      baseCid,
      dir: stageDef.deliverable,
      summary,
    },
  });

  let draftCleaned = false;
  if (!flags["keep-draft"] && isInsideManagedDrafts(fromDir)) {
    rmSync(fromDir, { recursive: true, force: true });
    draftCleaned = true;
  }

  const updated = loadState(ledgerDir).workItems.get(id);
  const updatedStage = updated.stages.find((s) => s.id === stageDef.id);
  printResult(
    flags,
    {
      id,
      stage: stageDef.id,
      dir: stageDef.deliverable,
      cid,
      baseCid,
      status: updatedStage.status,
      draftCleaned,
      event,
      workItem: updated,
    },
    (r) =>
      `Proposed ${r.id}/${r.stage} (cid=${r.cid}, status=${r.status}${r.draftCleaned ? ", draft cleaned" : ""})\n${formatWorkItemHuman(r.workItem)}`,
  );
}

export async function actionReviewStage({
  flags,
  actor,
  approverRole,
  decision,
}) {
  const ledgerDir = getLedger(flags);
  const state = loadState(ledgerDir);
  const id = normalizeWorkItemId(
    requireString(flags, "work-item", "work item ID"),
  );
  const wi = state.workItems.get(id);
  if (!wi) throw new Error(`Work item "${id}" does not exist.`);

  const stageDef = assertValidStage(requireString(flags, "stage", "stage ID"));
  const stageState = wi.stages.find((s) => s.id === stageDef.id);
  if (stageState.skipped) {
    throw new Error(`Stage "${stageDef.id}" is skipped for work item ${id}.`);
  }
  if (!stageState.approvers.includes(approverRole)) {
    throw new Error(
      `Role "${approverRole}" is not an assigned approver for ${id}/${stageDef.id}. Assigned approvers: [${stageState.approvers.join(", ") || "none"}].`,
    );
  }
  if (stageState.status === "blocked") {
    throw new Error(
      `Stage "${stageDef.id}" for work item ${id} is blocked by incomplete children: ${stageState.blockedByChildren.join(", ")}.`,
    );
  }
  if (
    !stageState.currentCid ||
    stageState.status === "pending" ||
    stageState.status === "invalidated"
  ) {
    throw new Error(
      `Stage "${stageDef.id}" for work item ${id} has no valid current proposal to review (status=${stageState.status}).`,
    );
  }

  if (
    typeof flags.cid === "string" &&
    flags.cid.trim() &&
    flags.cid.trim() !== stageState.currentCid
  ) {
    throw new Error(
      `CID mismatch: provided ${flags.cid.trim()}, but current proposed CID is ${stageState.currentCid}.`,
    );
  }

  // Verify published stage bundle directory on disk still matches proposed CID
  const publishedDir = join(ledgerDir, "work-items", id, stageDef.deliverable);
  if (!existsSync(publishedDir) || !statSync(publishedDir).isDirectory()) {
    throw new Error(
      `Published stage bundle directory missing on disk: ${publishedDir}`,
    );
  }
  const diskCid = await computeDirectoryCid(publishedDir);
  if (diskCid !== stageState.currentCid) {
    throw new Error(
      `Published bundle on disk (${diskCid}) differs from proposed CID (${stageState.currentCid}). Proposer must re-propose before review.`,
    );
  }

  let event;
  if (decision === "approved") {
    const comment =
      typeof flags.comment === "string" ? flags.comment.trim() : "";
    event = appendEvent(ledgerDir, {
      type: "stage.approved",
      actor,
      payload: {
        id,
        stage: stageDef.id,
        cid: stageState.currentCid,
        approver: approverRole,
        comment,
      },
    });
  } else {
    const reason = requireString(flags, "reason", "rejection reason");
    event = appendEvent(ledgerDir, {
      type: "stage.rejected",
      actor,
      payload: {
        id,
        stage: stageDef.id,
        cid: stageState.currentCid,
        approver: approverRole,
        reason,
      },
    });
  }

  const updated = loadState(ledgerDir).workItems.get(id);
  const updatedStage = updated.stages.find((s) => s.id === stageDef.id);
  printResult(
    flags,
    {
      id,
      stage: stageDef.id,
      decision,
      approver: approverRole,
      cid: stageState.currentCid,
      status: updatedStage.status,
      event,
      workItem: updated,
    },
    (r) =>
      `${r.decision === "approved" ? "Approved" : "Rejected"} ${r.id}/${r.stage} as ${r.approver} (cid=${r.cid}, status=${r.status})\n${formatWorkItemHuman(r.workItem)}`,
  );
}

export async function actionUpdateWiki({ flags, actor }) {
  const ledgerDir = getLedger(flags);
  loadState(ledgerDir);
  const wikiRoot = resolve(ledgerDir, "wiki");
  if (!existsSync(wikiRoot) || !statSync(wikiRoot).isDirectory()) {
    throw new Error(`Wiki bundle directory does not exist: ${wikiRoot}`);
  }
  const cid = await computeDirectoryCid(wikiRoot);
  const summary = typeof flags.summary === "string" ? flags.summary.trim() : "";
  const event = appendEvent(ledgerDir, {
    type: "wiki.updated",
    actor,
    payload: { cid, summary },
  });
  printResult(
    flags,
    { wikiRoot, cid, summary, event },
    (r) =>
      `Recorded wiki bundle update (cid=${r.cid}${r.summary ? `, summary="${r.summary}"` : ""})`,
  );
}

export async function actionShowWorkItem({ flags }) {
  const ledgerDir = getLedger(flags);
  const state = loadState(ledgerDir);
  const id = normalizeWorkItemId(
    requireString(flags, "work-item", "work item ID"),
  );
  const wi = state.workItems.get(id);
  if (!wi) throw new Error(`Work item "${id}" does not exist.`);

  const bundleCid = await computeDirectoryCid(
    join(ledgerDir, "work-items", id),
  );
  printResult(
    flags,
    { ...wi, bundleCid },
    (r) => `${formatWorkItemHuman(r)}\n  bundleCid: ${r.bundleCid}`,
  );
}

export async function actionListWorkItems({ flags }) {
  const ledgerDir = getLedger(flags);
  const state = loadState(ledgerDir);
  let items = [...state.workItems.values()].sort((a, b) =>
    compareWorkItemIds(a.id, b.id),
  );
  if (typeof flags.kind === "string") {
    items = items.filter((i) => i.kind === flags.kind.trim().toLowerCase());
  }
  if (typeof flags.parent === "string") {
    const pid = normalizeWorkItemId(flags.parent);
    items = items.filter((i) => i.parentId === pid);
  }
  if (flags.incomplete === true) {
    items = items.filter((i) => !i.complete);
  }
  printResult(flags, items, (list) => {
    if (list.length === 0) return "No work items found.";
    return list
      .map((wi) => {
        const active = wi.stages.filter((s) => !s.skipped);
        const cur =
          active.find((s) => s.status !== "approved") ||
          active[active.length - 1];
        const stageSummary = cur ? `${cur.id}:${cur.status}` : "none";
        return `${wi.id} [${wi.kind.padEnd(7)}] ${(wi.complete ? "DONE" : "OPEN").padEnd(4)} parent=${(wi.parentId || "-").padEnd(9)} ${stageSummary.padEnd(26)} ${wi.title}`;
      })
      .join("\n");
  });
}

export async function actionShowStatus({ flags }) {
  const ledgerDir = getLedger(flags);
  const state = loadState(ledgerDir);
  const effectiveModels = resolveEffectiveRoleModels(state.roleModels);
  const items = [...state.workItems.values()].sort((a, b) =>
    compareWorkItemIds(a.id, b.id),
  );
  const summary = {
    ledgerDir,
    project: state.project,
    eventCount: state.eventCount,
    roleModels: effectiveModels,
    wiki: state.wiki.latest || null,
    workItemCount: items.length,
    completedWorkItems: items.filter((i) => i.complete).length,
    workItems: items,
  };
  printResult(flags, summary, (s) => {
    const lines = [
      `Project: ${s.project.slug} (${s.completedWorkItems}/${s.workItemCount} work items complete, ${s.eventCount} events)`,
      `Goal:    ${s.project.goal}`,
      `Ledger:  ${s.ledgerDir}`,
      "",
      "Role Models:",
    ];
    for (const role of SUBAGENT_ROLES) {
      const m = s.roleModels[role];
      lines.push(
        `  - ${role.padEnd(5)} ${String(m.model || "(unset)").padEnd(24)} [${m.source}]`,
      );
    }
    lines.push("", "Work Items:");
    if (s.workItems.length === 0) {
      lines.push("  (none)");
    } else {
      for (const wi of s.workItems) {
        const active = wi.stages.filter((st) => !st.skipped);
        const cur =
          active.find((st) => st.status !== "approved") ||
          active[active.length - 1];
        lines.push(
          `  - ${wi.id} [${wi.kind}] ${wi.complete ? "DONE" : "OPEN"} (${cur ? `${cur.id}:${cur.status}` : "-"}) ${wi.title}`,
        );
      }
    }
    return lines.join("\n");
  });
}

export async function runRoleCli({ roleName, description, commands, argv }) {
  const { positionals, flags } = parseArgs(argv);
  const cmd = positionals[0];

  if (!cmd || cmd === "help" || flags.help) {
    const lines = [
      `${roleName} CLI — ${description}`,
      "",
      `Usage: ${roleName} <command> [options]`,
      "",
      "Commands:",
    ];
    for (const [name, def] of Object.entries(commands)) {
      lines.push(`  ${name.padEnd(24)} ${def.summary}`);
    }
    lines.push(
      "",
      "Common options:",
      "  --ledger <path>          Path to project ledger directory (or set PMO_LEDGER)",
      "  --project <slug>         Project slug under ~/.pmo/projects/<slug>",
      "  --json                   Output structured JSON",
    );
    console.log(lines.join("\n"));
    return;
  }

  const handler = commands[cmd];
  if (!handler) {
    const available = Object.keys(commands).join(", ");
    console.error(
      `Unknown command "${cmd}" for role "${roleName}". Available commands: ${available}`,
    );
    process.exitCode = 1;
    return;
  }

  try {
    await handler.run({ flags, positionals: positionals.slice(1) });
  } catch (err) {
    if (flags.json) {
      console.error(JSON.stringify({ error: err.message }));
    } else {
      console.error(`Error: ${err.message}`);
    }
    process.exitCode = 1;
  }
}
