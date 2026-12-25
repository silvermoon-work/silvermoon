import {
  aggregateUsage,
  isRecord,
  metricMap,
  metrics,
  normalizeUsage,
  premiumRequests,
  summarizePart,
} from "./usage.mjs";

const limit = 1024 * 1024;
const prefix = "SILVERMOON_USAGE ";
const copilotAliases = {
  input_tokens: ["inputTokens"],
  output_tokens: ["outputTokens"],
  cache_read_tokens: ["cacheReadTokens"],
  billing_units: ["premiumRequests", "totalPremiumRequests"],
};

function parseRecord(text) {
  if (!text.startsWith("{") || Buffer.byteLength(text) > limit) return null;
  try {
    const value = JSON.parse(text);
    return isRecord(value) ? value : null;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return null;
  }
}

function* frames(text) {
  const document = text.length <= limit && parseRecord(text.trim());
  if (document) {
    yield { raw: document, line: text, protocol: false, document: true };
    return;
  }
  for (let start = 0; start < text.length;) {
    const newline = text.indexOf("\n", start);
    const end = newline < 0 ? text.length : newline;
    const line = text.slice(start, end);
    start = end + 1;
    const trimmed = line.trim();
    const protocol = trimmed.startsWith(prefix);
    const body = protocol ? trimmed.slice(prefix.length).trim() : trimmed;
    const oversized =
      body.startsWith("{") &&
      (body.length > limit || Buffer.byteLength(body) > limit);
    yield {
      raw: oversized ? null : parseRecord(body),
      line,
      protocol,
      oversized,
    };
  }
}

const nested = (record) =>
  [record, record.data].some(
    (value) =>
      value?.agentId != null ||
      value?.agent_id != null ||
      value?.parentAgentId != null ||
      value?.parentId != null ||
      value?.parent_id != null ||
      value?.parentToolCallId != null ||
      value?.toolCallId != null ||
      value?.tool_call_id != null ||
      value?.role === "tool" ||
      value?.role === "subagent",
  );
const strings = (...values) => values.filter((x) => typeof x === "string");

function consensus(parts, source) {
  const result = normalizeUsage(null, { source });
  const first = parts[0];
  if (!first) return result;
  for (const metric of metrics) {
    if (
      parts.every(
        (part) =>
          part.usage[metric] === first.usage[metric] &&
          (metric !== "billing_units" ||
            part.billingUnit === first.billingUnit),
      )
    ) {
      result.usage[metric] = first.usage[metric];
      result.state[metric] = first.state[metric];
    }
  }
  if (result.usage.billing_units !== null)
    result.billingUnit = first.billingUnit;
  return result;
}

