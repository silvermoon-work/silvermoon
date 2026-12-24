import assert from "node:assert/strict";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export function preferenceProbe(dir, targets) {
  const module = join(dir, "fs-probe.mjs");
  const log = join(dir, "fs-probe.log");
  writeFileSync(
    module,
    `
import fs from "node:fs";
import fsp from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
const targets = ${JSON.stringify(targets)};
const log = ${JSON.stringify(log)};
const append = fs.appendFileSync;
const key = (path) => process.platform === "win32" ? path.toLowerCase() : path;
const keys = targets.map(key);
function track(value) {
  if (value instanceof URL) value = fileURLToPath(value);
  if (Buffer.isBuffer(value)) value = value.toString();
  if (typeof value !== "string") return;
  const index = keys.indexOf(key(resolve(value)));
  if (index >= 0) append(log, String(index) + "\\n");
}
for (const name of ["access", "exists", "lstat", "open", "readFile", "realpath",
  "stat", "unlink", "rename", "writeFile", "appendFile", "copyFile", "rm",
  "createReadStream", "createWriteStream"]) {
  for (const [api, method] of [[fs, name], [fs, name + "Sync"], [fsp, name]]) {
    const original = api[method];
    if (typeof original !== "function") continue;
    const observe = (fn) => function (...args) {
      track(args[0]);
      if (name === "rename" || name === "copyFile") track(args[1]);
      return Reflect.apply(fn, this, args);
    };
    api[method] = observe(original);
    if (original.native) api[method].native = observe(original.native);
  }
}
syncBuiltinESMExports();
`,
  );
  const counts = () => {
    const hits = existsSync(log) ? readFileSync(log, "utf8").split("\n") : [];
    return targets.map(
      (_, index) => hits.filter((hit) => hit === String(index)).length,
    );
  };
  return {
    env: {
      NODE_OPTIONS: [
        process.env.NODE_OPTIONS,
        `--import=${pathToFileURL(module).href}`,
      ]
        .filter(Boolean)
        .join(" "),
    },
    assertUserOnly(channel) {
      const [user, ...legacy] = counts();
      assert.ok(user > 0, `${channel}: user probe positive control`);
      assert.ok(
        legacy.every((hits) => hits === 0),
        `${channel}: legacy zero probes`,
      );
    },
    assertNone(channel) {
      assert.ok(
        counts().every((hits) => hits === 0),
        `${channel}: preference zero probes`,
      );
    },
    reset() {
      rmSync(log, { force: true });
    },
  };
}
