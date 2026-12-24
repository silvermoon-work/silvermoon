import { spawnSync } from "node:child_process";

export function launchHarness(name, { cwd, model, args, stdinArgs, prompt }) {
  const modelArgs = model ? ["--model", model] : [];
  const stdio = ["pipe", "inherit", "inherit"];
  const res = args
    ? spawnSync(name, args(modelArgs), { cwd, stdio: "inherit" })
    : spawnSync(name, [...stdinArgs, ...modelArgs], {
        cwd,
        stdio,
        input: prompt,
      });
  if (process.platform !== "win32" || res.error?.code !== "ENOENT") return res;

  // Batch shims cannot preserve arbitrary multiline argv through cmd.exe.
  // Only fixed switches and a shell-safe model ID enter the batch command.
  if (model && (!/^[a-z0-9]/i.test(model) || /[^a-z0-9._:/@+-]/i.test(model))) {
    return {
      error: new Error("Windows batch shims require a shell-safe model ID."),
    };
  }
  const command = [`${name}.cmd`, ...stdinArgs, ...modelArgs].join(" ");
  return spawnSync(
    process.env.ComSpec || "cmd.exe",
    ["/d", "/s", "/c", command],
    {
      cwd,
      stdio,
      input: prompt,
      windowsVerbatimArguments: true,
    },
  );
}
