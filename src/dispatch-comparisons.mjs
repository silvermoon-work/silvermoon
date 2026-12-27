import {
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  linkSync,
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

const dispatchIdPattern = /^dsp_[a-f0-9-]+$/;

function readLaunch(file) {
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

function readLaunches(ledger, taskId, stageId) {
  const legacyFile = dispatchFile(ledger, taskId, stageId);
  const dir = `${legacyFile}.launches`;
  const legacy = readLaunch(legacyFile);
  const stat = lstatSync(dir, { throwIfNoEntry: false });
  if (stat && !stat.isDirectory())
    throw new Error("Invalid dispatch input receipt directory.");
  const names = stat ? readdirSync(dir) : [];
  const launches = names.flatMap((name) => {
    const id = name.slice(0, -5);
    if (!name.endsWith(".json") || !dispatchIdPattern.test(id)) return [];
    const record = readLaunch(join(dir, name));
    if (
      record?.dispatchId !== id ||
      record.taskId !== taskId ||
      record.stageId !== stageId ||
      !["propose", "review"].includes(record.action) ||
      record.status !== "started" ||
      !Number.isSafeInteger(record.order) ||
      record.order < 1
    )
      throw new Error("Malformed dispatch input receipt.");
    return [record];
  });
  launches.sort((a, b) => a.order - b.order);
  return legacy ? [{ ...legacy, action: "propose" }, ...launches] : launches;
}

export function recordDispatchLaunch(pkt) {
  if (!dispatchIdPattern.test(pkt.dispatchId))
    throw new Error("Invalid dispatch ID for input receipt.");
  const dir = `${dispatchFile(pkt.ledgerDir, pkt.taskId, pkt.stageId)}.launches`;
  const launches = readLaunches(pkt.ledgerDir, pkt.taskId, pkt.stageId);
  const record = {
    dispatchId: pkt.dispatchId,
    taskId: pkt.taskId,
    stageId: pkt.stageId,
    action: pkt.action,
    role: pkt.role,
    status: "started",
    order: (launches.at(-1)?.order ?? 0) + 1,
    watermark: pkt.eventWatermark,
    inputs: pkt.inputs,
  };
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, `${pkt.dispatchId}.json`);
  const temp = `${file}.${pkt.dispatchId}.tmp`;
  try {
    writeFileSync(temp, JSON.stringify(record), {
      flag: "wx",
      mode: 0o600,
      flush: true,
    });
    linkSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
}

export function hasLaterRoleLaunch(ledgerDir, task, role, anchor) {
  return task.tower.stages.some((stage) =>
    readLaunches(ledgerDir, task.id, stage.stageId).some(
      (launch) =>
        launch.dispatchId !== anchor.payload.dispatchId &&
        launch.watermark >= anchor.seq &&
        (launch.role === role || launch.role === undefined),
    ),
  );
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
    const launches = readLaunches(ledger, task.id, stage.stageId).filter(
      (record) => record.action === "propose",
    );
    const submitted = latest?.dispatchId
      ? launches.find((record) => record.dispatchId === latest.dispatchId)
      : null;
    let baseline =
      submitted?.inputs ??
      (latest
        ? historicInputs(history, task.id, latest.upstreamConsensusId)
        : null);
    const currentInputs = JSON.stringify(inputs);
    for (const launch of launches.reverse()) {
      if (launch.watermark < (latest?.seq ?? 0)) break;
      if (JSON.stringify(launch.inputs) !== currentInputs) {
        baseline = launch.inputs;
        break;
      }
      if (launch.prior) {
        baseline = launch.prior;
        break;
      }
    }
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
          await compareIpabObjects(left, right);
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
