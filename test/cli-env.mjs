import { fileURLToPath } from "node:url";

export function cliEnv(overrides = {}) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !key.toUpperCase().startsWith("SILVERMOON_"),
    ),
  );
  env.SILVERMOON_HOME = fileURLToPath(
    new URL(`../.test-tmp/cli-home-${process.pid}`, import.meta.url),
  );
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return env;
}
