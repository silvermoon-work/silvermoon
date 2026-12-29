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
  with `workspace.mode = "git-worktree"`. Configure any cross-task acceptance
  waits explicitly using `set-task-deps --at acceptance`; group tasks with tags.
- `bug`: Streamlined bug-fix tower (`tech-design` and `test-plan` skipped by
  default; `requirements` auto-reaches consensus with `approvers: []`).
- `gated-development`: Check-gated `implementation → landing → acceptance`.
- For the opt-in `mechanical-landing` template, separately import the
  `software-dev-mechanical` add-on after this preset.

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

## Review Findings and Follow-ups

- List all blockers with evidence in the first rejection; do not file separate
  tasks for them. On re-review, check prior fixes and any new blocking
  regressions from the revision without raising the bar. Label suggestions
  `non-blocker` in the rejection or intermediate approval; neither files a task.
- Approve `test-plan` when every acceptance criterion has executable coverage
  and blocking gates are clear. Leave assertion details and polish as
  `non-blocker` suggestions in `approve-stage --comment`; review actual
  assertions during `implementation`.
- On rework, `dev` checks all reviews for the rejected proposal, fixes blockers
  inline, and either fixes suggestions without filing or creates a related bug
  backlog task. Record each deferred finding, Task ID, and reason in
  `04-implementation/index.md`; re-review and acceptance verify the links and
  reasons without making suggestions gates.
- Only a reviewer whose approval releases the stage may file a review finding:
  after checking all reviews, file only independent, reproducible, unfixed
  existing/out-of-scope bugs and cite IDs in `approve-stage --comment`.
- Maintainers can use Master
  `close-task --task <id> --resolution <spec> --reason <file|->` to reconcile
  obsolete, duplicate, fixed-elsewhere, or wont-fix tasks without claiming
  delivery. Previously imported roles/templates are frozen and do not receive
  these instructions automatically.
