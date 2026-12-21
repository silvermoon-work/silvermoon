#!/usr/bin/env node
import {
  actionConfigureTower,
  actionCreateWorkItem,
  actionInitProject,
  actionListRoleModels,
  actionListWorkItems,
  actionReviewStage,
  actionSetRoleModel,
  actionSetStageApprovers,
  actionShowStatus,
  actionShowWorkItem,
  actionUpdateWiki,
  runRoleCli,
} from "../lib/core.mjs";

const commands = {
  "init-project": {
    summary:
      "Initialize a new project IPAB ledger (--goal <text> [--project <slug>] [--ledger <path>])",
    run: ({ flags }) => actionInitProject({ flags, actor: "pmo" }),
  },
  "set-role-model": {
    summary:
      "Record a subagent role's model selection (--role pm|arch|dev|qa --model <id> [--reason <text>])",
    run: ({ flags }) => actionSetRoleModel({ flags, actor: "pmo" }),
  },
  "list-role-models": {
    summary: "Show effective model selections for all subagent roles",
    run: ({ flags }) => actionListRoleModels({ flags }),
  },
  "create-work-item": {
    summary:
      "Create a work item (--title <text> [--kind feature|task|bug] [--parent <id>] [--skip <stages>])",
    run: ({ flags }) => actionCreateWorkItem({ flags, actor: "pmo" }),
  },
  "file-bug": {
    summary:
      "File a bug work item (--title <text> [--parent <id>] [--related <id>] [--description <text>])",
    run: ({ flags }) =>
      actionCreateWorkItem({ flags, actor: "pmo", forcedKind: "bug" }),
  },
  "configure-tower": {
    summary:
      "Skip or enable stages on a work item (--work-item <id> [--skip <stages>] [--enable <stages>])",
    run: ({ flags }) => actionConfigureTower({ flags, actor: "pmo" }),
  },
  "set-stage-approvers": {
    summary:
      "Set 0..N approvers for a stage (--work-item <id> --stage <stage> --approvers <r1,r2> | --none)",
    run: ({ flags }) => actionSetStageApprovers({ flags, actor: "pmo" }),
  },
  "approve-stage": {
    summary:
      "Approve a stage on behalf of the user (--work-item <id> --stage <stage> [--cid <cid>] [--comment <text>])",
    run: ({ flags }) =>
      actionReviewStage({
        flags,
        actor: "pmo",
        approverRole: "user",
        decision: "approved",
      }),
  },
  "reject-stage": {
    summary:
      "Reject a stage on behalf of the user (--work-item <id> --stage <stage> --reason <text> [--cid <cid>])",
    run: ({ flags }) =>
      actionReviewStage({
        flags,
        actor: "pmo",
        approverRole: "user",
        decision: "rejected",
      }),
  },
  "update-wiki": {
    summary: "Record updated project wiki bundle CID (--summary <text>)",
    run: ({ flags }) => actionUpdateWiki({ flags, actor: "pmo" }),
  },
  "show-status": {
    summary: "Show overall project status, role models, and work item progress",
    run: ({ flags }) => actionShowStatus({ flags }),
  },
  "list-work-items": {
    summary:
      "List work items ([--kind feature|task|bug] [--parent <id>] [--incomplete])",
    run: ({ flags }) => actionListWorkItems({ flags }),
  },
  "show-work-item": {
    summary:
      "Show detailed Consensus Tower state for a work item (--work-item <id>)",
    run: ({ flags }) => actionShowWorkItem({ flags }),
  },
};

await runRoleCli({
  roleName: "pmo",
  description:
    "Project Management Office (governance, orchestration & user proxy)",
  commands,
  argv: process.argv.slice(2),
});
