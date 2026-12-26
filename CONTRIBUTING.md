# Contributing

Use the Node version in `.node-version` and the pnpm version in `package.json`:

```sh
pnpm install
pnpm check
```

The regular suite uses an isolated IPAB CLI fixture. To exercise the actual
Host, CLI, and installed kernel without using your personal Store, build
Silvermoon and pass an absolute IPAB entry containing the empty-directory export
fix and `bundle diff`:

```sh
pnpm build
node test/fixtures/ipab-real.mjs "<absolute CLI entry>"
```
