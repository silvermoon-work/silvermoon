import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { computeFileCid } from "./cid.mjs";

export const ROLE_CONTEXT_TEMPLATES = {
  pm: (id) => `# Context — Work Item ${id} (pm)

## 1. Current Baseline
- Stage / Latest CID / Key inputs:

## 2. Decisions & Changes
- Record overrides as \`Previous -> New (Reason)\`:

## 3. User Preferences & Non-Goals
-

## 4. Open Questions for User
-

## 5. Acceptance Sensitivities
-
`,
  arch: (id) => `# Context — Work Item ${id} (arch)

## 1. Current Baseline
- Stage / Repo / Branch / Commit / Key inputs:

## 2. Decisions & Changes
- Record overrides as \`Previous -> New (Reason)\`:

## 3. Core Invariants & Contract Red Lines
-

## 4. Ruled-Out Approaches & Rationale
-

## 5. Review Watchlist & Residual Risks
-
`,
  dev: (id) => `# Context — Work Item ${id} (dev)

## 1. Current Baseline
- Stage / Worktree / Branch / Commit SHA:

## 2. Decisions & Changes
- Record overrides as \`Previous -> New (Reason)\`:

## 3. Worktree & Verification Commands
-

## 4. Codebase Pitfalls & Implementation Constraints
-

## 5. Active Rework / Review Findings
-
`,
  qa: (id) => `# Context — Work Item ${id} (qa)

## 1. Current Baseline
- Stage / Verified commit / Environment:

## 2. Decisions & Changes
- Record overrides as \`Previous -> New (Reason)\`:

## 3. Isolated Test Environment & Repro Setup
-

## 4. High-Risk Regressions & Failure Patterns
-

## 5. Explicit Uncovered Scope
-
`,
};

export function getContextFilePath(ledgerDir, workItemId, role) {
  return join(ledgerDir, "work-items", workItemId, "context", `${role}.md`);
}

function sleepSync(ms) {
  const buf = new SharedArrayBuffer(4);
  const arr = new Int32Array(buf);
  Atomics.wait(arr, 0, 0, ms);
}

export async function withFileLock(targetPath, fn) {
  const dir = resolve(targetPath, "..");
  mkdirSync(dir, { recursive: true });
  const lockPath = `${targetPath}.lock`;
  const deadline = Date.now() + 10_000;
  let fd = null;
  while (fd === null) {
    try {
      fd = openSync(lockPath, "wx");
      writeFileSync(fd, `${process.pid} ${new Date().toISOString()}\n`, "utf8");
    } catch (err) {
      if (err && err.code === "EEXIST") {
        try {
          const st = statSync(lockPath);
          if (Date.now() - st.mtimeMs > 30_000) {
            unlinkSync(lockPath);
            continue;
          }
        } catch {
          continue;
        }
        if (Date.now() > deadline) {
          throw new Error(`Timed out acquiring context lock: ${lockPath}`, {
            cause: err,
          });
        }
        sleepSync(20);
        continue;
      }
      throw err;
    }
  }
  try {
    return await fn();
  } finally {
    try {
      closeSync(fd);
    } catch {
      // ignore
    }
    try {
      unlinkSync(lockPath);
    } catch {
      // ignore
    }
  }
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

  // LCS dynamic programming table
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

  const hasChanges = ops.some((op) => op.type !== " ");
  if (!hasChanges) {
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

export async function initContextInDraft({
  ledgerDir,
  draftDir,
  workItemId,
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
  const publishedPath = getContextFilePath(ledgerDir, workItemId, role);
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
    const tmpl = ROLE_CONTEXT_TEMPLATES[role];
    draftContent = tmpl
      ? tmpl(workItemId)
      : `# Context — Work Item ${workItemId} (${role})\n\n`;
  }

  writeFileSync(baseFile, baseContent, "utf8");
  writeFileSync(draftFile, draftContent, "utf8");
  writeFileSync(
    metaPath,
    `${JSON.stringify(
      {
        workItemId,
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
