import { describe, expect, it } from "vitest";
import {
  checkSpecDefinition,
  splitCheckSpec,
  resolveCheckInstructions,
} from "../src/bundle.js";
import { validateCheckBundleSpec } from "../src/node-spec.js";
import { validateCheckView } from "../src/spec.js";
import { typescriptProjectSpec } from "../src/typescript-project.js";
import { typescriptProjectDesignSpec } from "../src/typescript-project-design.js";
import { orderedSpec } from "./fixtures.js";
import { checkSpecDefinition as coreDefinition } from "@ipab/check-core/bundle";

describe("compatible Check Spec exports", { tags: ["unit"] }, () => {
  it("accepts shipped definitions with one task Target and preserves checkpoint and rule order", () => {
    for (const spec of [
      typescriptProjectSpec,
      typescriptProjectDesignSpec,
      orderedSpec(),
    ]) {
      const before = structuredClone(spec);
      expect(validateCheckBundleSpec(spec)).toEqual({ valid: true, spec });
      expect(validateCheckView(spec)).toEqual({ valid: true, spec });
      expect(spec).toEqual(before);
    }
    expect(typescriptProjectSpec.checkpoints.map(({ id }) => id)).toEqual([
      "project",
      "workspace",
    ]);
    const scripts = typescriptProjectDesignSpec.checkpoints.find(
      ({ id }) => id === "workspace-scripts",
    )!;
    expect(scripts.rules.map(({ code }) => code)).toEqual([
      "workspace-script-required",
      "workspace-script-allowed",
      "workspace-script-command-standard",
    ]);
    expect(
      typescriptProjectDesignSpec.checkpoints.find(
        ({ id }) => id === "tool-vitest-coverage-v8",
      )?.title,
    ).toContain("@vitest/coverage-v8");
  });

  it("keeps Bundle conversion and type identity on the original export path", async () => {
    const spec = orderedSpec();
    const split = splitCheckSpec(spec);
    expect(checkSpecDefinition).toBe(coreDefinition);
    expect(
      await resolveCheckInstructions(split.spec, {
        signal: new AbortController().signal,
        readFile(path) {
          const text = split.files.get(path);
          if (text === undefined) throw new Error(`Missing resource: ${path}`);
          return Promise.resolve(
            new ReadableStream<Uint8Array>({
              start(controller) {
                controller.enqueue(new TextEncoder().encode(text));
                controller.close();
              },
            }),
          );
        },
      }),
    ).toEqual(spec);
  });
});
