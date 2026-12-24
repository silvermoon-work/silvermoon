# Software Development Preset Guide (`software-dev`)

## Included Roles

- `pm` (Product Manager, `balanced`): requirements definition, test-plan review,
  delivery acceptance guide.
- `arch` (Architect, `reasoning`): technical research, architecture design,
  implementation/code review.
- `dev` (Developer, `coding`): isolated git-worktree implementation, automated
  tests, reviewed landing, deployment preparation.
- `qa` (QA Engineer, `multimodal`): environment-aware test planning, 4-state
  evidence-backed manual verification, defect filing.

## Included Templates

- `feature`: Full 7-stage tower
  (`requirements -> tech-design -> test-plan -> implementation -> landing -> deployment -> acceptance`)
  with `workspace.mode = "git-worktree"` and `waitForChildren: true` on
  `acceptance`.
- `bug`: Streamlined bug-fix tower (`tech-design` and `test-plan` skipped by
  default; `requirements` auto-reaches consensus with `approvers: []`).

## Intake & Tailoring Guidance

- Align target users, core scenarios, scope/non-goals, and external constraints
  directly with the user before creating the task so `pm` can draft
  `01-requirements/` in one shot.
- Use `configure-tower --skip ...` for low-risk tasks (e.g. skipping
  `deployment` when automated tests provide complete coverage). Do not skip
  `landing`, even when `deployment` is skipped.
- After all required implementation approvals, `dev` lands to the configured
  `baseRef` branch or `main` and verifies the actual target commit. Push to
  `origin` if permitted, or complete the required PR/CI/merge path. A repository
  with no `origin` must explicitly report a verified local-only landing. `pm`
  anchors acceptance to that SHA and its post-landing checks.
- Re-import the updated preset for new towers. Existing task towers are not
  migrated.
- Keep `user` as the approver on `requirements` and `acceptance` unless the user
  explicitly delegates acceptance for a specific task.
