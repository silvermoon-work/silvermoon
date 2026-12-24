const TASK_TAG_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

export function normalizeTaskTag(value) {
  const tag = typeof value === "string" ? value.trim() : "";
  if (!TASK_TAG_RE.test(tag)) {
    throw new Error(`Invalid task tag. Tags must match ${TASK_TAG_RE}.`);
  }
  return tag.toLowerCase();
}

export function normalizeTaskTags(values) {
  if (!Array.isArray(values)) throw new Error("Task tags must be an array.");
  return [...new Set(Array.from(values, normalizeTaskTag))].sort();
}
