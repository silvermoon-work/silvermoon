import { fail, type Result } from "../model/types.js";
import type { Json } from "../model/types.js";

export const scalarText = (text: string) => !/[\uD800-\uDFFF]/u.test(text);
export const jsonNumber = (n: number) =>
  Number.isFinite(n) &&
  !Object.is(n, -0) &&
  (!Number.isInteger(n) || Number.isSafeInteger(n));

function readNumber(token: string): number {
  const n = Number(token);
  const [mantissa = "", exponent = "0"] = token.split(/[eE]/);
  const [integer = "", fraction = ""] = mantissa.split(".");
  const digits = (integer + fraction).replace(/^-/, "").replace(/0+$/, "");
  if (digits && Number.isInteger(n)) {
    const decimal = integer.replace(/^-/, "").length + Number(exponent);
    if (decimal < digits.length) return NaN;
  }
  return n;
}

type Frame =
  | { kind: "array"; value: Json[] }
  | { kind: "object"; value: Record<string, Json>; keys: Set<string> };

export function readJson(text: string): Result<Json> {
  if (typeof text !== "string") return fail("INVALID_JSON");
  const token =
    // eslint-disable-next-line no-control-regex -- JSON forbids literal C0 characters in strings.
    /[ \t\r\n]*(?:(?<string>"(?:[^"\\\x00-\x1f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*")|(?<number>-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)|(?<other>true|false|null|[{}[\]:,]))/y;
  const frames: Frame[] = [];
  let offset = 0;
  let phase: "value" | "first" | "key" | "colon" | "after" = "value";
  let root: Json = null;
  let key = "";
  const add = (value: Json) => {
    const frame = frames.at(-1);
    if (!frame) root = value;
    else if (frame.kind === "array") frame.value.push(value);
    else frame.value[key] = value;
  };
  for (;;) {
    if (phase === "after" && frames.length === 0)
      return /^[ \t\r\n]*$/.test(text.slice(offset))
        ? { ok: true, value: root }
        : fail("INVALID_JSON");
    const groups = token.exec(text)?.groups;
    if (groups === undefined) return fail("INVALID_JSON");
    offset = token.lastIndex;
    const { other, number, string } = groups;
    const frame = frames.at(-1);
    if (frame && (phase === "after" || phase === "first")) {
      if (other === (frame.kind === "array" ? "]" : "}")) {
        frames.pop();
        phase = "after";
        continue;
      }
      if (phase === "after") {
        if (other !== ",") return fail("INVALID_JSON");
        phase = frame.kind === "array" ? "value" : "key";
        continue;
      }
      phase = frame.kind === "array" ? "value" : "key";
    }
    if (phase === "colon") {
      if (other !== ":") return fail("INVALID_JSON");
      phase = "value";
      continue;
    }
    if (phase === "key") {
      if (string === undefined || frame?.kind !== "object")
        return fail("INVALID_JSON");
      key = JSON.parse(string) as string;
      if (!scalarText(key)) return fail("INVALID_JSON");
      if (frame.keys.has(key)) return fail("DUPLICATE_KEY");
      frame.keys.add(key);
      phase = "colon";
      continue;
    }
    if (other === "[") {
      const value: Json[] = [];
      add(value);
      frames.push({ kind: "array", value });
      phase = "first";
    } else if (other === "{") {
      const value = Object.create(null) as Record<string, Json>;
      add(value);
      frames.push({ kind: "object", value, keys: new Set() });
      phase = "first";
    } else {
      if (string !== undefined) {
        const value = JSON.parse(string) as string;
        if (!scalarText(value)) return fail("INVALID_JSON");
        add(value);
      } else if (number !== undefined) add(readNumber(number));
      else if (other === "true" || other === "false") add(other === "true");
      else if (other === "null") add(null);
      else return fail("INVALID_JSON");
      phase = "after";
    }
  }
}

export function writeJson(value: Json): string {
  const output: string[] = [];
  const pending: (string | { value: Json })[] = [{ value }];
  for (let item = pending.pop(); item !== undefined; item = pending.pop()) {
    if (typeof item === "string") output.push(item);
    else if (item.value === null || typeof item.value !== "object")
      output.push(JSON.stringify(item.value));
    else if (Array.isArray(item.value)) {
      output.push("[");
      pending.push("]");
      for (let i = item.value.length - 1; i >= 0; i--) {
        pending.push({ value: item.value[i] as Json });
        if (i > 0) pending.push(",");
      }
    } else {
      output.push("{");
      pending.push("}");
      const entries = Object.entries(item.value).sort(([a], [b]) =>
        a < b ? -1 : a > b ? 1 : 0,
      );
      for (const [i, [key, val]] of entries.reverse().entries()) {
        pending.push({ value: val }, ":", JSON.stringify(key));
        if (i < entries.length - 1) pending.push(",");
      }
    }
  }
  return output.join("");
}
