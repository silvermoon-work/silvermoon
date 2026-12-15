# Check Core (private)

UI-free Check protocol, resource loading, execution and Result Bundle output.
This package has no React, Markdown renderer, Viewer or Web App dependency.

- `@ipab/check-core/spec`: browser-safe types and precompiled shape validation.
- `@ipab/check-core/bundle`: Check type identity, semantic validation and
  explicit Markdown instruction resource loading (not rendering).
- `@ipab/check-core/runtime`: Node folder/CID loading, ordered handler
  execution, validation, cancellation, temporary module cleanup and Result
  Bundle writes.
- `@ipab/check-core/cli`: shared headless `run` argument parsing and JSON file
  or direct STDIN input.
- `@ipab/check-core/result`: the existing fixed Result Bundle type definition.

The [Runner](../../bundles/check-runner) and
[Viewer](../../bundles/check-viewer) use the same execution engine. The
[SDK](../check-sdk) retains its typed authoring/execution API and shares the
protocol and Result type. Existing `@ipab/check-spec` exports remain compatible.
Browser entry points do not import the Node runtime.

Result layout and type identity remain unchanged: `.bundle.yaml`,
`.bundle-type.yaml`, `result.json` and a `check/` DAG link for CID sources.
Business failure is a completed result; thrown errors, cancellation and output
faults fail execution rather than committing a success-shaped fallback.

Running a Check executes trusted code with the user's permissions; this is not a
sandbox.

```sh
pnpm exec turbo run test typecheck --filter=@ipab/check-core
pnpm --filter @ipab/check-core test-coverage
```
