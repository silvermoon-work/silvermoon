# Project Guidelines

This repository focuses on `skills/silvermoon` (the unified zero-dependency
`silvermoon` CLI and Project Spirit skill). `skills/pmo` is temporarily retained
as-is and excluded from workspace tooling and formatting checks.

- Keep `skills/silvermoon` free of runtime `dependencies` (`esbuild` and
  `ipfs-unixfs-importer` live in `devDependencies` and are bundled into
  `lib/core.mjs` at build time).
- Do not modify `skills/pmo/` unless explicitly requested.
- `silvermoon` (`skills/silvermoon`) is published to npm via
  `.github/workflows/publish-npm.yaml` using Trusted Publishing
  (`environment: npm`, `id-token: write`). Manual workflow dispatch is dry-run
  only.
