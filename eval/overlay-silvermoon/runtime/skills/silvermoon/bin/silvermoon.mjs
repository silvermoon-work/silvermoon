#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const INSTALL_CMD = "npm install -g silvermoon@rc";
const SKILL_MD_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "SKILL.md",
);

function readSkillVersionMetadata() {
  const fallback = {
    skillVersion: "1.0.0-rc.1",
    cliRange: ">=1.0.0-rc.0 <2.0.0",
  };
  if (!existsSync(SKILL_MD_PATH)) return fallback;
  const text = readFileSync(SKILL_MD_PATH, "utf8");
  const fmMatch = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!fmMatch) return fallback;
  const fm = fmMatch[1];
  const verMatch = /^\s+version:\s*["']?([^"'\r\n]+)["']?\s*$/m.exec(fm);
  const cliMatch = /^\s+cli-version:\s*["']?([^"'\r\n]+)["']?\s*$/m.exec(fm);
  return {
    skillVersion: verMatch ? verMatch[1].trim() : fallback.skillVersion,
    cliRange: cliMatch ? cliMatch[1].trim() : fallback.cliRange,
  };
}

function parseSemver(raw) {
  const m =
    /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(
      String(raw || "").trim(),
    );
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    pre: m[4] ? m[4].split(".") : [],
  };
}

function compareSemver(a, b) {
  for (const k of ["major", "minor", "patch"]) {
    if (a[k] !== b[k]) return a[k] - b[k];
  }
  if (a.pre.length === 0 && b.pre.length === 0) return 0;
  if (a.pre.length === 0) return 1;
  if (b.pre.length === 0) return -1;
  const len = Math.max(a.pre.length, b.pre.length);
  for (let i = 0; i < len; i += 1) {
    if (a.pre[i] === undefined) return -1;
    if (b.pre[i] === undefined) return 1;
    const na = /^\d+$/.test(a.pre[i]);
    const nb = /^\d+$/.test(b.pre[i]);
    if (na && nb) {
      const diff = Number(a.pre[i]) - Number(b.pre[i]);
      if (diff !== 0) return diff;
    } else if (na !== nb) {
      return na ? -1 : 1;
    } else if (a.pre[i] !== b.pre[i]) {
      return a.pre[i] < b.pre[i] ? -1 : 1;
    }
  }
  return 0;
}

function satisfiesRange(parsed, rangeExpr) {
  const tokens = String(rangeExpr || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return false;
  for (const token of tokens) {
    const m = /^(>=|<=|>|<|=)?(.+)$/.exec(token);
    if (!m) return false;
    const op = m[1] || "=";
    const bound = parseSemver(m[2]);
    if (!bound) return false;
    const cmp = compareSemver(parsed, bound);
    if (op === ">=" && cmp < 0) return false;
    if (op === ">" && cmp <= 0) return false;
    if (op === "<=" && cmp > 0) return false;
    if (op === "<" && cmp >= 0) return false;
    if (op === "=" && cmp !== 0) return false;
  }
  return true;
}

function toLaunchSpec(binPath) {
  if (/\.(?:m|c)?js$/i.test(binPath)) {
    return { command: process.execPath, prefixArgs: [binPath] };
  }
  if (process.platform === "win32" && /\.(?:cmd|bat)$/i.test(binPath)) {
    return {
      command: process.env.ComSpec || "cmd.exe",
      prefixArgs: ["/d", "/c", binPath],
    };
  }
  return { command: binPath, prefixArgs: [] };
}

function resolveCliTarget() {
  const override = process.env.SILVERMOON_CLI_BIN;
  if (override) {
    return existsSync(override) ? toLaunchSpec(override) : null;
  }
  const pathEnv = process.env.PATH || "";
  const candidates =
    process.platform === "win32"
      ? ["silvermoon.cmd", "silvermoon.exe", "silvermoon.bat", "silvermoon"]
      : ["silvermoon"];
  for (const dir of pathEnv.split(delimiter)) {
    if (!dir) continue;
    for (const name of candidates) {
      const full = join(dir, name);
      if (existsSync(full)) return toLaunchSpec(full);
    }
  }
  return null;
}

const { skillVersion, cliRange } = readSkillVersionMetadata();

function failMissing() {
  console.error(
    `Error: "silvermoon" CLI not found (silvermoon skill ${skillVersion} requires ${cliRange}). Install it first:\n  ${INSTALL_CMD}`,
  );
  process.exit(127);
}

const target = resolveCliTarget();
if (!target) failMissing();

const probe = spawnSync(
  target.command,
  [...target.prefixArgs, "--version"],
  { encoding: "utf8", shell: false },
);
if (probe.error?.code === "ENOENT") failMissing();

const rawVersion = (probe.stdout || "").trim().split(/\r?\n/, 1)[0] || "";
const parsed = probe.status === 0 ? parseSemver(rawVersion) : null;

if (!parsed || !satisfiesRange(parsed, cliRange)) {
  const found = rawVersion || `unknown (exit ${probe.status ?? "error"})`;
  console.error(
    `Error: Incompatible "silvermoon" CLI version "${found}". Silvermoon skill ${skillVersion} requires ${cliRange}.\nUpgrade with:\n  ${INSTALL_CMD}`,
  );
  process.exit(2);
}

const run = spawnSync(
  target.command,
  [...target.prefixArgs, ...process.argv.slice(2)],
  { stdio: "inherit", shell: false },
);
if (run.error?.code === "ENOENT") failMissing();
process.exit(run.status ?? 1);
