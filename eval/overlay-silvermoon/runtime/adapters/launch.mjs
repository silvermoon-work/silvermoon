import { spawn, spawnSync } from "node:child_process";
import { statSync, writeSync } from "node:fs";
import { delimiter, resolve } from "node:path";
import { createInterface } from "node:readline";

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
  {
    cwd,
    model,
    args,
    stdinArgs,
    prompt,
    structured = [],
    helpArgs = [],
    executable,
    onOutputLine,
  },
) {
  const modelArgs = model ? ["--model", model] : [];
  const acknowledge = process.env.SILVERMOON_LAUNCH_RECEIPT === "1";
  delete process.env.SILVERMOON_LAUNCH_RECEIPT;
  const run = (executable, argv, { input, windowsVerbatimArguments } = {}) =>
    new Promise((done) => {
      const child = spawn(executable, argv, {
        cwd,
        stdio: [
          input === undefined ? "inherit" : "pipe",
          onOutputLine ? "pipe" : "inherit",
          "inherit",
        ],
        windowsVerbatimArguments,
      });
      if (onOutputLine) {
        child.stdout.pipe(process.stdout, { end: false });
        const lines = createInterface({
          input: child.stdout,
          crlfDelay: Infinity,
        });
        lines.on("line", (line) => {
          try {
            onOutputLine(line);
          } catch (err) {
            error ??= err;
            child.kill();
          }
        });
      }
      let error;
      child.once("error", (err) => {
        error = err;
      });
      child.stdin?.on("error", (err) => {
        error ??= err;
      });
      child.once("spawn", () => {
        try {
          if (acknowledge) writeSync(3, "started\n");
          if (input !== undefined) child.stdin.end(input);
        } catch (err) {
          error = err;
          child.kill();
        }
      });
      child.once("close", (status, signal) => done({ status, signal, error }));
    });
  const probeOptions = { cwd, encoding: "utf8", input: "", timeout: 5000 };
  if (executable)
    return run(executable, [...stdinArgs, ...structured, ...modelArgs], {
      input: prompt,
    });
  const help = spawnSync(name, [...helpArgs, "--help"], probeOptions);
  const nativeFlags = advertisedFlags(help, structured);
  if (process.platform !== "win32" || help.error?.code !== "ENOENT") {
    return args
      ? run(name, args(modelArgs, nativeFlags))
      : run(name, [...stdinArgs, ...nativeFlags, ...modelArgs], {
          input: prompt,
        });
  }

  // Spawning cmd.exe alone does not mean the harness exists.
  if (
    ![cwd, ...(process.env.PATH ?? "").split(delimiter)].some((dir) =>
      statSync(resolve(cwd, dir, `${name}.cmd`), {
        throwIfNoEntry: false,
      })?.isFile(),
    )
  )
    return help;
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
  return run(cmd, ["/d", "/s", "/c", command], {
    input: prompt,
    windowsVerbatimArguments: true,
  });
}