export function collectUsage(
  adapter,
  stdout,
  stderr,
  dispatchId,
  interrupted,
  builtin = ["copilot", "claude", "codex"].includes(adapter),
) {
  const finals = [];
  const updates = [];
  const turns = new Map();
  let stale = false;
  let blocked = false;
  let lastAgentMessage = "";
  let terminalReply = false;
  const diagnose = (...texts) => {
    for (const text of strings(...texts)) {
      stale ||= text.includes("STALE_DISPATCH");
      blocked ||=
        text.includes("CHILDREN_INCOMPLETE") || text.includes("CONFLICT");
    }
  };
  let oversized = false;
  let dispatchMismatch = false;
  let sessionId;

  for (const text of [stdout, stderr]) {
    // Implicit Codex boundaries are stream-local; the same ordinal on two
    // pipes is not proof of two separate turns.
    let turn = 0;
    for (const { raw, line, protocol, document, oversized: large } of frames(
      text,
    )) {
      oversized ||= large;
      if (large || (protocol && !builtin && !raw)) continue;
      if (!raw) {
        diagnose(line);
        continue;
      }
      if (!builtin) {
        const usageFrame =
          (document || protocol) &&
          isRecord(raw.usage) &&
          Object.keys(raw).every((key) =>
            ["usage", "billingUnit", "dispatchId"].includes(key),
          );
        if (
          usageFrame &&
          (!Object.hasOwn(raw, "dispatchId") || raw.dispatchId === dispatchId)
        ) {
          const unit = raw.billingUnit;
          finals.push(
            normalizeUsage(raw.usage, {
              billingUnit:
                typeof unit === "string" && /^[a-z0-9._-]{1,80}$/i.test(unit)
                  ? `custom:${adapter}:${unit}`
                  : null,
              source: "custom",
            }),
          );
        } else if (usageFrame) {
          dispatchMismatch = true;
        } else if (!protocol) {
          diagnose(line);
        }
        continue;
      }

      const type = raw.type ?? raw.kind;
      if (typeof type !== "string") {
        diagnose(line);
        continue;
      }
      if (nested(raw)) continue;
      if (adapter === "copilot") {
        const eventSession = raw.sessionId ?? raw.data?.sessionId;
        if (type === "session.start" && typeof eventSession === "string")
          sessionId ??= eventSession;
        if (sessionId && eventSession && sessionId !== eventSession) continue;
      }
      if (type === "error" || type === "turn.failed") {
        diagnose(raw.message, raw.error?.message, raw.data?.message, raw.error);
      }
      if (adapter === "codex") {
        if (type === "turn.started") turn += 1;
        if (type === "turn.completed" && isRecord(raw.usage)) {
          const id = raw.turn_id ?? raw.turnId ?? raw.id;
          const key = typeof id === "string" ? `id:${id}` : `turn:${turn}`;
          const part = normalizeUsage(raw.usage, {
            aliases: { cache_read_tokens: ["cached_input_tokens"] },
            source: "codex.turn",
          });
          if (!turns.has(key)) turns.set(key, []);
          turns.get(key).push(part);
        }
        if (type === "item.completed" && raw.item?.type === "agent_message") {
          // Codex has no separate final-reply frame: only the last agent message
          // is eligible for classification, never command or tool items.
          if (typeof raw.item.text === "string")
            lastAgentMessage = raw.item.text;
        }
      } else if (
        type === "result" ||
        (adapter === "copilot" && type === "final")
      ) {
        const reply = strings(
          raw.result,
          raw.text,
          raw.message,
          raw.data?.content,
          raw.data?.result,
        );
        terminalReply ||= reply.some((text) => text.trim() !== "");
        diagnose(...reply);
        const usage = raw.usage ?? raw.data?.usage;
        if (isRecord(usage))
          finals.push(
            normalizeUsage(
              usage,
              adapter === "copilot"
                ? {
                    aliases: copilotAliases,
                    billingUnit: premiumRequests,
                    source: "copilot.result",
                  }
                : {
                    aliases: { cache_read_tokens: ["cache_read_input_tokens"] },
                    source: "claude.result",
                  },
            ),
          );
      } else if (adapter === "copilot" && type === "usage") {
        updates.push(
          normalizeUsage(raw.usage ?? raw.data?.usage ?? raw, {
            aliases: copilotAliases,
            billingUnit: premiumRequests,
            source: "copilot.usage",
          }),
        );
      } else if (
        adapter === "copilot" &&
        (type === "assistant.message" || type === "assistant_message")
      ) {
        lastAgentMessage =
          strings(raw.data?.content, raw.text, raw.content)[0] ??
          lastAgentMessage;
      }
    }
  }

  let part;
  if (builtin && adapter === "codex" && turns.size) {
    const summary = aggregateUsage(
      [...turns.values()].map((values, i) =>
        summarizePart(consensus(values, "codex.turn"), String(i)),
      ),
    );
    part = {
      usage: summary.values,
      state: metricMap((metric) =>
        summary.values[metric] === null
          ? "unknown"
          : interrupted || oversized
            ? "partial"
            : summary.coverage[metric].state,
      ),
      source: summary.diagnostics.length ? "codex.overflow" : "codex.turn",
      billingUnit: null,
    };
  } else {
    const candidates = finals.length
      ? finals
      : builtin && adapter === "copilot"
        ? updates
        : [];
    part = consensus(
      candidates,
      candidates[0]?.source ??
        (oversized
          ? "frame-limit"
          : dispatchMismatch
            ? "dispatch-mismatch"
            : "no-report"),
    );
    if (oversized || (interrupted && !finals.length)) {
      for (const metric of metrics)
        if (part.usage[metric] !== null) part.state[metric] = "partial";
    }
  }
  if (
    builtin &&
    (adapter === "codex" || (adapter === "copilot" && !terminalReply))
  )
    diagnose(lastAgentMessage);
  return { ...part, diagnostic: { stale, blocked } };
}
