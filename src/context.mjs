import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { computeFileCid } from "./cid.mjs";
import { copyDirSync, resolveBoundObject } from "./objects.mjs";
import { assertDispatchSource } from "./dispatch-source.mjs";
import {
  getLedgerLockPath,
  loadLedgerState,
  withExclusiveLock,
} from "./events.mjs";
import { scaffoldStageBundle } from "./bundle.mjs";

export function getContextFilePath(ledgerDir, taskId, role) {
  return join(ledgerDir, "tasks", String(taskId), "context", `${role}.md`);
}

function defaultContextTemplate(taskId, role) {
  return `# Context — Task ${taskId} (${role})

## 1. Current Baseline
- Stage / Latest CID / Key inputs:

## 2. Decisions & Changes
- Record overrides as \`Previous -> New (Reason)\`:

## 3. Core Invariants & Constraints
-

## 4. Open Risks & Watchlist
-
`;
}

function splitLines(text) {
  if (!text) return [];
  const normalized = text.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  if (lines.length > 0 && lines[lines.length - 1] === "") {
    lines.pop();
  }
  return lines;
}

export function computeUnifiedDiff(baseText, nextText, fromLabel, toLabel) {
  const a = splitLines(baseText);
  const b = splitLines(nextText);
  const m = a.length;
  const n = b.length;

  const dp = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const ops = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      ops.push({ type: " ", line: a[i], aLine: i + 1, bLine: j + 1 });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ type: "-", line: a[i], aLine: i + 1, bLine: j + 1 });
      i += 1;
    } else {
      ops.push({ type: "+", line: b[j], aLine: i + 1, bLine: j + 1 });
      j += 1;
    }
  }
  while (i < m) {
    ops.push({ type: "-", line: a[i], aLine: i + 1, bLine: n + 1 });
    i += 1;
  }
  while (j < n) {
    ops.push({ type: "+", line: b[j], aLine: m + 1, bLine: j + 1 });
    j += 1;
  }

  if (!ops.some((op) => op.type !== " ")) {
    return "(no changes)";
  }

  const CONTEXT = 3;
  const hunks = [];
  let idx = 0;
  while (idx < ops.length) {
    if (ops[idx].type === " ") {
      idx += 1;
      continue;
    }
    const start = Math.max(0, idx - CONTEXT);
    let end = idx;
    while (end < ops.length) {
      if (ops[end].type !== " ") {
        end += 1;
        continue;
      }
      let nextChange = end;
      while (nextChange < ops.length && ops[nextChange].type === " ") {
        nextChange += 1;
      }
      if (nextChange < ops.length && nextChange - end <= CONTEXT * 2) {
        end = nextChange;
      } else {
        end = Math.min(ops.length, end + CONTEXT);
        break;
      }
    }
    hunks.push(ops.slice(start, end));
    idx = end;
  }

  const out = [`--- ${fromLabel}`, `+++ ${toLabel}`];
  for (const hunk of hunks) {
    const aStart = hunk[0].aLine;
    const bStart = hunk[0].bLine;
    const aCount = hunk.filter((op) => op.type !== "+").length;
    const bCount = hunk.filter((op) => op.type !== "-").length;
    out.push(`@@ -${aStart},${aCount} +${bStart},${bCount} @@`);
    for (const op of hunk) {
      out.push(`${op.type}${op.line}`);
    }
  }
  return out.join("\n");
}

export function atomicWriteFile(destPath, content) {
  mkdirSync(resolve(destPath, ".."), { recursive: true });
  const tmpPath = `${destPath}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  writeFileSync(tmpPath, content, "utf8");
  try {
    renameSync(tmpPath, destPath);
  } catch (err) {
    rmSync(tmpPath, { force: true });
    throw err;
  }
}

export async function readContextNote({ ledgerDir, taskId, role }) {
  const filePath = getContextFilePath(ledgerDir, taskId, role);
  if (!existsSync(filePath)) {
    return {
      taskId: String(taskId),
      role,
      path: filePath,
      exists: false,
      cid: null,
      content: "",
    };
  }
  const content = readFileSync(filePath, "utf8");
  const cid = await computeFileCid(filePath);
  return {
    taskId: String(taskId),
    role,
    path: filePath,
    exists: true,
    cid,
    content,
  };
}

export async function initContextInDraft({
  ledgerDir,
  draftDir,
  taskId,
  role,
}) {
  const ctxDir = join(draftDir, "context");
  const metaPath = join(ctxDir, "meta.json");
  const baseFile = join(ctxDir, "base.md");
  const draftFile = join(ctxDir, "draft.md");

  if (existsSync(metaPath)) {
    const meta = JSON.parse(readFileSync(metaPath, "utf8"));
    return {
      dir: ctxDir,
      metaPath,
      baseFile,
      draftFile,
      baseCid: meta.baseCid ?? null,
      existed: Boolean(meta.existed),
      reused: true,
    };
  }

  mkdirSync(ctxDir, { recursive: true });
  const publishedPath = getContextFilePath(ledgerDir, taskId, role);
  let baseCid = null;
  let baseContent = "";
  let draftContent;
  let existed = false;

  if (existsSync(publishedPath)) {
    baseContent = readFileSync(publishedPath, "utf8");
    draftContent = baseContent;
    baseCid = await computeFileCid(publishedPath);
    existed = true;
  } else {
    draftContent = defaultContextTemplate(taskId, role);
  }

  writeFileSync(baseFile, baseContent, "utf8");
  writeFileSync(draftFile, draftContent, "utf8");
  writeFileSync(
    metaPath,
    `${JSON.stringify(
      {
        taskId: String(taskId),
        role,
        baseCid,
        existed,
        createdAt: new Date().toISOString(),
      },
      null,
      2,
    )}\n`,
    "utf8",
  );

  return {
    dir: ctxDir,
    metaPath,
    baseFile,
    draftFile,
    baseCid,
    existed,
    reused: false,
  };
}

async function prepareDraftDirImpl({
  ledgerDir,
  task,
  role,
  stageId = null,
  draftDir = null,
}) {
  const targetDir = draftDir
    ? resolve(draftDir)
    : join(
        ledgerDir,
        "tasks",
        String(task.id),
        ".drafts",
        `${role}-${stageId || "context"}-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      );
  mkdirSync(targetDir, { recursive: true });

  const contextInfo = await initContextInDraft({
    ledgerDir,
    draftDir: targetDir,
    taskId: task.id,
    role,
  });

  let deliverableDir = null;
  if (stageId) {
    if (!task.tower) {
      throw new Error(`Task ${task.id} has no bound tower.`);
    }
    const stage = task.tower.stages.find((s) => s.stageId === stageId);
    if (!stage) {
      throw new Error(`Unknown stage "${stageId}" on task ${task.id}.`);
    }
    deliverableDir = join(targetDir, "deliverable");
    const publishedStageDir = join(
      ledgerDir,
      "tasks",
      String(task.id),
      stage.deliverable,
    );
    const prior = stage.proposals.at(-1);
    if (prior) {
      const frozen = await resolveBoundObject(
        ledgerDir,
        prior.artifactCid,
        publishedStageDir,
        { stable: true },
      );
      copyDirSync(frozen, deliverableDir);
    } else if (existsSync(publishedStageDir)) {
      copyDirSync(publishedStageDir, deliverableDir);
    } else {
      scaffoldStageBundle(deliverableDir, {
        taskId: task.id,
        stageId: stage.stageId,
        stageLabel: stage.label,
      });
    }
  }

  return {
    taskId: String(task.id),
    role,
    stageId,
    draftDir: targetDir,
    deliverableDir,
    context: contextInfo,
  };
}

