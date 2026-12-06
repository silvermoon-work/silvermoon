# Project Guidelines

This repository hosts the Check ecosystem (`check-spec`, `check-sdk`,
`check-viewer`, `templates/check`) and Silvermoon (`silvermoon/*`) consuming
published core `@ipab/*` packages from npm.

- Do not reference `ipab` core source paths across repositories.
- `silvermoon` is published to npm via `.github/workflows/publish-npm.yaml`
  using Trusted Publishing (`environment: npm`).
