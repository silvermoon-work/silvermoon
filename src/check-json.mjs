import { createHash } from "node:crypto";
import { makeError } from "./errors.mjs";

export const checkError = (code) => makeError(code, code);
export const record = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
export const safeKey = (key) =>
  !["__proto__", "constructor", "prototype"].includes(key);

export function shape(value, required, optional = []) {
  return (
    record(value) &&
    required.every((key) => Object.hasOwn(value, key)) &&
    Object.keys(value).every(
      (key) => required.includes(key) || optional.includes(key),
    )
  );
}

export function parseCheckJson(bytes, limit, depthLimit = 16) {
  if (Buffer.byteLength(bytes) > limit) throw checkError("CHECK_JSON_LIMIT");
  let text;
  let value;
  try {
    text =
      typeof bytes === "string"
        ? bytes
        : new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
            bytes,
          );
    value = JSON.parse(text);
  } catch (error) {
    if (!(error instanceof SyntaxError || error instanceof TypeError))
      throw error;
    throw checkError("CHECK_JSON_INVALID");
  }
  const token = /"(?:[^"\\]|\\.)*"|[{}[\]:,]|[^\s{}[\]:,"]+/gu;
  const stack = [];
  for (const match of text.matchAll(token)) {
    const part = match[0];
    const frame = stack.at(-1);
    if (part === "{") stack.push({ keys: new Set(), expectingKey: true });
    else if (part === "[") stack.push(null);
    else if (part === "}" || part === "]") stack.pop();
    else if (frame && part === ",") frame.expectingKey = true;
    else if (frame?.expectingKey) {
      const key = JSON.parse(part);
      if (!safeKey(key) || !key.isWellFormed() || frame.keys.has(key))
        throw checkError("CHECK_JSON_KEY");
      frame.keys.add(key);
      frame.expectingKey = false;
    } else if (part.startsWith('"')) {
      if (!JSON.parse(part).isWellFormed())
        throw checkError("CHECK_JSON_INVALID");
    } else if (/^-?\d/u.test(part)) {
      const number = Number(part);
      if (
        !Number.isFinite(number) ||
        (Number.isInteger(number) && !Number.isSafeInteger(number))
      )
        throw checkError("CHECK_JSON_NUMBER");
    }
    if (stack.length > depthLimit) throw checkError("CHECK_JSON_DEPTH");
  }
  return value;
}

