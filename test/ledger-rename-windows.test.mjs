import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import {
  addDirective,
  getCurrentSegmentPath,
  initProject,
  listSealedSegments,
  readEvents,
  readLatestSnapshot,
} from "../lib/core.mjs";

const readerScript = fileURLToPath(
  new URL("./ledger-rename-reader.ps1", import.meta.url),
);
const sleeper = new Int32Array(new SharedArrayBuffer(4));

test(
  "Windows: 100 directives survive overlapping reader handles and segment rotation",
  { skip: process.platform !== "win32", timeout: 45_000 },
  async (t) => {
    const root = resolve(dirname(readerScript), "..", ".test-tmp");
    fs.mkdirSync(root, { recursive: true });
    const control = fs.mkdtempSync(join(root, "rename-reader-"));
    t.after(() => fs.rmSync(control, { recursive: true, force: true }));
    const ledgerDir = join(control, "ledger");
    const current = getCurrentSegmentPath(ledgerDir);
    const previousSize = process.env.SILVERMOON_EVENT_SEGMENT_SIZE;
    process.env.SILVERMOON_EVENT_SEGMENT_SIZE = "50";
    t.after(() => {
      if (previousSize === undefined)
        delete process.env.SILVERMOON_EVENT_SEGMENT_SIZE;
      else process.env.SILVERMOON_EVENT_SEGMENT_SIZE = previousSize;
    });
    await initProject({ ledgerDir, slug: "rename-reader", goal: "test" });

    const child = spawn(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-File",
        readerScript,
        current,
        control,
      ],
      { stdio: ["ignore", "pipe", "pipe"], timeout: 40_000, windowsHide: true },
    );
    let output = "";
    let stderr = "";
    let spawnError;
    child.stdout.setEncoding("utf8").on("data", (chunk) => (output += chunk));
    child.stderr.setEncoding("utf8").on("data", (chunk) => (stderr += chunk));
    child.on("error", (error) => (spawnError = error));
    const exited = new Promise((done) => child.once("close", done));
    const marker = (name) => join(control, name);
    let readerExit;

    const conflicts = {};
    let caseId = 0;
    const rename = fs.renameSync;
    const controlled = new Set();
    try {
      const start = performance.now();
      while (!fs.existsSync(marker("ready"))) {
        assert.ok(
          !spawnError && child.exitCode === null,
          stderr || `${spawnError}`,
        );
        assert.ok(performance.now() - start < 10_000, "Reader did not start");
        await delay(10);
      }

      t.mock.method(fs, "renameSync", (from, to) => {
        const phase =
          from === current
            ? "rotation"
            : to === current && fs.existsSync(current)
              ? "replacement"
              : null;
        if (!phase || controlled.has(phase)) return rename(from, to);
        const id = ++caseId;
        fs.writeFileSync(marker(`request-${id}`), "");
        const start = performance.now();
        try {
          while (!fs.existsSync(marker(`held-${id}`))) {
            if (fs.existsSync(marker("reader-error"))) {
              assert.fail(fs.readFileSync(marker("reader-error"), "utf8"));
            }
            assert.ok(performance.now() - start < 5_000, `No ${phase} hold`);
            Atomics.wait(sleeper, 0, 0, 2);
          }
          rename(from, to);
        } catch (error) {
          assert.ok(["EPERM", "EACCES", "EBUSY"].includes(error.code), error);
          conflicts[phase] = error.code;
          controlled.add(phase);
          throw error;
        } finally {
          fs.writeFileSync(marker(`release-${id}`), "");
        }
        assert.fail(`The reader handle did not block ${phase}`);
      });
      syncBuiltinESMExports();

      const firstSeq = readEvents(ledgerDir).at(-1).seq + 1;
      const texts = Array.from({ length: 100 }, (_, i) => `directive-${i}`);
      for (const [i, text] of texts.entries()) {
        const result = await addDirective({
          ledgerDir,
          scope: "project",
          text,
        });
        assert.equal(result.seq, firstSeq + i);
      }
      assert.deepEqual([...controlled], ["replacement", "rotation"]);

      const events = readEvents(ledgerDir);
      assert.deepEqual(
        events.map((e) => e.seq),
        Array.from({ length: firstSeq + texts.length - 1 }, (_, i) => i + 1),
      );
      assert.deepEqual(
        events
          .filter((e) => e.type === "directive.added")
          .map((e) => e.payload.text),
        texts,
      );
      const sealed = listSealedSegments(ledgerDir);
      assert.equal(sealed.length, 2);
      assert.equal(readLatestSnapshot(ledgerDir).seq, sealed.at(-1).endSeq);
      assert.deepEqual(
        fs
          .readdirSync(ledgerDir, { recursive: true })
          .filter((name) => name.includes(".tmp-")),
        [],
      );
    } finally {
      t.mock.restoreAll();
      syncBuiltinESMExports();
      fs.writeFileSync(marker("stop"), "");
      readerExit = await exited;
    }
    assert.equal(readerExit, 0, stderr || `${spawnError}`);
    const report = JSON.parse(output);
    assert.equal(report.holds, 2);
    assert.ok(
      report.observations > report.holds,
      "No concurrent polling observations",
    );
    t.diagnostic(
      `${process.version}: writes=100, conflicts=${JSON.stringify(conflicts)}, reader observations=${report.observations}, rotations=2, failed writes=0, residuals=0, replay=exact`,
    );
  },
);
