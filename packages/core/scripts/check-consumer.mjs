import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import manifest from "../package.json" with { type: "json" };

const root = fileURLToPath(new URL("../", import.meta.url));
const forbidden = new Set([
  "process",
  "Buffer",
  "Date",
  "performance",
  "crypto",
  "fetch",
  "globalThis",
  "global",
  "require",
  "WebSocket",
  "XMLHttpRequest",
  "structuredClone",
  "navigator",
  "localStorage",
  "sessionStorage",
  "setTimeout",
  "setInterval",
  "eval",
  "Function",
]);
function scan(directory) {
  const files = readdirSync(directory, { recursive: true }).filter((f) =>
    [".ts", ".js"].includes(extname(f)),
  );
  assert(files.length > 0);
  for (const file of files) {
    const tree = ts.createSourceFile(
      file,
      readFileSync(join(directory, file), "utf8"),
      ts.ScriptTarget.Latest,
      true,
    );
    function check(node) {
      if (
        (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
        node.moduleSpecifier
      ) {
        assert(
          ts.isStringLiteral(node.moduleSpecifier) &&
            /^(?:\.\.?\/)+.+\.js$/.test(node.moduleSpecifier.text),
          file,
        );
      }
      if (ts.isIdentifier(node))
        assert(!forbidden.has(node.text), `${file}: ${node.text}`);
      if (ts.isCallExpression(node))
        assert(
          node.expression.kind !== ts.SyntaxKind.ImportKeyword,
          `${file}: dynamic import`,
        );
      if (
        ts.isPropertyAccessExpression(node) &&
        node.expression.getText(tree) === "Math"
      )
        assert.notEqual(node.name.text, "random", file);
      if (ts.isVariableStatement(node) && node.parent === tree)
        assert(
          node.declarationList.flags & ts.NodeFlags.Const,
          `${file}: mutable module binding`,
        );
      ts.forEachChild(node, check);
    }
    check(tree);
  }
  console.log(`Host isolation: ${files.length} files scanned in ${directory}.`);
}

const temp = mkdtempSync(join(tmpdir(), "silvermoon-core-consumer-"));
try {
  assert.equal(manifest.private, true);
  assert(
    !("bin" in manifest) &&
      !("dependencies" in manifest) &&
      !("peerDependencies" in manifest),
  );
  assert.deepEqual(Object.keys(manifest.exports).sort(), [
    ".",
    "./package.json",
  ]);
  scan(join(root, "src"));
  scan(join(root, "dist"));

  const pnpm = process.env.npm_execpath;
  assert(pnpm, "Use pnpm to run check-consumer.");
  const run = (cwd, ...args) => {
    console.log(`> node ${args.join(" ")}`);
    const child = spawnSync(process.execPath, args, { cwd, stdio: "inherit" });
    if (child.error) throw child.error;
    assert.equal(child.status, 0);
  };
  run(root, pnpm, "pack", "--pack-destination", temp);
  const [tarball, ...other] = readdirSync(temp).filter((f) =>
    f.endsWith(".tgz"),
  );
  assert(tarball && other.length === 0);
  writeFileSync(
    join(temp, "package.json"),
    JSON.stringify({
      name: "core-isolated-consumer",
      private: true,
      type: "module",
      dependencies: { [manifest.name]: `file:./${tarball}` },
    }),
  );
  cpSync(join(root, "test/fixtures/consumer.mts"), join(temp, "consumer.mts"));
  run(temp, pnpm, "install", "--offline", "--ignore-scripts", "--no-lockfile");
  run(
    temp,
    fileURLToPath(
      new URL("bin/tsc", import.meta.resolve("typescript/package.json")),
    ),
    "--noEmit",
    "--strict",
    "--target",
    "ES2022",
    "--module",
    "NodeNext",
    "consumer.mts",
  );
  run(temp, "consumer.mts");
} finally {
  rmSync(temp, { recursive: true, force: true });
}
