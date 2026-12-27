import { spawnSync } from "node:child_process";
import {
  closeSync,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  readSync,
  realpathSync,
  writeSync,
} from "node:fs";
import { homedir } from "node:os";
import { delimiter, isAbsolute, join, resolve } from "node:path";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function physical(path) {
  const real = realpathSync.native(path);
  return process.platform === "win32" ? real.toLowerCase() : real;
}

export function copilotSessionProfile() {
  const name = process.platform === "win32" ? "copilot.exe" : "copilot";
  const home = process.env.COPILOT_HOME || join(homedir(), ".copilot");
  // Relative harness homes depend on dispatch cwd and cannot safely be resumed.
  if (!isAbsolute(home)) return null;
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    if (!isAbsolute(dir)) continue;
    const executable = join(dir, name);
    const stat = lstatSync(executable, { throwIfNoEntry: false });
    if (!stat) continue;
    const probe = spawnSync(executable, ["--version"], {
      input: "",
      encoding: "utf8",
      windowsHide: true,
      timeout: 5000,
    });
    if (
      probe.status !== 0 ||
      !/^GitHub Copilot CLI 1\.0\.129\.?\r?$/m.test(probe.stdout)
    )
      return null;
    const homePath = resolve(home);
    return {
      executable,
      fingerprint: [physical(executable), stat.size, stat.mtimeMs, "1.0.129"],
      home: homePath,
      physicalHome: lstatSync(homePath, { throwIfNoEntry: false })
        ? physical(homePath)
        : process.platform === "win32"
          ? homePath.toLowerCase()
          : homePath,
    };
  }
  return null;
}

export function copilotSessionExists(home, id) {
  if (typeof id !== "string" || !uuid.test(id)) return false;
  const state = join(home, "session-state");
  const dir = join(state, id);
  const path = join(dir, "events.jsonl");
  for (const part of [home, state, dir]) {
    if (!lstatSync(part, { throwIfNoEntry: false })?.isDirectory())
      return false;
  }
  if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) return false;
  const target = join(physical(home), "session-state", id, "events.jsonl");
  if (
    physical(path) !==
    (process.platform === "win32" ? target.toLowerCase() : target)
  )
    return false;
  const fd = openSync(path, "r");
  try {
    const buffer = Buffer.alloc(64 * 1024);
    const bytes = readSync(fd, buffer);
    const newline = buffer.subarray(0, bytes).indexOf(10);
    if (newline < 0 || !fstatSync(fd).isFile()) return false;
    const initial = JSON.parse(buffer.toString("utf8", 0, newline));
    return initial.type === "session.start" && initial.data?.sessionId === id;
  } catch (error) {
    if (error instanceof SyntaxError) return false;
    throw error;
  } finally {
    closeSync(fd);
  }
}

export function readCopilotUsage(path) {
  const info = lstatSync(path, { throwIfNoEntry: false });
  if (!info?.isFile() || info.size > 256 * 1024) return null;
  const raw = JSON.parse(readFileSync(path, "utf8"));
  const number = (value) =>
    Number.isSafeInteger(value) && value >= 0 ? value : null;
  const detail = (key) => number(raw.tokenDetails?.[key]?.tokenCount);
  const uncached = detail("input");
  const cached = detail("cache_read");
  const write = detail("cache_write");
  const total =
    uncached === null || cached === null || write === null
      ? null
      : number(uncached + cached + write);
  if (
    typeof raw.sessionStartTime !== "string" ||
    !Number.isFinite(Date.parse(raw.sessionStartTime)) ||
    !Array.isArray(raw.providerModelMetrics) ||
    raw.providerModelMetrics.length !== 1
  )
    return null;
  const [{ provider, modelId, metrics }] = raw.providerModelMetrics;
  if (
    typeof provider?.id !== "string" ||
    typeof modelId !== "string" ||
    !/^[\w.\-:/@]{1,96}$/.test(provider.id) ||
    !/^[\w.\-:/@]{1,96}$/.test(modelId)
  )
    return null;
  return {
    domain: `${provider.id} ${modelId} ${new Date(raw.sessionStartTime).toISOString()}`,
    usage: {
      input_tokens: total === metrics?.usage?.inputTokens ? total : null,
      output_tokens: detail("output"),
      cache_read_tokens: cached,
      billing_units:
        Number.isFinite(raw.totalPremiumRequestCost) &&
        raw.totalPremiumRequestCost >= 0
          ? raw.totalPremiumRequestCost
          : null,
    },
  };
}