export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (record(value))
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(",")}}`;
  return JSON.stringify(value);
}

export const checkDigest = (value) =>
  createHash("sha256").update(canonicalJson(value)).digest("hex");

export function ownPointer(root, pointer) {
  if (pointer === "") return root;
  if (typeof pointer !== "string" || !/^\/(?:[^~]|~[01])*$/u.test(pointer))
    throw checkError("CHECK_POINTER");
  for (const raw of pointer.slice(1).split("/")) {
    const key = raw.replaceAll("~1", "/").replaceAll("~0", "~");
    if (
      !safeKey(key) ||
      !(record(root) || (Array.isArray(root) && /^(0|[1-9]\d*)$/u.test(key))) ||
      !Object.hasOwn(root, key)
    )
      throw checkError("CHECK_POINTER");
    root = root[key];
  }
  return root;
}

const bounds = {
  string: ["minLength", "maxLength"],
  integer: ["minimum", "maximum"],
  number: ["minimum", "maximum"],
  array: ["minItems", "maxItems"],
};
const types = [...Object.keys(bounds), "object", "boolean", "null"];

export function compileCheckSchema(schema, { object = true } = {}) {
  let nodes = 0;
  function visit(node, trail) {
    const invalid = () => {
      throw checkError("CHECK_SCHEMA_INVALID");
    };
    if (++nodes > 4096 || !record(node) || trail.has(node) || trail.size > 16)
      invalid();
    const next = new Set(trail).add(node);
    if (Object.hasOwn(node, "$ref")) {
      if (
        !shape(node, ["$ref"]) ||
        typeof node.$ref !== "string" ||
        !node.$ref.startsWith("#/$defs/")
      )
        invalid();
      return visit(ownPointer(schema, node.$ref.slice(1)), next);
    }
    const { type } = node;
    const limits = bounds[type] ?? [];
    if (
      !types.includes(type) ||
      !shape(
        node,
        ["type"],
        [
          ...(node === schema ? ["$defs", "$schema"] : []),
          "enum",
          "const",
          ...limits,
          ...(type === "object"
            ? [
                "properties",
                "required",
                "additionalProperties",
                "dependentRequired",
              ]
            : []),
          ...(type === "array" ? ["items"] : []),
        ],
      )
    )
      invalid();
    if (
      node.$schema !== undefined &&
      node.$schema !== "https://json-schema.org/draft/2020-12/schema"
    )
      invalid();
    if (
      node.enum !== undefined &&
      (!Array.isArray(node.enum) ||
        node.enum.length === 0 ||
        new Set(node.enum.map(canonicalJson)).size !== node.enum.length)
    )
      invalid();
    for (const key of limits) {
      const value = node[key];
      if (value === undefined) continue;
      if (
        typeof value !== "number" ||
        !Number.isFinite(value) ||
        ((type === "string" || type === "array" || type === "integer") &&
          !Number.isSafeInteger(value)) ||
        ((type === "string" || type === "array") && value < 0)
      )
        invalid();
    }
    if (limits.length && node[limits[0]] > node[limits[1]]) invalid();
    let properties;
    let required;
    let dependencies = [];
    let items;
    if (type === "object") {
      required = node.required ?? [];
      if (
        node.additionalProperties !== false ||
        !record(node.properties) ||
        !Array.isArray(required) ||
        new Set(required).size !== required.length ||
        required.some(
          (key) =>
            typeof key !== "string" || !Object.hasOwn(node.properties, key),
        )
      )
        invalid();
      properties = new Map(
        Object.entries(node.properties).map(([key, value]) => {
          if (!safeKey(key)) invalid();
          return [key, visit(value, next)];
        }),
      );
      if (node.dependentRequired !== undefined) {
        if (!record(node.dependentRequired)) invalid();
        dependencies = Object.entries(node.dependentRequired);
        for (const [key, needs] of dependencies) {
          if (
            !properties.has(key) ||
            !Array.isArray(needs) ||
            new Set(needs).size !== needs.length ||
            needs.some((name) => !properties.has(name))
          )
            invalid();
        }
      }
    } else if (type === "array") items = visit(node.items, next);
    const enumValues = node.enum ? new Set(node.enum.map(canonicalJson)) : null;
    const constant = Object.hasOwn(node, "const")
      ? canonicalJson(node.const)
      : undefined;
    return {
      type,
      properties,
      required,
      test(value) {
        if (
          type === "object" &&
          (!record(value) ||
            required.some((key) => !Object.hasOwn(value, key)) ||
            dependencies.some(
              ([key, needs]) =>
                Object.hasOwn(value, key) &&
                needs.some((name) => !Object.hasOwn(value, name)),
            ) ||
            Object.entries(value).some(
              ([key, child]) => !properties.get(key)?.test(child),
            ))
        )
          return false;
        if (
          type === "array" &&
          (!Array.isArray(value) || !value.every((item) => items.test(item)))
        )
          return false;
        if (type === "null" && value !== null) return false;
        if ((type === "string" || type === "boolean") && typeof value !== type)
          return false;
        if (type === "number" && !Number.isFinite(value)) return false;
        if (type === "integer" && !Number.isSafeInteger(value)) return false;
        if (limits.length) {
          const size =
            type === "string"
              ? [...value].length
              : type === "array"
                ? value.length
                : value;
          if (size < node[limits[0]] || size > node[limits[1]]) return false;
        }
        return (
          (!enumValues || enumValues.has(canonicalJson(value))) &&
          (constant === undefined || constant === canonicalJson(value))
        );
      },
    };
  }
  if (schema?.$defs !== undefined) {
    if (!record(schema.$defs)) throw checkError("CHECK_SCHEMA_INVALID");
    for (const definition of Object.values(schema.$defs))
      visit(definition, new Set());
  }
  const compiled = visit(schema, new Set());
  if (object && compiled.type !== "object")
    throw checkError("CHECK_SCHEMA_INVALID");
  return compiled;
}
