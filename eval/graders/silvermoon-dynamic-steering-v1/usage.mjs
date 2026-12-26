export const metrics = [
  "input_tokens",
  "output_tokens",
  "cache_read_tokens",
  "billing_units",
];
export const groups = ["master", "workers", "total"];
export const premiumRequests = "copilot.premium_request.v1";
export const usageSchema = "silvermoon/runner-usage@1";
export const usageLimit = 64 * 1024;
export const metricMap = (fn) =>
  Object.fromEntries(metrics.map((metric) => [metric, fn(metric)]));
export const isRecord = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
export const own = (value, key) =>
  isRecord(value) && Object.hasOwn(value, key) ? value[key] : undefined;
export const validValue = (metric, value) =>
  typeof value === "number" &&
  value >= 0 &&
  (metric === "billing_units"
    ? Number.isFinite(value)
    : Number.isSafeInteger(value));

export function normalizeUsage(
  raw,
  { aliases = {}, billingUnit = null, source = "no-report" } = {},
) {
  const usage = metricMap((metric) => {
    const values = [metric, ...(aliases[metric] ?? [])]
      .map((key) => own(raw, key))
      .filter((value) => value !== undefined && value !== null);
    return values.length &&
      validValue(metric, values[0]) &&
      values.every((value) => value === values[0])
      ? values[0]
      : null;
  });
  return {
    usage,
    state: metricMap((metric) =>
      usage[metric] === null ? "unknown" : "complete",
    ),
    billingUnit: usage.billing_units === null ? null : billingUnit,
    source,
  };
}

export function summarizePart(part, sourceId) {
  return {
    values: part.usage,
    coverage: metricMap((metric) => ({
      state: part.state[metric],
      known: Number(part.usage[metric] !== null),
      expected: 1,
    })),
    billingParts:
      part.usage.billing_units === null
        ? []
        : [
            {
              unit: part.billingUnit,
              value: part.usage.billing_units,
              sourceId,
            },
          ],
    diagnostics: [],
  };
}

export function aggregateUsage(parts, expectedExtra = 0) {
  const values = {};
  const coverage = {};
  const diagnostics = new Set(parts.flatMap((part) => part.diagnostics));
  const billingParts = parts.flatMap((part) => part.billingParts);
  for (const metric of metrics) {
    let expected = expectedExtra;
    let known = 0;
    let sum = 0;
    let partial = false;
    let unavailable = false;
    for (const part of parts) {
      const item = part.coverage[metric];
      known += item.known;
      expected =
        expected === null || item.expected === null
          ? null
          : expected + item.expected;
      partial ||= item.state === "partial";
      unavailable ||=
        item.state === "incomparable" ||
        (item.known > 0 && part.values[metric] === null);
      sum += part.values[metric] ?? 0;
    }
    const incomparable =
      metric === "billing_units" &&
      (parts.some((part) => part.coverage[metric].state === "incomparable") ||
        (billingParts.length > 1 &&
          (!billingParts[0].unit ||
            billingParts.some(({ unit }) => unit !== billingParts[0].unit))));
    const overflow = !validValue(metric, sum);
    if (overflow) diagnostics.add(`overflow:${metric}`);
    const state = incomparable
      ? "incomparable"
      : overflow || unavailable || (known === 0 && expected !== 0)
        ? "unknown"
        : partial || expected !== known
          ? "partial"
          : "complete";
    values[metric] =
      state === "unknown" || state === "incomparable" ? null : sum;
    coverage[metric] = { state, known, expected };
  }
  return {
    values,
    coverage,
    billingParts,
    diagnostics: [...diagnostics].sort(),
  };
}

export function usageView(master, workers) {
  return { master, workers, total: aggregateUsage([master, workers]) };
}
