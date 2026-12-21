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
      "Create a temporary draft bundle for test-plan (--work-item <id> [--stage test-plan])",
    run: ({ flags }) =>
      actionPrepareDraft({ flags, actor: "qa", defaultStageId: "test-plan" }),
  },
  "propose-test-plan": {
    summary:
      "Publish test plan bundle 03-test-plan/ (--work-item <id> --from <draftDir> [--summary <text>])",
    run: ({ flags }) =>
      actionProposeStage({ flags, actor: "qa", stageId: "test-plan" }),
  },
  "approve-stage": {
    summary:
      "Approve an assigned stage (e.g. deployment) (--work-item <id> --stage <stage> [--cid <cid>] [--comment <text>])",
    run: ({ flags }) =>
      actionReviewStage({
        flags,
        actor: "qa",
        approverRole: "qa",
        decision: "approved",
      }),
  },
  "reject-stage": {
    summary:
      "Reject an assigned stage with reason (--work-item <id> --stage <stage> --reason <text> [--cid <cid>])",
    run: ({ flags }) =>
      actionReviewStage({
        flags,
        actor: "qa",
        approverRole: "qa",
        decision: "rejected",
      }),
  },
  "file-bug": {
    summary:
      "File a bug work item (--title <text> [--parent <id>] [--related <id>] [--description <text>])",
    run: ({ flags }) =>
      actionCreateWorkItem({ flags, actor: "qa", forcedKind: "bug" }),
  },
  "update-wiki": {
    summary: "Record updated project wiki bundle CID ([--summary <text>])",
    run: ({ flags }) => actionUpdateWiki({ flags, actor: "qa" }),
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
  roleName: "qa",
  description:
    "QA Engineer (test planning, manual verification & deployment sign-off)",
  commands,
  argv: process.argv.slice(2),
});
