#!/usr/bin/env node
import {
  actionCreateWorkItem,
  actionListWorkItems,
  actionPrepareDraft,
  actionProposeStage,
  actionReviewStage,
  actionShowWorkItem,
  actionUpdateWiki,
  runRoleCli,
} from "../../../lib/core.mjs";

const commands = {
  "prepare-draft": {
    summary:
      "Create a temporary draft bundle for implementation or deployment (--work-item <id> --stage implementation|deployment)",
    run: ({ flags }) => actionPrepareDraft({ flags, actor: "dev" }),
  },
  "propose-implementation": {
    summary:
      "Publish implementation bundle 04-implementation/ (--work-item <id> --from <draftDir> [--summary <text>])",
    run: ({ flags }) =>
      actionProposeStage({ flags, actor: "dev", stageId: "implementation" }),
  },
  "propose-deployment": {
    summary:
      "Publish deployment bundle 05-deployment/ (--work-item <id> --from <draftDir> [--summary <text>])",
    run: ({ flags }) =>
      actionProposeStage({ flags, actor: "dev", stageId: "deployment" }),
  },
  "approve-stage": {
    summary:
      "Approve an assigned stage (--work-item <id> --stage <stage> [--cid <cid>] [--comment <text>])",
    run: ({ flags }) =>
      actionReviewStage({
        flags,
        actor: "dev",
        approverRole: "dev",
        decision: "approved",
      }),
  },
  "reject-stage": {
    summary:
      "Reject an assigned stage with reason (--work-item <id> --stage <stage> --reason <text> [--cid <cid>])",
    run: ({ flags }) =>
      actionReviewStage({
        flags,
        actor: "dev",
        approverRole: "dev",
        decision: "rejected",
      }),
  },
  "file-bug": {
    summary:
      "File a bug work item (--title <text> [--parent <id>] [--related <id>] [--description <text>])",
    run: ({ flags }) =>
      actionCreateWorkItem({ flags, actor: "dev", forcedKind: "bug" }),
  },
  "update-wiki": {
    summary: "Record updated project wiki bundle CID ([--summary <text>])",
    run: ({ flags }) => actionUpdateWiki({ flags, actor: "dev" }),
  },
  "show-work-item": {
    summary:
      "Show detailed Consensus Tower state for a work item (--work-item <id>)",
    run: ({ flags }) => actionShowWorkItem({ flags }),
  },
  "list-work-items": {
    summary:
      "List work items ([--kind feature|task|bug] [--parent <id>] [--incomplete])",
    run: ({ flags }) => actionListWorkItems({ flags }),
  },
};

await runRoleCli({
  roleName: "dev",
  description:
    "Developer (engineering implementation, automated tests & deployment)",
  commands,
  argv: process.argv.slice(2),
});
