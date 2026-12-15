import { afterEach, describe, expect, it, vi } from "vitest";
import { runCheckCli } from "@ipab/check-core/cli";

vi.mock("@ipab/check-core/cli", () => ({ runCheckCli: vi.fn() }));

const argv = process.argv;
const exitCode = process.exitCode;

afterEach(() => {
  process.argv = argv;
  process.exitCode = exitCode;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.mocked(runCheckCli).mockReset();
});

describe("headless Runner startup", { tags: ["mock"] }, () => {
  it("passes the exact invocation and host context to shared execution", async () => {
    vi.resetModules();
    process.argv = [
      process.execPath,
      "app.cjs",
      "run",
      "check-cid",
      "--input",
      "input.json",
    ];
    const context = {
      appCid: "runner-cid",
      readFile: vi.fn(),
      output: { writeFile: vi.fn() },
    };
    vi.stubGlobal("ipab", context);
    await import("../src/main.js");
    await vi.waitFor(() => {
      expect(runCheckCli).toHaveBeenCalledWith(
        ["run", "check-cid", "--input", "input.json"],
        { context },
      );
    });
  });

  it.each([undefined, null, {}, { appCid: "runner", readFile: () => {} }])(
    "rejects a missing host output context instead of reporting success: %j",
    async (context) => {
      vi.resetModules();
      const diagnostic = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});
      vi.stubGlobal("ipab", context);
      await import("../src/main.js");
      await vi.waitFor(() => {
        expect(process.exitCode).toBe(1);
      });
      expect(diagnostic).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "Check Runner requires the IPAB host output context.",
        }),
      );
      expect(runCheckCli).not.toHaveBeenCalled();
    },
  );

  it("reports execution faults and preserves signal exit codes", async () => {
    vi.resetModules();
    const failure = new Error("Interrupted");
    const diagnostic = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("ipab", {
      appCid: "runner",
      readFile: vi.fn(),
      output: { writeFile: vi.fn() },
    });
    vi.mocked(runCheckCli).mockImplementation(() => {
      process.exitCode = 130;
      return Promise.reject(failure);
    });
    await import("../src/main.js");
    await vi.waitFor(() => {
      expect(diagnostic).toHaveBeenCalledWith(failure);
    });
    expect(process.exitCode).toBe(130);
  });
});
