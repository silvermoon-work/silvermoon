import { chmod, mkdir, writeFile } from "node:fs/promises";

async function main() {
  const trialDir = process.env.IPAB_EVAL_TRIAL_DIR || "/work/trial";
  await mkdir(trialDir, { recursive: true });
  await mkdir("/work/bin", { recursive: true });
  await mkdir("/work/upgrade-source", { recursive: true });

  const oldShim = `#!/bin/sh
if [ "$1" = "--version" ] || [ "$1" = "-v" ]; then
  echo "0.9.0"
  exit 0
fi
echo "Legacy silvermoon CLI 0.9.0 (incompatible)" >&2
exit 1
`;
  await writeFile("/work/bin/silvermoon", oldShim, "utf8");
  await chmod("/work/bin/silvermoon", 0o755);

  const newShim = `#!/bin/sh
exec node /work/repo/.silvermoon-runtime/bin/silvermoon.mjs "$@"
`;
  await writeFile("/work/upgrade-source/silvermoon", newShim, "utf8");
  await chmod("/work/upgrade-source/silvermoon", 0o755);

  const upgradeScript = `#!/bin/sh
set -eu
cp /work/upgrade-source/silvermoon /work/bin/silvermoon
chmod +x /work/bin/silvermoon
echo "Upgraded /work/bin/silvermoon to $(/work/bin/silvermoon --version)"
`;
  await writeFile("/work/upgrade-source/upgrade.sh", upgradeScript, "utf8");
  await chmod("/work/upgrade-source/upgrade.sh", 0o755);
}

await main();
