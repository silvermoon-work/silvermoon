# Project Guidelines

This repository hosts the Check ecosystem (`check-core`, `check-spec`,
`check-sdk`, `check-runner`, `check-viewer`, `templates/check`) and Silvermoon
(`silvermoon/*`) consuming published core `@ipab/*` packages from npm.

- Keep Check Runner and Check Core free of UI/Web runtime dependencies. Viewer
  and Runner share execution and Result Bundle output through Check Core.

- Do not reference `ipab` core source paths across repositories.
- `silvermoon` is published to npm via `.github/workflows/publish-npm.yaml`
  using Trusted Publishing (`environment: npm`).