async function commitContextFromDraftImpl({
  ledgerDir,
  taskId,
  role,
  draftDir,
  expectedCid = undefined,
  cleanup = false,
  dispatchPreconditions = null,
}) {
  const absDraft = resolve(draftDir);
  const ctxDir = join(absDraft, "context");
  const metaPath = join(ctxDir, "meta.json");
  const baseFile = join(ctxDir, "base.md");
  const draftFile = join(ctxDir, "draft.md");

  if (!existsSync(draftFile) || !existsSync(metaPath)) {
    throw new Error(
      `Invalid draftDir (${absDraft}): missing context/draft.md or context/meta.json. Run prepare-draft first.`,
    );
  }
  const meta = JSON.parse(readFileSync(metaPath, "utf8"));
  const targetExpectedCid =
    expectedCid !== undefined ? expectedCid : (meta.baseCid ?? null);
  const oursContent = readFileSync(draftFile, "utf8");
  const baseContent = existsSync(baseFile)
    ? readFileSync(baseFile, "utf8")
    : "";

  const publishedPath = getContextFilePath(ledgerDir, taskId, role);
  const publish = async () => {
    const headExists = existsSync(publishedPath);
    const headCid = headExists ? await computeFileCid(publishedPath) : null;
    const headContent = headExists ? readFileSync(publishedPath, "utf8") : "";

    if ((targetExpectedCid || null) !== (headCid || null)) {
      const theirsFile = join(ctxDir, "theirs.md");
      writeFileSync(theirsFile, headContent, "utf8");
      const err = new Error(
        `Context CAS conflict for task ${taskId} (${role}): expectedCid=${targetExpectedCid || "null"}, headCid=${headCid || "null"}.`,
      );
      err.code = "CONFLICT";
      err.details = {
        taskId: String(taskId),
        role,
        expectedCid: targetExpectedCid || null,
        headCid,
        basePath: baseFile,
        oursPath: draftFile,
        theirsPath: theirsFile,
        theirsVsBase: computeUnifiedDiff(
          baseContent,
          headContent,
          "base",
          "theirs",
        ),
        oursVsBase: computeUnifiedDiff(
          baseContent,
          oursContent,
          "base",
          "ours",
        ),
      };
      throw err;
    }

    atomicWriteFile(publishedPath, oursContent);
    const newCid = await computeFileCid(publishedPath);
    return {
      taskId: String(taskId),
      role,
      path: publishedPath,
      previousCid: headCid,
      cid: newCid,
      cleanedUp: false,
    };
  };

  const commit = () => withExclusiveLock(`${publishedPath}.lock`, publish);
  const res = dispatchPreconditions
    ? await withExclusiveLock(getLedgerLockPath(ledgerDir), () => {
        assertDispatchSource(
          loadLedgerState(ledgerDir),
          dispatchPreconditions,
          { allowCompleted: true },
        );
        return commit();
      })
    : await commit();

  if (cleanup) {
    rmSync(absDraft, { recursive: true, force: true });
    res.cleanedUp = true;
  }
  return res;
}

export const prepareDraftDir = projectWriter(prepareDraftDirImpl);
export const commitContextFromDraft = projectWriter(commitContextFromDraftImpl);

export function cleanupDraftDir(draftDir) {
  const abs = resolve(draftDir);
  if (existsSync(abs)) {
    rmSync(abs, { recursive: true, force: true });
  }
  return { draftDir: abs, removed: true };
}
import { projectWriter } from "./project-maintenance.mjs";
