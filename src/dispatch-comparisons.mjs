import {
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { compareIpabObjects, ipabDiffCommand } from "./ipab-store.mjs";
import { resolveObject } from "./objects.mjs";
import { isStageConsensusValid } from "./tower.mjs";

export function dispatchInputs(task, stageIndex) {
  return task.tower.stages.slice(0, stageIndex).flatMap((stage, i) => {
    if (!isStageConsensusValid(task, i) || stage.skipped) return [];
    const prop = stage.proposals.find(
      ({ proposalId }) => proposalId === stage.currentProposalId,
    );
    return prop
      ? [
          {
            stageId: stage.stageId,
            consensusId: stage.currentConsensusId,
            cid: prop.artifactCid,
          },
        ]
      : [];
  });
}

function dispatchFile(ledger, taskId, stageId) {
  if (!/^[1-9]\d*$/.test(taskId) || !/^[a-z0-9][a-z0-9_-]*$/i.test(stageId))
    throw new Error("Invalid task or stage ID for dispatch input receipt.");
  return join(ledger, ".dispatch-inputs", `${taskId}.${stageId}.json`);
}

function readLaunch(ledger, taskId, stageId) {
  const file = dispatchFile(ledger, taskId, stageId);
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return null;
  if (!stat.isFile() || stat.size > 1024 * 1024)
    throw new Error("Invalid dispatch input receipt.");
  const record = JSON.parse(readFileSync(file, "utf8"));
  if (
    !record ||
    !Number.isSafeInteger(record.watermark) ||
    !Array.isArray(record.inputs)
  )
    throw new Error("Malformed dispatch input receipt.");
  return record;
}

export function recordDispatchLaunch(pkt) {
  if (pkt.action !== "propose") return;
  const file = dispatchFile(pkt.ledgerDir, pkt.taskId, pkt.stageId);
  const old = readLaunch(pkt.ledgerDir, pkt.taskId, pkt.stageId);
  const same = old && JSON.stringify(old.inputs) === JSON.stringify(pkt.inputs);
  const record = {
    dispatchId: pkt.dispatchId,
    watermark: pkt.eventWatermark,
    inputs: pkt.inputs,
    prior: same ? old.prior : (old?.inputs ?? null),
  };
  mkdirSync(join(file, ".."), { recursive: true, mode: 0o700 });
  const temp = `${file}.${pkt.dispatchId}.tmp`;
  try {
    writeFileSync(temp, JSON.stringify(record), {
      flag: "wx",
      mode: 0o600,
      flush: true,
    });
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
}

function historicInputs(history, taskId, consensusId) {
  const inputs = [];
  while (consensusId !== null) {
    const item = history?.get(consensusId);
    if (
      item?.taskId !== taskId ||
      (item.parentConsensusId !== null &&
        (!Number.isSafeInteger(item.parentConsensusId) ||
          item.parentConsensusId >= consensusId))
    )
      return null;
    inputs.push({ stageId: item.stageId, consensusId, cid: item.cid });
    consensusId = item.parentConsensusId;
  }
  return inputs.reverse();
}

function rejectedProposal(stage, candidate, before) {
  if (!candidate) return null;
  const review = stage.reviews
    .filter(
      ({ proposalId, seq }) =>
        proposalId === candidate.proposalId && seq < before,
    )
    .at(-1);
  // Another approver's earlier approval does not supersede a rejection.
  return review?.decision === "rejected" ? review : null;
}

const proposalEndpoint = ({ proposalId, artifactCid: cid }) => ({
  proposalId,
  cid,
});

export function planComparisons(ledger, task, stage, action, inputs, history) {
  const latest = stage.proposals.at(-1);
  const comparisons = [];
  if (action === "propose") {
    const launch = readLaunch(ledger, task.id, stage.stageId);
    const baseline =
      launch && launch.watermark >= (latest?.seq ?? 0)
        ? JSON.stringify(launch.inputs) === JSON.stringify(inputs)
          ? (launch.prior ??
            (latest
              ? historicInputs(history, task.id, latest.upstreamConsensusId)
              : null))
          : launch.inputs
        : latest
          ? historicInputs(history, task.id, latest.upstreamConsensusId)
          : null;
    if (baseline) {
      const old = new Map(baseline.map((item) => [item.stageId, item]));
      const next = new Map(inputs.map((item) => [item.stageId, item]));
      const ordered = new Set([
        ...task.tower.stages.map(({ stageId }) => stageId),
        ...old.keys(),
      ]);
      for (const sourceStageId of ordered) {
        const before = old.get(sourceStageId);
        const after = next.get(sourceStageId);
        if (before?.consensusId === after?.consensusId) continue;
        comparisons.push({
          kind: "upstream",
          sourceStageId,
          old: before,
          new: after,
          status: before && after ? "preview" : "unavailable",
          ...(!(before && after) && {
            diagnostic: "Upstream stage exists on only one side.",
          }),
        });
      }
    } else if (latest) {
      comparisons.push({
        kind: "upstream",
        sourceStageId: stage.stageId,
        status: "unavailable",
        diagnostic: "No recoverable record of the upstream inputs used.",
      });
    }
    const review = rejectedProposal(stage, latest, Infinity);
    if (review)
      comparisons.push({
        kind: "resubmission",
        sourceStageId: stage.stageId,
        old: proposalEndpoint(latest),
        status: "pending",
        reason: review.reason,
      });
  } else {
    const index = stage.proposals.findIndex(
      ({ proposalId }) => proposalId === stage.currentProposalId,
    );
    const current = stage.proposals[index];
    const old = index > 0 ? stage.proposals[index - 1] : null;
    if (current && rejectedProposal(stage, old, current.seq))
      comparisons.push({
        kind: "resubmission",
        sourceStageId: stage.stageId,
        old: proposalEndpoint(old),
        new: proposalEndpoint(current),
        status: "preview",
      });
  }
  if (
    (!comparisons.length && !latest) ||
    (action === "review" && !comparisons.length)
  )
    comparisons.push({
      kind: "resubmission",
      sourceStageId: stage.stageId,
      status: "none",
    });
  return comparisons.map((comparison) => {
    if (comparison.status !== "preview") return comparison;
    try {
      return {
        ...comparison,
        command: ipabDiffCommand(comparison.old.cid, comparison.new.cid),
      };
    } catch (error) {
      return { ...comparison, diagnostic: error.code ?? "IPAB_CONFIG" };
    }
  });
}

export async function executeComparisons(ledger, packets) {
  const pairs = new Map();
  for (const pkt of packets) {
    for (const comparison of pkt.comparisons ?? []) {
      if (comparison.status !== "preview") continue;
      const left = comparison.old.cid;
      const right = comparison.new.cid;
      const key = `${left}:${right}`;
      if (!pairs.has(key)) {
        let result;
        let side = "old";
        try {
          await resolveObject(ledger, left, { fresh: true });
          side = "new";
          if (right !== left)
            await resolveObject(ledger, right, { fresh: true });
          side = "diff";
          if (left !== right) await compareIpabObjects(left, right);
          result = {
            status: left === right ? "unchanged" : "compared",
            diagnostic: undefined,
          };
        } catch (error) {
          result = {
            status: "unavailable",
            diagnostic: `${side}: ${error.details?.reason ?? error.code ?? "OBJECT_INVALID"}`,
          };
        }
        pairs.set(key, result);
      }
      Object.assign(comparison, pairs.get(key));
    }
  }
}
