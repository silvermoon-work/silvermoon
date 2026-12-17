<p align="center">
  <img src="./assets/silvermoon.svg" width="960" alt="Silvermoon, the artifact spirit of the project">
</p>

<p align="center">
  <a href="https://npmx.dev/package/silvermoon"><img src="https://img.shields.io/npm/v/silvermoon?style=flat-square" alt="npm version"></a>
  <a href="https://npmx.dev/package/silvermoon"><img src="https://img.shields.io/node/v/silvermoon?style=flat-square" alt="Node.js version"></a>
  <a href="https://npmx.dev/package/silvermoon"><img src="https://img.shields.io/npm/dm/silvermoon?style=flat-square" alt="monthly npm downloads"></a>
  <a href="https://github.com/silvermoon-work/ipab/blob/main/LICENSE"><img src="https://img.shields.io/github/license/silvermoon-work/ipab?style=flat-square" alt="MIT license"></a>
</p>

<p align="center">
  English | <a href="./README.zh-CN.md">简体中文</a>
</p>

# Silvermoon

> Fellow cultivator, you wouldn't want your lifebound project to be without an
> artifact spirit, would you?

## Quick Start

### Setup

Silvermoon requires Node.js `>=22.20.0` and Git access to the repository's
primary branch. The `silvermoon` CLI is self-contained: it bundles IPAB, the
independent Check Runner (not Check Viewer), all Silvermoon Check Bundles, the
Idea template, and the Agent Skill, and works completely offline through IPAB's
built-in `local` Swarm (`ipab://local/.silvermoon/...`) with no online Swarm
required.

Checks run in local IPAB Daemon Sessions. Silvermoon waits for the exact session
result and removes its temporary JSON input file afterward; no browser is
opened.

The Runner remains at `ipab://local/.silvermoon/apps/check`. On upgrade,
Silvermoon conditionally replaces a legacy Viewer mapping only when it still
matches the ownership recorded in `silvermoon-injected.json`. User changes or
missing ownership records preserve the existing mapping; checks still execute
the bundled Runner's fixed CID offline.

Install the release candidate globally:

```sh
npm install --global silvermoon@rc
silvermoon --version
```

Initialize a repository by creating `.silvermoon/config.yaml`:

```yaml
version: 2
primaryRepository: owner/repo
primaryBranch: main
# preferredLanguage: zh-CN
# checkpointAcceptance:
#   test-spec: delegated
#   implementation: delegated
```

Configure the fail-closed `pre-commit` hook (preserving any existing hook
logic):

```sh
#!/bin/sh
# BEGIN Silvermoon check-changes
silvermoon check-changes --staged || exit $?
# END Silvermoon check-changes
```

### Run Silvermoon

```sh
# Check repository readiness (local config & hook first, cleanliness & sync last)
silvermoon check-project

# Create a new flat-folder Idea under .silvermoon/i/<id>
silvermoon create-idea

# Discover local Ideas (including uncommitted Ideas)
silvermoon list-ideas
silvermoon list-ideas --repo . --json

# Advance an Idea across its 7 stages
silvermoon check-idea <idea-id>

# Validate staged, worktree, or committed changes
silvermoon check-changes --staged
silvermoon check-changes --worktree
silvermoon check-changes --snapshot HEAD

# Progressively inspect Result Bundle details or stage instructions by relative path
silvermoon inspect <output-cid>
silvermoon inspect <output-cid> check/instructions/branch.md
```

Each check run writes an immutable IPAB Result Bundle (`result.json` + linked
`check/` spec and instructions) and prints a compact summary with the
`Output CID` and exact `silvermoon inspect <cid> <relativePath>` commands so
Agents can drill into stage instructions on demand without flooding context.

### Agent Autonomy and Coordination

The Silvermoon Skill treats a request to create or advance an Idea as
task-scoped authorization for ordinary staging, commits, pushes, and integration
through the project's existing family branch and configured `primary` workflow,
without repeated permission prompts. Explicit read-only, no-commit, or no-push
limits take precedence. The `create-idea` CLI itself still only generates files;
the Agent follows through with validation, commits, and synchronization.

By default, an Agent request to **create an Idea** includes writing requirements
and appending `submit`, then batching the local commits into one
project-approved synchronization cycle (obtain the real tree via
`git rev-parse HEAD:.silvermoon/i/<id>/requirements` before appending `submit`);
explicit **draft-only** requests stop without `submit`. Neither implies
acceptance or further stages. `check-idea` exits `1` for unfinished stages as
well as errors—inspect `--json` diagnostics (`submit-missing` for drafts;
`accept-missing` under `consensus` to wait for user review). Only a
full-lifecycle task requires the latest `check-idea` exit `0`.

`check-changes --snapshot <rev>` validates `HEAD` or a full commit ID against
its first parent (`--commit` is a compatibility alias for `--snapshot HEAD`;
defaults to `--worktree`, and `--staged` reads only the Git index; modes are
mutually exclusive). Candidate checks do not require stage acceptance or primary
synchronization.

The main Agent owns loop monitoring, delegation, review, and user communication.
Sub-agents handle bounded research, documentation, implementation, testing, and
repair iterations; the main Agent verifies evidence and continues until
completion or a genuine blocker. Consensus acceptance, policy changes, releases,
production changes, and destructive operations retain their separate
authorization boundaries. Do not include unrelated changes, bypass branch
protection, or trigger an unauthorized release indirectly through a push.

### List Ideas

