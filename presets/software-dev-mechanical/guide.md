# Mechanical Software Landing (`software-dev-mechanical`)

Import `software-dev` first for its roles and pinned Check Bundles. After
stopping writers, backing up the project, and upgrading every ledger reader and
writer, explicitly import `software-dev-mechanical` and select
`mechanical-landing` when creating a task. This variant keeps the independent
landing Check and the original review policy. Existing towers are unchanged.

Bind `repo` and `primaryBranch` as task parameters. Authorize the exact Proposer
CID in the explicit IPAB Store separately from the Check CIDs and configure
`SILVERMOON_PROPOSER_TARGETS` for the intended remote and branch. A Check
allowlist grants no write access. `implementation` must remain the nearest
enabled predecessor of `landing`.
