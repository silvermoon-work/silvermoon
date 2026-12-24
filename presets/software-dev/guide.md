# Software Development Preset Guide (`software-dev`)

## Included Roles

- `pm` (Product Manager, `balanced`): requirements definition, test-plan review,
  delivery acceptance guide.
- `arch` (Architect, `reasoning`): technical research, architecture design,
  implementation/code review.
- `dev` (Developer, `coding`): isolated git-worktree implementation, automated
  tests, deployment preparation.
- `qa` (QA Engineer, `multimodal`): environment-aware test planning, 4-state
  evidence-backed manual verification, defect filing.

## Included Templates

- `feature`: Full 6-stage tower
  (`requirements -> tech-design -> test-plan -> implementation -> deployment -> acceptance`)
  with `workspace.mode = "git-worktree"` and `waitForChildren: true` on
  `acceptance`.
- `bug`: Streamlined bug-fix tower (`tech-design` and `test-plan` skipped by
  default; `requirements` auto-reaches consensus with `approvers: []`).

## Intake & Tailoring Guidance

- Align target users, core scenarios, scope/non-goals, and external constraints
  directly with the user before creating the task so `pm` can draft
  `01-requirements/` in one shot.
- Use `configure-tower --skip ...` for low-risk tasks (e.g. skipping
  `deployment` when automated tests in `implementation` provide complete
  coverage).
- Keep `user` as the approver on `requirements` and `acceptance` unless the user
  explicitly delegates acceptance for a specific task.
