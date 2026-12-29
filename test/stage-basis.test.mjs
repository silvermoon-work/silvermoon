import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  scanLedger,
  verifyArchive,
  writeArchive,
} from "../src/archive-format.mjs";
import {
  getCurrentSegmentPath,
  loadLedgerState,
  transact,
  writeSnapshot,
} from "../src/events.mjs";
import { initProject } from "../src/operations.mjs";
import { archiveProject, restoreProject } from "../src/project-archive.mjs";
import { indexDirective, stageBasis } from "../src/stage-basis.mjs";
import { applyEventToRawState, createEmptyRawState } from "../src/tower.mjs";
import { resolveStorage } from "../src/config.mjs";
import { waitForSelection } from "../src/wait-event.mjs";

const vector = "bafkreihgzuc5ngtaiomsphnym6riyawic2tanhmf6tnc3qv7bomhm52mki";

test("the canonical raw CID is stable for the same work regardless of unrelated metadata", () => {
  const raw = createEmptyRawState();
  const task = {
    id: "1",
    priority: "normal",
    tower: {
      stages: [
        {
          stageId: "work",
          contractRevision: 1,
          approvalPolicyRevision: 1,
          proposer: "dev",
          deliverable: "work",
          allowSelfReview: false,
          approvers: [],
        },
      ],
    },
  };
  assert.equal(stageBasis(raw, task, 0), vector);
  task.priority = "urgent";
  task.tags = ["urgent"];
  raw.runner.paused = true;
  raw.directives.set("dir-1", {
    id: "dir-1",
    seq: 1,
    scope: "task",
    taskId: "1",
    stageId: "elsewhere",
    role: null,
    text: "not applicable",
  });
  indexDirective(raw, raw.directives.get("dir-1"));
  assert.equal(stageBasis(raw, task, 0), vector);
  task.tower.stages[0].retryNonce = 2;
  assert.notEqual(stageBasis(raw, task, 0), vector);
});

test("old and unversioned event prefixes fail closed without applying state", () => {
  for (const eventSchemaVersion of [1, undefined, 3]) {
    const raw = createEmptyRawState();
    assert.throws(
      () =>
        applyEventToRawState(raw, {
          seq: 1,
          type: "project.initialized",
          actor: "silvermoon",
          eventSchemaVersion,
          payload: { slug: "demo", goal: "private text" },
        }),
      {
        code: "ANDON_LEDGER_INCOMPATIBLE",
        message: /seq=1, type=project\.initialized, version=(1|3|missing)/,
      },
    );
    assert.equal(raw.latestSeq, 0);
    assert.equal(raw.project, null);
  }
});

test("legacy disk prefixes cannot be hidden by a valid snapshot or restored from a verified archive", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "sm-andon-cutover-"));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const storage = resolveStorage({
    projectSlug: "demo",
    env: { SILVERMOON_HOME: root },
  });
  const ledger = join(root, "projects", "demo");
  await initProject({
    ledgerDir: ledger,
    slug: "demo",
    goal: "PRIVATE-CUTOVER",
  });
  await transact(
    ledger,
    () => ({
      events: [
        {
          type: "runner.paused",
          actor: "silvermoon",
          payload: { reason: "PRIVATE-CUTOVER" },
        },
      ],
    }),
    { segmentSize: 999 },
  );
  const current = getCurrentSegmentPath(ledger);
  const valid = readFileSync(current, "utf8");
  const events = valid.trimEnd().split("\n").map(JSON.parse);
  const snapshot = writeSnapshot(ledger, loadLedgerState(ledger)._raw);
  const snapshotBytes = readFileSync(snapshot);
  assert.equal(loadLedgerState(ledger).latestSeq, 2);

  const modernArchive = join(root, "modern.tar.gz");
  await archiveProject({
    storage,
    project: "demo",
    out: modernArchive,
    keepSource: true,
  });
  const extracted = join(root, "archive-source");
  mkdirSync(extracted);
  const baseManifest = await verifyArchive(
    modernArchive,
    async (manifest, extract) => {
      await extract(extracted);
      return manifest;
    },
  );
  const residual = `${current}.tmp-cutover`;
  writeFileSync(residual, "PRIVATE-CUTOVER");
  for (const [caseId, index, type, version, diagnostic] of [
    ["vone", 0, "project.initialized", 1, "1"],
    ["missing", 0, "project.initialized", undefined, "missing"],
    ["oldstop", 1, "stage.blocked", 2, "2"],
  ]) {
    const changed = events.map((event, i) =>
      i === index ? { ...event, type, eventSchemaVersion: version } : event,
    );
    const bytes =
      changed.map((event) => JSON.stringify(event)).join("\n") + "\n";
    writeFileSync(current, bytes);
    const expected = {
      code: "ANDON_LEDGER_INCOMPATIBLE",
      message: new RegExp(
        `seq=${index + 1}, type=${type}, version=${diagnostic}.*original release offline`,
      ),
    };
    for (const options of [{}, { useSnapshot: false }, { upToSeq: 1 }])
      assert.throws(() => loadLedgerState(ledger, options), expected);
    await assert.rejects(
      transact(ledger, () =>
        assert.fail("incompatible ledger reached transaction callback"),
      ),
      expected,
    );
    await assert.rejects(
      waitForSelection(ledger, {
        adapter: "copilot",
        on: ["need-user"],
        timeoutMs: 80,
      }),
      expected,
    );
    assert.equal(readFileSync(current, "utf8"), bytes);
    assert.deepEqual(readFileSync(snapshot), snapshotBytes);
    assert.equal(readFileSync(residual, "utf8"), "PRIVATE-CUTOVER");
    writeFileSync(getCurrentSegmentPath(extracted), bytes);
    const archive = join(root, `${caseId}.tar.gz`);
    await writeArchive(archive, extracted, {
      ...baseManifest,
      entries: await scanLedger(extracted),
    });
    await assert.rejects(
      restoreProject({ storage, from: archive, slug: caseId }),
      (error) => {
        assert.equal(error.code, expected.code);
        assert.match(error.message, expected.message);
        assert.doesNotMatch(error.message, /PRIVATE-CUTOVER/);
        return true;
      },
    );
    assert.equal(existsSync(join(root, "projects", caseId)), false);
  }
});