export function copilotSessionEvents(pkt, prompt, emit) {
  const startedAt = Date.now();
  let sessionEvent;
  let userTurn;
  let observedTurn;
  const safetyEvents = [];
  let hasOutput = false;
  let modelStarted = false;
  let invalid = false;
  let result;
  let resultSeen = false;
  let messageIds = new Set();
  return {
    line(line) {
      if (line.length > 1024 * 1024 || !line.startsWith("{")) return;
      let event;
      try {
        event = JSON.parse(line);
      } catch (error) {
        if (error instanceof SyntaxError) return;
        throw error;
      }
      const data = event?.data;
      if (event?.type === "user.message") {
        // The native root message can carry parentAgentTaskId. Its exact
        // prompt contains this dispatch ID, so historical messages cannot match.
        if (sessionEvent && !invalid && typeof data?.turnId === "string") {
          observedTurn = data.turnId;
          if (data.content === prompt.trimEnd()) userTurn = data.turnId;
        }
        return;
      }
      if (
        !event ||
        [event, data].some(
          (obj) =>
            obj?.parentAgentTaskId ||
            obj?.agentId ||
            obj?.parentToolCallId ||
            obj?.toolCallId,
        )
      )
        return;
      if (event.type === "session.start" || event.type === "session.resume") {
        if (
          sessionEvent ||
          data?.alreadyInUse !== false ||
          (pkt.session.mode === "resume"
            ? event.type !== "session.resume"
            : event.type !== "session.start" || !uuid.test(data?.sessionId))
        )
          invalid = true;
        sessionEvent = event;
        return;
      }
      if (!sessionEvent || invalid) return;
      const safety =
        event.type === "session.compaction_complete" && data?.success === true
          ? "compacted"
          : event.type === "session.error" &&
              (data?.code === "context_length_exceeded" ||
                data?.errorType === "context_length_exceeded")
            ? "overflow"
            : null;
      if (safety) {
        const timestamp = Date.parse(event.timestamp);
        if (Number.isFinite(timestamp) && timestamp < startedAt) return;
        if (safetyEvents.length >= 16) {
          invalid = true;
          return;
        }
        safetyEvents.push({
          reason: safety,
          turnId: data.turnId,
          ambiguous:
            observedTurn &&
            observedTurn !== userTurn &&
            !Number.isFinite(timestamp),
        });
        return;
      }
      if (!userTurn || observedTurn !== userTurn) return;
      if (event.type === "model.call_start" && data?.turnId === userTurn) {
        modelStarted = true;
        messageIds = new Set();
      }
      if (
        modelStarted &&
        event.type === "assistant.message_start" &&
        data?.phase !== "reasoning"
      )
        messageIds.add(data?.messageId);
      if (
        modelStarted &&
        !hasOutput &&
        event.type === "assistant.message_delta" &&
        messageIds.has(data?.messageId) &&
        typeof data?.deltaContent === "string" &&
        data.deltaContent.trim()
      ) {
        hasOutput = true;
        emit({ kind: "first-output" });
      }
      if (event.type === "result") {
        if (resultSeen) invalid = true;
        resultSeen = true;
        result = event;
      }
    },
    close(copilotUsage) {
      const reasons = new Set();
      for (const { reason, turnId, ambiguous } of safetyEvents) {
        if (turnId && userTurn && turnId !== userTurn) continue;
        if (ambiguous && !(userTurn && turnId === userTurn)) {
          invalid = true;
          continue;
        }
        reasons.add(reason);
      }
      if (reasons.has("overflow"))
        emit({ kind: "error", code: "overflow", beforeWork: false });
      if (reasons.has("compacted"))
        emit({
          kind: "context",
          contextTelemetry: { compactedByHarness: true },
        });
      const expected = pkt.session.sessionId ?? sessionEvent?.data?.sessionId;
      if (
        !invalid &&
        modelStarted &&
        resultSeen &&
        expected === result?.sessionId &&
        uuid.test(expected)
      ) {
        emit({
          kind: "session",
          state: pkt.session.mode === "resume" ? "resumed" : "created",
          sessionId: expected,
          ...(copilotUsage && { copilotUsage }),
        });
      }
    },
  };
}

export function writeCopilotControl(dispatchId, frame) {
  writeSync(4, `${JSON.stringify({ v: 1, dispatchId, ...frame })}\n`);
}
