import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { assertActiveDispatch } from "./active-dispatch.mjs";
import { writeBundleManifest } from "./bundle.mjs";
import { loadCheckBundle } from "./check-bundle.mjs";
import { gateSatisfied, resolveCheckParameters } from "./check-contract.mjs";
import { executeAuthorizedCheck } from "./check-execution.mjs";
import { isCheckCommitSha, sampleCheckFacts } from "./check-facts.mjs";
import {
  canonicalJson,
  checkDigest,
  checkError,
  parseCheckJson,
  shape,
} from "./check-json.mjs";
import { createTrustObserver, recheckTrust } from "./check-trust.mjs";
import { loadLedgerState, readEventsAfter, transact } from "./events.mjs";
import { localIpabTrustReader, verifyIpabRetention } from "./ipab-store.mjs";
import { resolveObject, storeObject } from "./objects.mjs";
import { readRegularFile } from "./read-regular-file.mjs";
import { currentStop, stageBasis } from "./stage-basis.mjs";
import {
  currentStageIndex,
  evaluateDependencies,
  getBlockingChildren,
  getEffectiveWaitStageIndex,
  getIncompleteDependencies,
  getNearestActiveUpstreamConsensusId,
  isTerminalStatus,
} from "./tower.mjs";

export function checkRuntime() {
  const root = process.env.SILVERMOON_CHECK_TRUST_ROOT;
  if (!root || !isAbsolute(root)) throw checkError("CHECK_TRUST_CONFIG");
  const key = parseCheckJson(readRegularFile(root, { limit: 4096 }), 4096);
  const remotes = parseCheckJson(
    process.env.SILVERMOON_CHECK_REMOTES ?? "[]",
    64 * 1024,
  );
  if (
    !Array.isArray(remotes) ||
    remotes.some((remote) => typeof remote !== "string")
  )
    throw checkError("CHECK_REMOTE_CONFIG");
  return { observe: createTrustObserver(localIpabTrustReader(), key), remotes };
}

export async function evaluateCheckInstance({
  ledgerDir,
  runtime,
  instance,
  task,
  stageId,
  artifactCid,
  directory,
  cwd,
  signal,
}) {
  const plan = await loadCheckBundle(instance.cid, { signal });
  const parameter = resolveCheckParameters(
    instance,
    plan.parameter.schema,
    task.params ?? {},
    {
      taskId: task.id,
      stageId,
      proposal: artifactCid,
      workspaceSnapshot: task.workspaceRevision,
    },
  );
  let evidenceDigest;
  let sampledTip;
  const { response, trust } = await executeAuthorizedCheck({
    cid: instance.cid,
    plan,
    observe: runtime.observe,
    signal,
    async sample({ signal, recheck }) {
      let upstreamDirectory;
      if (plan.facts.includes("targetHistory")) {
        const index = task.tower.stages.findIndex(
          (stage) => stage.stageId === stageId,
        );
        const upstream = getNearestActiveUpstreamConsensusId(task, index);
        if (upstream !== null) {
          await recheck();
          const stage = task.tower.stages.find(
            (entry) => entry.currentConsensusId === upstream,
          );
          const proposal = stage.proposals.find(
            ({ proposalId }) => proposalId === stage.currentProposalId,
          );
          upstreamDirectory = await resolveObject(
            ledgerDir,
            proposal.artifactCid,
            { fresh: true, signal },
          );
        }
      }
      const facts = await sampleCheckFacts(plan.facts, {
        proposalDirectory: directory,
        cwd,
        parameter,
        allowedRemotes: runtime.remotes,
        upstreamDirectory,
        signal,
        recheck,
      });
      evidenceDigest = checkDigest(facts);
      if (facts.targetHistory) {
        sampledTip = facts.targetHistory.tip;
        if (!isCheckCommitSha(sampledTip))
          throw checkError("CHECK_FACT_HISTORY");
      }
      return canonicalJson({ version: 1, parameter, facts });
    },
  });
  const result = parseCheckJson(response, 256 * 1024);
  return {
    decision: result === "PASS" ? "PASS" : "FAIL",
    ...(result === "PASS" ? {} : result),
    parameterDigest: checkDigest(parameter),
    evidenceDigest,
    ...(sampledTip === undefined ? {} : { evidence: { sampledTip } }),
    trust,
  };
}

