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
      "Create a temporary draft bundle for tech-design (--work-item <id> [--stage tech-design])",
    run: ({ flags }) =>
      actionPrepareDraft({
        flags,
        actor: "arch",
        defaultStageId: "tech-design",
      }),
  },
  "propose-tech-design": {
    summary:
      "Publish technical design bundle 02-tech-design/ (--work-item <id> --from <draftDir> [--summary <text>])",
    run: ({ flags }) =>
      actionProposeStage({ flags, actor: "arch", stageId: "tech-design" }),
  },
  "approve-stage": {
    summary:
      "Approve an assigned stage (e.g. implementation) (--work-item <id> --stage <stage> [--cid <cid>] [--comment <text>])",
    run: ({ flags }) =>
      actionReviewStage({
        flags,
        actor: "arch",
        approverRole: "arch",
        decision: "approved",
      }),
  },
  "reject-stage": {
    summary:
      "Reject an assigned stage with reason (--work-item <id> --stage <stage> --reason <text> [--cid <cid>])",
    run: ({ flags }) =>
      actionReviewStage({
        flags,
        actor: "arch",
        approverRole: "arch",
        decision: "rejected",
      }),
  },
  "file-bug": {
    summary:
      "File a bug work item (--title <text> [--parent <id>] [--related <id>] [--description <text>])",
    run: ({ flags }) =>
      actionCreateWorkItem({ flags, actor: "arch", forcedKind: "bug" }),
  },
  "update-wiki": {
    summary: "Record updated project wiki bundle CID ([--summary <text>])",
    run: ({ flags }) => actionUpdateWiki({ flags, actor: "arch" }),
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
  roleName: "arch",
  description:
    "Architect (technical research, architecture design & code/design reviews)",
  commands,
  argv: process.argv.slice(2),
});
