const TAG_SEGMENT_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

function normalizeTag(value, allowClear) {
  const tag = typeof value === "string" ? value.trim() : "";
  const [key, attribute, extra] = tag.split(":", 3);
  if (
    !TAG_SEGMENT_RE.test(key) ||
    extra !== undefined ||
    (attribute !== undefined &&
      attribute !== "" &&
      !TAG_SEGMENT_RE.test(attribute))
  ) {
    throw new Error(
      `Invalid task tag. Use a tag or key:value with each segment matching ${TAG_SEGMENT_RE}.`,
    );
  }
  if (attribute === "" && !allowClear) {
    throw new Error(
      `Invalid task tag. Use ${key.toLowerCase()}:<value>; key: only clears an attribute in tag-task.`,
    );
  }
  return tag.toLowerCase();
}

export function normalizeTaskTag(value) {
  return normalizeTag(value, false);
}

export function normalizeTaskTagEdit(value) {
  return normalizeTag(value, true);
}

// Keep the separator in an attribute identity so "domain" and "domain:" are distinct.
function tagIdentity(tag) {
  const separator = tag.indexOf(":");
  return separator < 0 ? tag : tag.slice(0, separator + 1);
}

function uniqueTagAssignments(tags, option) {
  const assignments = new Map();
  for (const tag of tags) {
    const identity = tagIdentity(tag);
    if (assignments.has(identity) && assignments.get(identity) !== tag) {
      throw new Error(
        `${option}: conflicting task tags for attribute "${identity.slice(0, -1)}". Specify only one value${option === "--add" ? " or a clear" : ""}.`,
      );
    }
    assignments.set(identity, tag);
  }
  return assignments;
}

function normalizeTagList(values, option, normalize) {
  if (!Array.isArray(values)) throw new Error(`${option} must be an array.`);
  return Array.from(values, (value) => {
    try {
      return normalize(value);
    } catch (error) {
      throw new Error(`${option}: ${error.message}`, { cause: error });
    }
  });
}

export function normalizeTaskTags(values, option = "Task tags") {
  const tags = normalizeTagList(values, option, normalizeTaskTag);
  return [...uniqueTagAssignments(tags, option).values()].sort();
}

export function parseTagEdits(add, remove) {
  const additions = uniqueTagAssignments(
    normalizeTagList(add, "--add", normalizeTaskTagEdit),
    "--add",
  );
  const removals = new Set(
    normalizeTagList(remove, "--remove", normalizeTaskTagEdit),
  );
  if (!additions.size && !removals.size) {
    throw new Error("tag-task requires --add or --remove.");
  }
  for (const tag of removals) {
    const identity = tagIdentity(tag);
    if (additions.has(identity)) {
      throw new Error(
        identity.endsWith(":")
          ? `Attribute "${identity.slice(0, -1)}" occurs in both --add and --remove. To replace it, use only --add ${identity}<value>.`
          : `Cannot add and remove the same task tag "${tag}" (--add and --remove).`,
      );
    }
  }
  return { additions, removals };
}

export function applyTagEdits(tags, { additions, removals }) {
  const next = new Set(
    tags.filter((tag) => {
      const identity = tagIdentity(tag);
      return (
        !additions.has(identity) &&
        !removals.has(tag) &&
        !removals.has(identity)
      );
    }),
  );
  for (const tag of additions.values()) {
    if (!tag.endsWith(":")) next.add(tag);
  }
  const previous = new Set(tags);
  return {
    add: [...next].filter((tag) => !previous.has(tag)).sort(),
    remove: tags.filter((tag) => !next.has(tag)),
  };
}