function current(state, packet) {
  const task = state.tasks.get(packet.taskId);
  const idx =
    task?.tower?.stages.findIndex(
      ({ stageId }) => stageId === packet.stageId,
    ) ?? -1;
  const stage = task?.tower?.stages[idx];
  const proposal = stage?.proposals.find(
    ({ proposalId }) => proposalId === packet.expectedProposalId,
  );
  if (
    task?.status !== "active" ||
    idx < 0 ||
    currentStop(state._raw, task, idx) ||
    packet.basisCid !== stageBasis(state._raw, task, idx) ||
    currentStageIndex(task) !== idx ||
    stage.currentProposalId !== packet.expectedProposalId ||
    !proposal?.gatePlan ||
    (packet.contractRevision !== undefined &&
      packet.contractRevision !== stage.contractRevision) ||
    (packet.approvalPolicyRevision !== undefined &&
      packet.approvalPolicyRevision !== stage.approvalPolicyRevision) ||
    (packet.expectedUpstreamConsensusId !== undefined &&
      packet.expectedUpstreamConsensusId !== proposal.upstreamConsensusId) ||
    (packet.checkFinishedSeq !== undefined &&
      packet.checkFinishedSeq !== proposal.check?.finishedSeq) ||
    task.dispatchEpoch !== packet.dispatchEpoch ||
    task.towerRevision !== packet.towerRevision ||
    task.workspaceRevision !== packet.workspaceRevision ||
    (state.waitModel === 2
      ? evaluateDependencies(state._raw, task).some(
          ({ scope, satisfied }) => scope === "current" && !satisfied,
        )
      : getIncompleteDependencies(state, task).length ||
        (getEffectiveWaitStageIndex(task) === idx &&
          getBlockingChildren(state._raw, task.id).some(
            ({ status }) => !isTerminalStatus(status),
          )))
  )
    throw checkError("CHECK_EVENT_FENCE");
  return { task, stage, proposal, idx };
}

function safeCode(error) {
  if (error.code === "IPAB_OPERATION_FAILED") {
    if (error.details?.reason === "TIMEOUT") return "CHECK_IPAB_TIMEOUT";
    return "CHECK_IPAB_UNAVAILABLE";
  }
  return typeof error.code === "string" &&
    /^CHECK_[A-Z0-9_]{1,80}$/u.test(error.code)
    ? error.code
    : error.name === "TimeoutError"
      ? "CHECK_TIMEOUT"
      : "CHECK_ERROR";
}

function identity(task, stage, proposal, attemptId) {
  return {
    taskId: task.id,
    stageId: stage.stageId,
    proposalId: proposal.proposalId,
    basisCid: proposal.basisCid,
    artifactCid: proposal.artifactCid,
    upstreamConsensusId: proposal.upstreamConsensusId,
    contractRevision: proposal.contractRevision,
    approvalPolicyRevision: stage.approvalPolicyRevision,
    workspaceRevision: task.workspaceRevision,
    paramsDigest: proposal.gatePlan.paramsDigest,
    gateDigest: proposal.gatePlan.gateDigest,
    attemptId,
  };
}

async function storeResult(ledgerDir, value, signal) {
  const draft = await mkdtemp(join(tmpdir(), "silvermoon-check-result-"));
  try {
    writeBundleManifest(draft, {
      title: "Check Result",
      entry: "result.json",
      contentType: "application/json",
    });
    await writeFile(join(draft, "result.json"), canonicalJson(value));
    return (await storeObject(ledgerDir, draft, { signal })).cid;
  } finally {
    await rm(draft, { recursive: true, force: true });
  }
}

async function readResults(ledgerDir, task, stage, proposal, signal) {
  const { check, gatePlan } = proposal;
  const expected = identity(task, stage, proposal, check.attemptId);
  const results = [];
  for (const recorded of check.results) {
    signal.throwIfAborted();
    await verifyIpabRetention(recorded.resultCid, { signal });
    const instance = gatePlan.checks[recorded.ordinal];
    const directory = await resolveObject(ledgerDir, recorded.resultCid, {
      fresh: true,
      signal,
    });
    const record = parseCheckJson(
      readRegularFile(join(directory, "result.json"), { limit: 1024 * 1024 }),
      1024 * 1024,
    );
    if (
      record.v !== 1 ||
      canonicalJson(expected) !== canonicalJson(record.identity) ||
      recorded.cid !== record.cid ||
      recorded.key !== record.key ||
      recorded.ordinal !== record.ordinal ||
      canonicalJson(instance.source) !== canonicalJson(record.source) ||
      recorded.decision !== record.decision ||
      (Object.hasOwn(record, "evidence") &&
        (!record.trust ||
          !shape(record.evidence, ["sampledTip"]) ||
          !isCheckCommitSha(record.evidence?.sampledTip))) ||
      (record.trust
        ? record.trust.cid !== instance.cid ||
          record.trust.scope !== null ||
          recorded.trustDigest !== checkDigest(record.trust) ||
          !/^[0-9a-f]{64}$/u.test(record.parameterDigest) ||
          !/^[0-9a-f]{64}$/u.test(record.evidenceDigest)
        : recorded.decision !== "ERROR" || recorded.trustDigest !== null)
    )
      throw checkError("CHECK_RESULT_INTEGRITY");
    results.push(record);
  }
  return results;
}

