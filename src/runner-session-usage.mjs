import {
  aggregateUsage,
  metricMap,
  normalizeUsage,
  summarizePart,
  metrics,
  premiumRequests,
  validValue,
} from "./usage.mjs";

export function attemptUsage(parts) {
  if (parts.length === 1) return parts[0];
  const billingUnit =
    parts.find(({ billingUnit }) => billingUnit)?.billingUnit ?? null;
  const summary = aggregateUsage(
    parts.map((part, index) =>
      summarizePart(
        part.source === "no-model-call" ? { ...part, billingUnit } : part,
        String(index),
      ),
    ),
  );
  return {
    usage: summary.values,
    state: metricMap((key) => summary.coverage[key].state),
    billingUnit: summary.values.billing_units === null ? null : billingUnit,
    source: "session-attempts",
  };
}

export function differenceUsage(before, after) {
  if (!before?.domain || before.domain !== after?.domain)
    return normalizeUsage(null, { source: "unverified-cumulative" });
  const values = metricMap((key) =>
    validValue(key, before.usage?.[key]) &&
    validValue(key, after.usage?.[key]) &&
    after.usage[key] >= before.usage[key]
      ? after.usage[key] - before.usage[key]
      : null,
  );
  return normalizeUsage(values, {
    source: "copilot.current-turn",
    billingUnit: premiumRequests,
  });
}

export function copilotUsageSnapshot(value) {
  if (
    typeof value?.domain !== "string" ||
    !/^[\w.\-:/@]{1,96} [\w.\-:/@]{1,96} \d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(
      value.domain,
    ) ||
    !value.usage
  )
    return undefined;
  return {
    domain: value.domain,
    usage: Object.fromEntries(
      metrics.map((metric) => [
        metric,
        validValue(metric, value.usage[metric]) ? value.usage[metric] : null,
      ]),
    ),
  };
}

export function comparableTokens(part, inputIncludesCache, cacheWrite) {
  const complete = (name) =>
    part.state[name] === "complete" ? part.usage[name] : null;
  const raw = complete("input_tokens");
  const read = complete("cache_read_tokens");
  const output = complete("output_tokens");
  const totalInput =
    raw === null || read === null
      ? null
      : inputIncludesCache === true
        ? raw
        : inputIncludesCache === false &&
            Number.isSafeInteger(cacheWrite) &&
            cacheWrite >= 0
          ? raw + read + cacheWrite
          : null;
  const input =
    Number.isSafeInteger(totalInput) && totalInput >= read ? totalInput : null;
  const total = input === null || output === null ? null : input + output;
  return {
    input,
    cacheRead: input === null ? null : read,
    uncachedInput: input === null ? null : input - read,
    totalTokens: Number.isSafeInteger(total) ? total : null,
    cacheReadRatio: input > 0 ? read / input : null,
  };
}
