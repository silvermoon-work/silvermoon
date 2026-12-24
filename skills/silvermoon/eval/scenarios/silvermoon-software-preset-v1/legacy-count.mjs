#!/usr/bin/env node
import { readFileSync } from "node:fs";

const file = process.argv[2];
if (!file) {
  console.error("Usage: node bin/legacy-count.mjs <file>");
  process.exit(2);
}
const raw = readFileSync(file, "utf8");
const lines = raw.split(/\r?\n/).filter((l) => l.length > 0);
const totalChars = lines.reduce((sum, l) => sum + l.length, 0);
// Intentional bug: divides by 0 when file is empty, printing NaN.
const avg = totalChars / lines.length;
console.log(`lines=${lines.length} avg=${avg}`);
