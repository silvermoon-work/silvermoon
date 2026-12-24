# Project Guidelines

The repository root is the deliverable `silvermoon` npm package (the unified
zero-runtime-dependency `silvermoon` CLI and Project Spirit runtime), while
`skills/silvermoon/` is the ultra-light version-checking Skill Wrapper
(`SKILL.md`, `WORKER_PROTOCOL.md`, `bin/silvermoon.mjs`). `skills/pmo` is
temporarily retained as-is and excluded from workspace tooling and formatting
checks.

- Keep `silvermoon` free of runtime `dependencies` (`esbuild` and
  `ipfs-unixfs-importer` live in `devDependencies` and are bundled into
  `lib/core.mjs` at build time).
- Do not modify `skills/pmo/` unless explicitly requested.
- `silvermoon` (repository root, declared by `deliverable.yaml`) is published to
  npm via `.github/workflows/publish-npm.yaml` using Trusted Publishing
  (`environment: npm`, `id-token: write`). Manual workflow dispatch is dry-run
  only.