export async function recheckCheckResults(runtime, results, signal) {
  const trusted = results.filter(({ trust }) => trust);
  if (new Set(trusted.map(({ trust }) => trust.revision)).size > 1)
    throw checkError("CHECK_TRUST_DRIFT");
  for (const { trust } of trusted)
    await recheckTrust(runtime.observe, trust, signal);
}

export async function runCheckJob(ledgerDir, packet, owner) {
  const cancellation = new AbortController();
  const signal = AbortSignal.any([
    AbortSignal.timeout(120_000),
    cancellation.signal,
  ]);
  let initial;
  try {
    initial = current(loadLedgerState(ledgerDir), packet);
  } catch (error) {
    if (error.code === "CHECK_EVENT_FENCE") return { decision: "stale" };
    throw error;
  }
  const previous = initial.proposal.check;
  const attemptId = previous?.attemptId ?? `check_${randomUUID()}`;
  const k = identity(initial.task, initial.stage, initial.proposal, attemptId);
  const write = async (type, extra, deadline = Infinity) => {
    const payload = { ...k, ...extra };
    let commitAfter;
    try {
      await transact(
        ledgerDir,
        (state) => {
          current(state, packet);
          return { events: [{ type, actor: "silvermoon", payload }] };
        },
        {
          beforeCommit({ events }) {
            if (performance.now() >= deadline)
              throw checkError("CHECK_TRUST_OBSERVATION_EXPIRED");
            commitAfter = events[0].seq - 1;
          },
        },
      );
    } catch (error) {
      if (
        commitAfter !== undefined &&
        readEventsAfter(ledgerDir, commitAfter).some(
          (event) =>
            event.type === type &&
            event.actor === "silvermoon" &&
            canonicalJson(event.payload) === canonicalJson(payload),
        )
      )
        return;
      throw error;
    }
  };
  const monitor = setInterval(() => {
    try {
      current(loadLedgerState(ledgerDir), packet);
    } catch (error) {
      cancellation.abort(error);
    }
  }, 1000);
  monitor.unref();
  let reason = null;
  let failedKey;
  let evaluatingKey;
  try {
    if (!previous) await write("check.started", { owner });
    const runtime = checkRuntime();
    const { task, stage, proposal } = initial;
    if (previous && previous.results.length !== proposal.gatePlan.checks.length)
      throw checkError("CHECK_INTERRUPTED");
    if (!previous) {
      const directory = await resolveObject(ledgerDir, proposal.artifactCid, {
        fresh: true,
        signal,
      });
      const baselines = new Map();
      let revision;
      let authorizationLost = false;
      const observe = async (cid, signal) => {
        const baseline = baselines.get(cid);
        try {
          const trust = await runtime.observe(cid, signal);
          if (
            (revision !== undefined && trust.revision !== revision) ||
            (baseline !== undefined && checkDigest(trust) !== baseline)
          )
            throw checkError("CHECK_TRUST_DRIFT");
          revision = trust.revision;
          baselines.set(cid, checkDigest(trust));
          return trust;
        } catch (error) {
          if (baseline !== undefined || error.code !== "CHECK_TRUST_DENIED")
            authorizationLost = true;
          throw error;
        }
      };
      for (const [ordinal, instance] of proposal.gatePlan.checks.entries()) {
        evaluatingKey = instance.key;
        const checkSignal = AbortSignal.any([
          signal,
          AbortSignal.timeout(30_000),
        ]);
        let result;
        try {
          result = await evaluateCheckInstance({
            ledgerDir,
            runtime: { ...runtime, observe },
            instance,
            task,
            stageId: stage.stageId,
            artifactCid: proposal.artifactCid,
            directory,
            cwd: packet.workspace.cwd,
            signal: checkSignal,
          });
        } catch (error) {
          if (error.code === "CHECK_THREAD_RECOVERY") throw error;
          result = { decision: "ERROR", code: safeCode(error) };
        }
        const envelope = {
          v: 1,
          identity: k,
          ordinal,
          key: instance.key,
          cid: instance.cid,
          source: instance.source,
        };
        const record = (resultCid, deadline) =>
          write(
            "check.recorded",
            {
              ordinal,
              key: instance.key,
              cid: instance.cid,
              decision: result.decision,
              resultCid,
              trustDigest: result.trust ? checkDigest(result.trust) : null,
              ...(result.code ? { code: result.code } : {}),
            },
            deadline,
          );
        try {
          const resultCid = await storeResult(
            ledgerDir,
            { ...envelope, ...result },
            result.trust ? checkSignal : signal,
          );
          if (result.trust)
            await recheckTrust(observe, result.trust, checkSignal);
          await record(
            resultCid,
            result.trust ? performance.now() + 2000 : Infinity,
          );
        } catch (error) {
          if (error.code === "CHECK_EVENT_FENCE") throw error;
          if (result.decision === "ERROR") throw error;
          result = { decision: "ERROR", code: safeCode(error) };
          await record(
            await storeResult(ledgerDir, { ...envelope, ...result }, signal),
          );
        }
        if (result.decision === "ERROR" && reason === null) {
          reason = result.code;
          failedKey = instance.key;
        }
        if (authorizationLost) throw checkError(result.code);
      }
      evaluatingKey = undefined;
    }
    const latest = current(loadLedgerState(ledgerDir), packet);
    const verified = await readResults(
      ledgerDir,
      latest.task,
      latest.stage,
      latest.proposal,
      signal,
    );
    await recheckCheckResults(runtime, verified, signal);
    const decision =
      reason || verified.some(({ decision }) => decision === "ERROR")
        ? "ERROR"
        : verified.some(({ decision }) => decision === "FAIL")
          ? "FAIL"
          : "PASS";
    await write(
      "check.finished",
      {
        decision,
        results: latest.proposal.check.results.map(({ seq }) => seq),
        ...(decision === "ERROR"
          ? {
              reason: reason ?? "CHECK_EXECUTION_ERROR",
              ...(failedKey ? { checkKey: failedKey } : {}),
            }
          : {}),
      },
      decision === "ERROR" ? Infinity : performance.now() + 2000,
    );
    return { decision };
  } catch (error) {
    if (error.code === "CHECK_EVENT_FENCE") return { decision: "stale" };
    if (error.code === "CHECK_THREAD_RECOVERY") throw error;
    try {
      const latest = current(loadLedgerState(ledgerDir), packet);
      const records = latest.proposal.check.results;
      const code = safeCode(error);
      await write("check.finished", {
        decision: "ERROR",
        results: records.map(({ seq }) => seq),
        reason: code,
        ...(evaluatingKey ? { checkKey: evaluatingKey } : {}),
      });
      return { decision: "ERROR", code };
    } catch (failure) {
      if (failure.code === "CHECK_EVENT_FENCE") return { decision: "stale" };
      throw failure;
    }
  } finally {
    clearInterval(monitor);
  }
}

