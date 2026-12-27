import childProcess from "node:child_process";
import fs from "node:fs";
import { ServerResponse } from "node:http";
import { syncBuiltinESMExports } from "node:module";

function forbid(target, names) {
  for (const name of names) {
    if (typeof target[name] !== "function") continue;
    target[name] = () => {
      process.stderr.write(`audit violation: ${name}\n`);
      process.exit(70);
    };
  }
}

const mutations = [
  "appendFile",
  "chmod",
  "chown",
  "copyFile",
  "cp",
  "fchmod",
  "fchown",
  "fdatasync",
  "fsync",
  "ftruncate",
  "futimes",
  "lchmod",
  "lchown",
  "link",
  "lutimes",
  "mkdir",
  "mkdtemp",
  "mkdtempDisposable",
  "rename",
  "rm",
  "rmdir",
  "symlink",
  "truncate",
  "unlink",
  "utimes",
  "write",
  "writeFile",
  "writev",
  "createWriteStream",
];
forbid(
  fs,
  mutations.flatMap((name) => [name, `${name}Sync`]),
);
forbid(fs.promises, mutations);
forbid(childProcess, [
  "exec",
  "execSync",
  "execFile",
  "execFileSync",
  "fork",
  "spawn",
  "spawnSync",
]);

for (const [target, method] of [
  [fs, "open"],
  [fs, "openSync"],
  [fs.promises, "open"],
]) {
  const open = target[method];
  target[method] = function (path, flags, ...args) {
    const { O_WRONLY, O_RDWR, O_CREAT, O_TRUNC, O_APPEND } = fs.constants;
    if (
      typeof flags === "number"
        ? flags & (O_WRONLY | O_RDWR | O_CREAT | O_TRUNC | O_APPEND)
        : typeof flags === "string" && !["r", "rs", "sr"].includes(flags)
    ) {
      process.stderr.write("audit violation: write-mode open\n");
      process.exit(70);
    }
    return open.call(this, path, flags, ...args);
  };
}
syncBuiltinESMExports();

const write = ServerResponse.prototype.write;
ServerResponse.prototype.write = function (chunk, ...args) {
  const match =
    typeof chunk === "string" &&
    /^event: (ledger|runner|gates|execution)\ndata: (.+)\n\n$/.exec(chunk);
  if (!match) return write.call(this, chunk, ...args);
  const discovered = Number(process.hrtime.bigint()) / 1e6;
  const { seq, latestSeq } = JSON.parse(match[2]);
  const result = write.call(this, chunk, ...args);
  const published = Number(process.hrtime.bigint()) / 1e6;
  process.stderr.write(
    `${JSON.stringify({ type: match[1], seq: seq ?? latestSeq, discovered, published })}\n`,
  );
  return result;
};
const end = ServerResponse.prototype.end;
ServerResponse.prototype.end = function (chunk, ...args) {
  const result = end.call(this, chunk, ...args);
  if (
    this.req?.url === "/api/projects/audit/status" &&
    typeof chunk === "string" &&
    chunk.includes('"executions":')
  ) {
    const published = Number(process.hrtime.bigint()) / 1e6;
    process.stderr.write(
      `${JSON.stringify({ type: "execution-status", published })}\n`,
    );
  }
  return result;
};
process.stderr.write("readonly audit enabled\n");
