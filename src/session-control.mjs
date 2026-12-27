import { sessionIdPattern, validContextTelemetry } from "./runner-sessions.mjs";
import { copilotUsageSnapshot } from "./runner-session-usage.mjs";

const reasons = {
  missing: "session-missing",
  "resume-failed": "resume-failed",
  overflow: "overflow",
};
const fields = {
  session: ["state", "sessionId", "copilotUsage"],
  error: ["code", "beforeWork"],
  context: ["contextTelemetry"],
  "first-output": [],
};

export function sessionControl(pkt, startedAt, copilot = false) {
  let control = {};
  let pending = "";
  let count = 0;
  let invalid = false;
  let contextSeen = false;
  function accept(raw) {
    const { kind, v, dispatchId } = raw ?? {};
    if (
      v !== 1 ||
      dispatchId !== pkt.dispatchId ||
      !Object.hasOwn(fields, kind) ||
      Object.keys(raw).some(
        (key) =>
          !["v", "dispatchId", "kind"].includes(key) &&
          !fields[kind].includes(key),
      )
    )
      return false;
    switch (kind) {
      case "session": {
        if (
          control.sessionId ||
          control.beforeWork ||
          (control.failure && control.failure !== "overflow") ||
          typeof raw.sessionId !== "string" ||
          !sessionIdPattern.test(raw.sessionId) ||
          (pkt.session.mode === "resume"
            ? raw.state !== "resumed" || raw.sessionId !== pkt.session.sessionId
            : raw.state !== "created")
        )
          return false;
        control.sessionId = raw.sessionId;
        if (copilot)
          control.copilotUsage = copilotUsageSnapshot(raw.copilotUsage);
        return true;
      }
      case "error":
        if (
          control.failure ||
          !Object.hasOwn(reasons, raw.code) ||
          typeof raw.beforeWork !== "boolean" ||
          (raw.beforeWork &&
            (control.sessionId ||
              control.firstOutputMs !== undefined ||
              contextSeen)) ||
          (control.sessionId && raw.code !== "overflow")
        )
          return false;
        control.failure = reasons[raw.code];
        control.beforeWork = raw.beforeWork;
        return true;
      case "context":
        if (control.beforeWork) return false;
        if (!contextSeen && validContextTelemetry(raw.contextTelemetry))
          control.contextTelemetry = raw.contextTelemetry;
        else {
          const compacted =
            control.contextTelemetry?.compactedByHarness ||
            raw.contextTelemetry?.compactedByHarness === true;
          control.contextTelemetry = compacted
            ? { compactedByHarness: true }
            : undefined;
        }
        contextSeen = true;
        return true;
      case "first-output":
        if (control.beforeWork || control.firstOutputMs !== undefined)
          return false;
        control.firstOutputMs = Math.max(0, performance.now() - startedAt);
        return true;
      default:
        return false;
    }
  }
  return {
    push(chunk) {
      if (invalid) return;
      pending += chunk;
      let newline;
      while ((newline = pending.indexOf("\n")) !== -1) {
        const line = pending.slice(0, newline);
        pending = pending.slice(newline + 1);
        if (++count > 16 || Buffer.byteLength(line) > 4096) {
          invalid = true;
          break;
        }
        try {
          if (!accept(JSON.parse(line))) {
            invalid = true;
            break;
          }
        } catch (error) {
          if (!(error instanceof SyntaxError)) throw error;
          invalid = true;
          break;
        }
      }
      if (Buffer.byteLength(pending) > 4096) invalid = true;
      if (invalid) pending = "";
    },
    invalidate() {
      invalid = true;
    },
    close() {
      if (invalid || pending !== "") {
        // Later malformed frames cannot undo an already attributed safety signal.
        return {
          invalid: true,
          ...(control.failure === "overflow" && { failure: "overflow" }),
          ...(control.contextTelemetry?.compactedByHarness && {
            contextTelemetry: { compactedByHarness: true },
          }),
        };
      }
      return control;
    },
  };
}
