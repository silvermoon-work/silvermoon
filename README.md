# Silvermoon

Silvermoon Project Spirit skill and unified zero-dependency CLI (`silvermoon`),
backed by an IPAB bundle ledger, immutable object store, and generic Consensus
Tower engine.

## Installation

```sh
npm install -g silvermoon@rc
silvermoon --version
silvermoon doctor --adapter copilot
```

## Structure

- Repository root (`silvermoon@1.0.0-rc.0`) — deliverable
  zero-runtime-dependency npm package (`bin/`, `lib/`, `adapters/`, `presets/`,
  `examples/`, `src/`, `test/`, `eval/`)
- `skills/silvermoon/` — ultra-light version-checking Skill Wrapper (`SKILL.md`,
  `WORKER_PROTOCOL.md`, `bin/silvermoon.mjs`)
- `skills/pmo/` — legacy PMO skill (temporarily retained as-is)

## Development

```sh
pnpm install
pnpm check
```
