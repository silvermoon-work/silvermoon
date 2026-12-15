import type { CheckBundleSpec } from "../src/spec.js";

export function orderedSpec(): CheckBundleSpec {
  return {
    name: "Ordered Check",
    description: "A Check with ordered checkpoints.",
    parameter: {
      schema: {
        type: "object",
        properties: { directory: { type: "string" } },
        required: ["directory"],
      },
    },
    checkpoints: ["context", "scripts", "completion"].map((id) => ({
      id,
      title: id,
      description: `Validate ${id}.`,
      instructions: `Inspect ${id} without changing it.`,
      output: {
        description: "Validated directory.",
        ...(id === "context"
          ? {
              fields: [{ name: "directory", description: "Target directory." }],
            }
          : {}),
      },
      rules: [{ code: "context-valid", description: "Context must be valid." }],
    })),
  };
}
