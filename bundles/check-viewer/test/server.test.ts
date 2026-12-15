import { afterEach, describe, expect, it, vi } from "vitest";
import { runCheckWebApp } from "../src/server/web-host.js";
import { parseCliArgs, runCli } from "../src/server/cli.js";
import { runCheckCli } from "@ipab/check-core/cli";
import type * as CheckCoreCli from "@ipab/check-core/cli";

vi.mock("../src/server/web-host.js", () => ({ runCheckWebApp: vi.fn() }));
vi.mock("../src/shared/viewer.js", () => ({ viewer: vi.fn() }));
vi.mock("@ipab/check-core/cli", async (original) => ({
  ...(await original<typeof CheckCoreCli>()),
  runCheckCli: vi.fn(),
}));

const argv = process.argv;
const exitCode = process.exitCode;

afterEach(() => {
  process.argv = argv;
  process.exitCode = exitCode;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.mocked(runCheckWebApp).mockReset();
  vi.mocked(runCheckCli).mockReset();
});

describe("Check App startup", { tags: ["mock"] }, () => {
  it("accepts explicit folder watch mode without treating the path as a CID", async () => {
    vi.resetModules();
    process.argv = [
      process.execPath,
      "app.cjs",
      "--folder",
      ".\\check",
      "--no-open",
    ];
    vi.stubGlobal("ipab", { appCid: "app" });
    await import("../src/server/main.js");
    await vi.waitFor(() => {
      expect(runCheckWebApp).toHaveBeenCalledTimes(1);
    });
    expect(runCheckWebApp).toHaveBeenCalledWith(
      expect.objectContaining({ folder: ".\\check", openBrowser: false }),
    );
    expect(vi.mocked(runCheckWebApp).mock.calls[0]![0]).not.toHaveProperty(
      "contentCid",
    );
  });

  it("passes the content CID to the Check Web App runtime", async () => {
    vi.resetModules();
    process.argv = [process.execPath, "app.cjs", "content-cid", "--no-open"];
    const context = { appCid: "app-cid", readFile: vi.fn() };
    vi.stubGlobal("ipab", context);
    await import("../src/server/main.js");
    await vi.waitFor(() => {
      expect(runCheckWebApp).toHaveBeenCalledTimes(1);
    });
    expect(runCheckWebApp).toHaveBeenCalledWith(
      expect.objectContaining({
        context,
        source: "content-cid",
        frontendRoot: "resources/web",
      }),
    );
  });

  it.each([{ args: [] }, { args: ["a", "b"] }])(
    "reports invalid App arguments %j",
    async ({ args }) => {
      vi.resetModules();
      const diagnostic = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});
      process.argv = [process.execPath, "app.cjs", ...args];
      await import("../src/server/main.js");
      await vi.waitFor(() => {
        expect(process.exitCode).toBe(1);
      });
      expect(diagnostic).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "Expected one folder, pin or CID, or --folder PATH",
        }),
      );
      expect(runCheckWebApp).not.toHaveBeenCalled();
    },
  );

  it("reports runtime loading failures without claiming successful startup", async () => {
    vi.resetModules();
    const failure = new Error("Referenced Markdown missing");
    const diagnostic = vi.spyOn(console, "error").mockImplementation(() => {});
    process.argv = [process.execPath, "app.cjs", "content"];
    vi.stubGlobal("ipab", { appCid: "app" });
    vi.mocked(runCheckWebApp).mockRejectedValue(failure);
    await import("../src/server/main.js");
    await vi.waitFor(() => {
      expect(process.exitCode).toBe(1);
    });
    expect(diagnostic).toHaveBeenCalledWith(failure);
  });

  it("emits a valid OpenDescriptor on stdout when the Web App starts listening", async () => {
    const context = {
      appCid: "bafybeihggu4pbd6k2ntmrnmb5rphhdle6kvjpewhtqiazvzvvibx76loti",
      readFile: vi.fn(),
    };
    const emitted: string[] = [];
    await runCli(["content-cid", "--no-open"], {
      context,
      stdout: (text) => emitted.push(text),
      runWebApp: (opts) => {
        opts.onListening?.("http://127.0.0.1:4123/");
        return Promise.resolve();
      },
    });
    expect(JSON.parse(emitted.join(""))).toEqual({
      version: 1,
      appCid: context.appCid,
      bundleCid: context.appCid,
      interfaces: { web: { url: "http://127.0.0.1:4123/" } },
    });

    const stdoutChunks: string[] = [];
    const writeSpy = vi
      .spyOn(process.stdout, "write")
      .mockImplementation((chunk) => {
        stdoutChunks.push(String(chunk));
        return true;
      });
    try {
      await runCli(["--folder", "./check"], {
        context,
        runWebApp: (opts) => {
          opts.onListening?.("http://127.0.0.1:4124/");
          return Promise.resolve();
        },
      });
    } finally {
      writeSpy.mockRestore();
    }
    expect(JSON.parse(stdoutChunks.join(""))).toMatchObject({
      version: 1,
      interfaces: { web: { url: "http://127.0.0.1:4124/" } },
    });
  });

  it("retains the headless run entry and delegates it to the shared Core", async () => {
    const args = ["run", "check-cid", "--input", "input.json"];
    const options = { stdout: vi.fn() };
    await runCli(args, options);
    expect(runCheckCli).toHaveBeenCalledWith(args, options);
    expect(runCheckWebApp).not.toHaveBeenCalled();
    expect(parseCliArgs(args)).toEqual({
      mode: "run",
      source: "check-cid",
      inputFile: "input.json",
    });
    expect(() => parseCliArgs(["--folder"])).toThrow(/Expected one folder/);
    await expect(runCli(["bafy123"])).rejects.toThrow(/requires the IPAB host/);
  });
});
