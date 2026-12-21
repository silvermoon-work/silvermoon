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
      "Create a temporary draft bundle for requirements or acceptance (--work-item <id> --stage requirements|acceptance)",
    run: ({ flags }) => actionPrepareDraft({ flags, actor: "pm" }),
  },
  "propose-requirements": {
    summary:
      "Publish requirements bundle 01-requirements/ (--work-item <id> --from <draftDir> [--summary <text>])",
    run: ({ flags }) =>
      actionProposeStage({ flags, actor: "pm", stageId: "requirements" }),
  },
  "propose-acceptance": {
    summary:
      "Publish acceptance bundle 06-acceptance/ (--work-item <id> --from <draftDir> [--summary <text>])",
    run: ({ flags }) =>
      actionProposeStage({ flags, actor: "pm", stageId: "acceptance" }),
  },
  "approve-stage": {
    summary:
      "Approve an assigned stage (e.g. test-plan) (--work-item <id> --stage <stage> [--cid <cid>] [--comment <text>])",
    run: ({ flags }) =>
      actionReviewStage({
        flags,
        actor: "pm",
        approverRole: "pm",
        decision: "approved",
      }),
  },
  "reject-stage": {
    summary:
      "Reject an assigned stage with reason (--work-item <id> --stage <stage> --reason <text> [--cid <cid>])",
    run: ({ flags }) =>
      actionReviewStage({
        flags,
        actor: "pm",
        approverRole: "pm",
        decision: "rejected",
      }),
  },
  "file-bug": {
    summary:
      "File a bug work item (--title <text> [--parent <id>] [--related <id>] [--description <text>])",
    run: ({ flags }) =>
      actionCreateWorkItem({ flags, actor: "pm", forcedKind: "bug" }),
  },
  "update-wiki": {
    summary: "Record updated project wiki bundle CID ([--summary <text>])",
    run: ({ flags }) => actionUpdateWiki({ flags, actor: "pm" }),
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
  roleName: "pm",
  description:
    "Product Manager (requirements, test-plan review & acceptance guidance)",
  commands,
  argv: process.argv.slice(2),
});