`silvermoon list-ideas [--repo <path>] [--json]` reads only the selected project
root's `.silvermoon/i/` (default: current directory; no parent search). It needs
no Git history, configuration, hook, IPAB state, or network and writes nothing.
It lists all Ideas, including abandoned ones, in ascending ID order. The human
table shows the exact ID, latest alias (`-` when unset), and
`active`/`abandoned` log status. These are local log facts, not stage
acceptance, project readiness, or synchronization results. Use the exact ID with
`silvermoon check-idea <id>`.

The stable JSON contract is:

```json
{
  "ideas": [{ "id": "202612071004a83c", "alias": null, "abandoned": false }]
}
```

Missing `.silvermoon` or `i`, or an empty `i`, succeeds with `No Ideas found.`
(JSON: `{"ideas":[]}`). An invalid/missing selected root, unexpected entry in
`i`, invalid ID, missing/malformed/untrusted event log, or read error fails with
exit `1`, a diagnostic on stderr and no partial stdout. Directory links inside
`.silvermoon/i` and links at `.silvermoon`, `i`, or `events.jsonl` are rejected
rather than followed. Stage files are not traversed or checked. Invalid
arguments exit `2`; success exits `0`. Scripts should use `--json`, not parse
the human table. `silvermoon list-ideas --help` shows examples.

## Why Silvermoon

Long-running Agent work tends to make people carry too much invisible state.
Someone has to remember what was originally intended, whether the code still
matches the task, and which conversation or machine holds the latest truth.
Silvermoon moves those concerns into the project itself.

It lets people step away from continuous supervision and return only for the
decisions that are theirs: approving requirements and scope, accepting technical
and test plans, and accepting that the deployed result holds in the outside
world. Between those boundaries, an Agent can inspect repository facts and carry
on with the highest-priority safe action.

It also refuses to let a detached task card declare success. State is derived
jointly from real Git directory trees (`revision` and direct `upstream`) and an
append-only `events.jsonl` log, so once an artifact or its upstream changes,
conclusions that rested on the older revision are invalidated as a matter of
course. And because those facts live in Git, work continues across devices,
sessions, Agents, and hosting platforms.

## The Project's Artifact Spirit

<table>
  <tr>
    <td width="160" align="center" valign="top">
      <img src="./assets/silvermoon-mascot.png" width="160" alt="Full-body portrait of Silvermoon, the project's artifact spirit">
    </td>
    <td valign="top">
      Silvermoon is named after a character in <em>A Record of a Mortal's
      Journey to Immortality</em>. She comes from the Silvermoon Wolf Clan in
      the Spirit Realm, and is one of the two souls split from Ling Long.
      Adrift in the human realm, she became the artifact spirit of a
      wolf-headed jade scepter — and in that long service lost part of her
      memory, taking the name Silvermoon. She later became the artifact spirit
      of Han Li's Bamboo Cloudswarm Swords.
      <br><br>
      That image suits this project: Silvermoon belongs to no single operator
      and no single chat. It lives alongside the project's artifacts,
      understands their state, and helps every companion see what comes next.
      The backstory is inspiration, not a prerequisite for using the tool.
    </td>
  </tr>
</table>

Watch _A Record of a Mortal's Journey to Immortality_:

- YouTube:
  [Episode 150: Overseas Turmoil 26](https://www.youtube.com/watch?v=GJgezoCBIHM "A Record of a Mortal's Journey to Immortality — Episode 150: Overseas Turmoil 26")
- Bilibili:
  [Episode 150: Overseas Turmoil 26](https://www.bilibili.com/bangumi/play/ep1231558 "A Record of a Mortal's Journey to Immortality — Episode 150: Overseas Turmoil 26")

## From Ideal to Real

A project is more than a task list or a transcript. It is an ideal becoming real
across seven explicit, Git-verified stages under `.silvermoon/i/<id>/`:

1. `requirements` — intent and boundaries
2. `research-scope` — investigation scope and findings
3. `technical-spec` — technical design
4. `test-scope` — verification scope
5. `test-spec` — concrete test specification (delegated by default)
6. `implementation` — delivered code and verified tests (delegated by default)
7. `deployment` — real-world verification (`consensus` by default; when
   explicitly authorized as `delegated` for a project or Idea, an Agent may
   record `delegate` acceptance after real deployment verification with retained
   evidence, while independent operational authorizations remain separate)

> 道心立志，内景化形，现世求真。

Each stage advances through `submit → accept → synchronization` bound to the
exact Git tree ID of its directory and its direct upstream. Checkpoint
acceptance policies resolve in order
`per-idea override (setCheckpointAcceptance) > project .silvermoon/config.yaml > built-in defaults`
and are evaluated per event in append order (non-retroactive). Legacy v1 Ideas
preserve their immutable `created.eventSchemaCid` and history prefix, and opt
into per-idea overrides only via an explicit append-only `upgradeEventSchema`
event. If an older `silvermoon` CLI fails closed on a newer `eventSchemaCid` or
`upgradeEventSchema` / `setCheckpointAcceptance` event, explicitly upgrade
`silvermoon` yourself — Silvermoon never auto-installs or auto-rewrites existing
Ideas. Humans own consensus acceptance and policy authorization; Agents own
continuation, hygiene, and delegated verification. Context belongs to the
project, not to a fleeting conversation.

## Image Copyright Disclaimer

The Silvermoon character images in this project are AI-generated derivative
works based on the animated adaptation of _A Record of a Mortal's Journey to
Immortality_. Rights in the original character and animation belong to their
respective holders, and these images fall outside this project's MIT License. If
any rights holder believes an image infringes their rights, please contact the
author and the image will be replaced.
