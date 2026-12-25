import { spawnSync } from "node:child_process";

function advertisedFlags(result, structured) {
  if (result.status !== 0 || !structured.length) return [];
  const [flag, value] = structured;
  const lines = `${result.stdout}\n${result.stderr}`.split(/\r?\n/);
  const option = new RegExp(`^(\\s*)(?:-[\\w?],?\\s+)?${flag}(?=[\\s=,]|$)`);
  for (const [index, line] of lines.entries()) {
    const match = option.exec(line);
    if (!match) continue;
    if (!value) return structured;
    let description = line.slice(match[0].length);
    for (let i = index + 1; i < lines.length; i++) {
      if (lines[i].search(/\S/) <= match[1].length) break;
      description += ` ${lines[i].trim()}`;
    }
    const choices = /(?:possible values|choices):\s*([^\])]+)/i.exec(
      description,
    );
    if (
      choices
        ? choices[1].split(",").some((choice) => choice.trim() === value)
        : new RegExp(`\\bOutput format\\b[^:]*:.*["']${value}["']`, "i").test(
            description,
          )
    )
      return structured;
  }
  return [];
}

export function launchHarness(
  name,
  { cwd, model, args, stdinArgs, prompt, structured = [], helpArgs = [] },
) {
  const modelArgs = model ? ["--model", model] : [];
  const stdio = ["pipe", "inherit", "inherit"];
  const probeOptions = { cwd, encoding: "utf8", input: "", timeout: 5000 };
  const help = spawnSync(name, [...helpArgs, "--help"], probeOptions);
  const nativeFlags = advertisedFlags(help, structured);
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
  const shimFlags = advertisedFlags(shimHelp, structured);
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
