import { spawnSync } from "node:child_process";

export function launchHarness(
  name,
  { cwd, model, args, stdinArgs, prompt, structured = [], helpArgs = [] },
) {
  const modelArgs = model ? ["--model", model] : [];
  const stdio = ["pipe", "inherit", "inherit"];
  const probeOptions = { cwd, encoding: "utf8", input: "", timeout: 5000 };
  const help = spawnSync(name, [...helpArgs, "--help"], probeOptions);
  const supports = (result) =>
    result.status === 0 &&
    structured.length > 0 &&
    `${result.stdout}\n${result.stderr}`.includes(structured[0]);
  const nativeFlags = supports(help) ? structured : [];
  if (process.platform !== "win32" || help.error?.code !== "ENOENT") {
    return args
      ? spawnSync(name, args(modelArgs, nativeFlags), { cwd, stdio: "inherit" })
      : spawnSync(name, [...stdinArgs, ...nativeFlags, ...modelArgs], {
          cwd,
          stdio,
          input: prompt,
        });
  }

  // Batch shims cannot preserve arbitrary multiline argv through cmd.exe.
  // Only fixed switches and a shell-safe model ID enter the batch command.
  if (model && (!/^[a-z0-9]/i.test(model) || /[^a-z0-9._:/@+-]/i.test(model))) {
    return {
      error: new Error("Windows batch shims require a shell-safe model ID."),
    };
  }
  const cmd = process.env.ComSpec || "cmd.exe";
  const shimHelp = spawnSync(
    cmd,
    ["/d", "/s", "/c", [`${name}.cmd`, ...helpArgs, "--help"].join(" ")],
    { ...probeOptions, windowsVerbatimArguments: true },
  );
  const shimFlags = supports(shimHelp) ? structured : [];
  const command = [
    `${name}.cmd`,
    ...stdinArgs,
    ...shimFlags,
    ...modelArgs,
  ].join(" ");
  return spawnSync(cmd, ["/d", "/s", "/c", command], {
    cwd,
    stdio,
    input: prompt,
    windowsVerbatimArguments: true,
  });
}
