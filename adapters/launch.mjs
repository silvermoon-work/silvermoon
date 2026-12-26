import { spawn } from "node:child_process";
import { statSync, writeSync } from "node:fs";
import { delimiter, resolve } from "node:path";

export async function launchHarness(
  name,
  { cwd, model, args, stdinArgs, prompt },
) {
  const modelArgs = model ? ["--model", model] : [];
  const acknowledge = process.env.SILVERMOON_LAUNCH_RECEIPT === "1";
  delete process.env.SILVERMOON_LAUNCH_RECEIPT;
  const run = (executable, argv, { input, windowsVerbatimArguments } = {}) =>
    new Promise((done) => {
      const child = spawn(executable, argv, {
        cwd,
        stdio: [input === undefined ? "inherit" : "pipe", "inherit", "inherit"],
        windowsVerbatimArguments,
      });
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
  const res = args
    ? await run(name, args(modelArgs))
    : await run(name, [...stdinArgs, ...modelArgs], { input: prompt });
  if (process.platform !== "win32" || res.error?.code !== "ENOENT") return res;

  // Spawning cmd.exe alone does not mean the harness exists.
  if (
    ![cwd, ...(process.env.PATH ?? "").split(delimiter)].some((dir) =>
      statSync(resolve(cwd, dir, `${name}.cmd`), {
        throwIfNoEntry: false,
      })?.isFile(),
    )
  )
    return res;
  // Batch shims cannot preserve arbitrary multiline argv through cmd.exe.
  // Only fixed switches and a shell-safe model ID enter the batch command.
  if (model && (!/^[a-z0-9]/i.test(model) || /[^a-z0-9._:/@+-]/i.test(model))) {
    return {
      error: new Error("Windows batch shims require a shell-safe model ID."),
    };
  }
  const command = [`${name}.cmd`, ...stdinArgs, ...modelArgs].join(" ");
  return run(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", command], {
    input: prompt,
    windowsVerbatimArguments: true,
  });
}