export async function authorizeCheckRelease(ledgerDir, packet) {
  const state = loadLedgerState(ledgerDir);
  const task = state.tasks.get(packet.taskId);
  const stage = task?.tower?.stages.find(
    ({ stageId }) => stageId === packet.stageId,
  );
  const proposal = stage?.proposals.find(
    ({ proposalId }) => proposalId === stage.currentProposalId,
  );
  if (!proposal?.gatePlan) return null;
  const initial = current(state, packet);
  if (!gateSatisfied(initial.task, initial.idx, proposal))
    throw checkError("CHECK_GATE_PENDING");
  const signal = AbortSignal.timeout(30_000);
  try {
    const results = await readResults(
      ledgerDir,
      initial.task,
      initial.stage,
      proposal,
      signal,
    );
    await recheckCheckResults(checkRuntime(), results, signal);
    return {
      finishedSeq: proposal.check.finishedSeq,
      basisCid: packet.basisCid,
      dispatchEpoch: initial.task.dispatchEpoch,
      towerRevision: initial.task.towerRevision,
      workspaceRevision: initial.task.workspaceRevision,
      deadline: performance.now() + 2000,
    };
  } catch (error) {
    await transact(ledgerDir, (latest) => {
      const actual = current(latest, packet);
      if (packet.dispatchPreconditions)
        assertActiveDispatch(
          ledgerDir,
          latest,
          actual.task.id,
          packet.dispatchPreconditions,
        );
      if (actual.proposal.check?.finishedSeq !== proposal.check.finishedSeq)
        throw checkError("CHECK_EVENT_FENCE");
      return {
        events: [
          {
            type: "check.authorizationLost",
            actor: "silvermoon",
            payload: {
              ...identity(
                actual.task,
                actual.stage,
                actual.proposal,
                actual.proposal.check.attemptId,
              ),
              finishedSeq: proposal.check.finishedSeq,
              reason: safeCode(error),
            },
          },
        ],
      };
    });
    throw checkError("CHECK_AUTHORIZATION_LOST");
  }
}

export async function checkFailureDetails(ledgerDir, task, stage, proposal) {
  if (proposal?.check?.decision !== "FAIL") return null;
  const results = await readResults(
    ledgerDir,
    task,
    stage,
    proposal,
    AbortSignal.timeout(30_000),
  );
  return results
    .filter(({ decision }) => decision === "FAIL")
    .map(({ key, rules }) => ({ key, rules }));
}
