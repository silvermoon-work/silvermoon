import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadCheckBundle } from "./check-bundle.mjs";
import { effectiveChecks, resolveCheckParameters } from "./check-contract.mjs";
import { readCandidate } from "./check-facts.mjs";
import { canonicalJson, checkDigest, shape } from "./check-json.mjs";
import { checkRuntime } from "./check-lifecycle.mjs";
import { recheckTrust } from "./check-trust.mjs";
import { makeError } from "./errors.mjs";
import { loadLedgerState, transact } from "./events.mjs";
import { publishObjectViews, repairObjectViews } from "./object-views.mjs";
import { resolveObject, withObjectSnapshots } from "./objects.mjs";
import { stageProposalPlan, storeStageProposal } from "./operations.mjs";
import {
  loadProposerBundle,
  resolveProposerParameters,
} from "./proposer-contract.mjs";
import { executeLanding, landingTarget } from "./proposer-landing.mjs";
import {
  assertMechanicalIdentity,
  isMechanicalBlock,
  mechanicalAttempt,
  mechanicalMode,
  validDiagnostic,
} from "./proposer-state.mjs";
import { proposerWriteFence } from "./proposer-write-fence.mjs";
import { inspectRunner } from "./runner-status.mjs";
import { currentStop, stageBasis, stageDirectives } from "./stage-basis.mjs";
import {
  assertStageDependencies,
  currentStageIndex,
  deriveStageStatus,
  getBlockingChildren,
  getEffectiveWaitStageIndex,
  getIncompleteDependencies,
  isTerminalStatus,
} from "./tower.mjs";

const stale = () =>
  makeError("MECHANICAL_STALE", "Mechanical proposer is no longer actionable.");
const authorizationChanged = () =>
  makeError(
    "MECHANICAL_AUTHORIZATION",
    "Mechanical proposer authorization changed.",
  );
const fallback = (code, step, observed = {}) => ({
  outcome: "fallback",
  diagnostic: { code, step, observed },
});
const denied = (code) => ({ outcome: "denied", code });
const systemEvent = (type, payload) => ({ type, actor: "silvermoon", payload });

function assertOwner(ledger, state, owner) {
  const runner = inspectRunner(ledger, state.runner, {
    expectedOwnerToken: owner,
  });
  if (runner.status !== "running" || runner.pid !== process.pid) throw stale();
}

function assertCurrent(ledger, state, packet, owner, attemptSeq) {
  assertOwner(ledger, state, owner);
  const task = state.tasks.get(packet.taskId);
  const index = currentStageIndex(task);
  const stage = task?.tower?.stages[index];
  if (
    state.runner.paused ||
    task?.status !== "active" ||
    stage?.stageId !== packet.stageId ||
    currentStop(state._raw, task, index) ||
    !["pending", "rejected"].includes(deriveStageStatus(task, index)) ||
    (state.waitModel === 1 &&
      (getIncompleteDependencies(state, task).length ||
        (index === getEffectiveWaitStageIndex(task) &&
          getBlockingChildren(state._raw, task.id).some(
            (c) => !isTerminalStatus(c.status),
          ))))
  )
    throw stale();
  assertStageDependencies(state._raw, task, stage.stageId, true);
  const identity = assertMechanicalIdentity(state._raw, task, index, packet);
  const attempt = mechanicalAttempt(task, packet.basisCid);
  const mode = mechanicalMode(task, stage, packet.basisCid);
  if (
    (attemptSeq !== undefined && attempt?.attemptSeq !== attemptSeq) ||
    (attemptSeq === undefined && mode !== packet.mode) ||
    (attemptSeq !== undefined &&
      mode !== (packet.mode === "execute" ? "observe" : packet.mode))
  )
    throw stale();
  return { task, index, stage, identity, attempt };
}

function supersededEvent(state, packet, attemptSeq) {
  const task = state.tasks.get(packet.taskId);
  const attempt = mechanicalAttempt(task, packet.basisCid);
  if (!attempt || attempt.outcome || attempt.attemptSeq !== attemptSeq)
    return null;
  const index = currentStageIndex(task);
  const stage = task.tower?.stages[index];
  if (
    stage?.stageId === packet.stageId &&
    stage.mechanicalCycle?.attemptSeq === attemptSeq &&
    stageBasis(state._raw, task, index) === packet.basisCid
  )
    return null;
  return systemEvent("mechanical.finished", {
    taskId: packet.taskId,
    stageId: packet.stageId,
    basisCid: packet.basisCid,
    attemptSeq,
    outcome: "superseded",
    code: "basis-changed",
  });
}

function validOutput(result) {
  if (
    !shape(result, ["outcome", "files", "summary"]) ||
    typeof result.summary !== "string" ||
    !result.summary.isWellFormed() ||
    !result.summary.trim() ||
    Buffer.byteLength(result.summary) > 1024 ||
    !shape(result.files, ["index.md", "evidence.json"]) ||
    !Object.values(result.files).every(
      (v) => typeof v === "string" && v.isWellFormed() && v.trim(),
    ) ||
    Object.values(result.files).reduce(
      (sum, v) => sum + Buffer.byteLength(v),
      0,
    ) >
      1024 * 1024
  )
    return false;
  return true;
}

async function frozenInput(ledger, initial, bundle, signal) {
  const { task, stage, index, identity } = initial;
  const params = resolveProposerParameters(
    stage.mechanicalProposer,
    bundle,
    task.params ?? {},
  );
  const upstream = task.tower.stages
    .slice(0, index)
    .findLast((entry) => !entry.skipped);
  if (
    stage.mechanicalProposer.bind.candidate.input !== upstream?.stageId ||
    upstream?.stageId !== "implementation" ||
    upstream.currentConsensusId !== identity.upstreamConsensusId
  )
    throw makeError("MECHANICAL_BINDING", "Invalid frozen candidate binding.");
  const proposal = upstream.proposals.find(
    ({ proposalId }) => proposalId === upstream.currentProposalId,
  );
  if (!proposal)
    throw makeError("MECHANICAL_BINDING", "Missing frozen candidate proposal.");
  const directory = await resolveObject(ledger, proposal.artifactCid, {
    fresh: true,
    signal,
  });
  return {
    params,
    candidate: {
      sha: readCandidate(directory),
      stageId: upstream.stageId,
      consensusId: upstream.currentConsensusId,
      artifactCid: proposal.artifactCid,
    },
  };
}

async function matchHistoryChecks(initial, params, candidate, remotes, signal) {
  // The Check still executes independently; this only fences inconsistent targets.
  const { task, index } = initial;
  for (const instance of effectiveChecks(task, index)) {
    const plan = await loadCheckBundle(instance.cid, { signal });
    if (!plan.facts.includes("targetHistory")) continue;
    const bound = resolveCheckParameters(
      instance,
      plan.parameter.schema,
      task.params ?? {},
      {
        taskId: task.id,
        stageId: initial.stage.stageId,
        proposal: candidate.artifactCid,
        workspaceSnapshot: task.workspaceRevision,
      },
    );
    if (
      bound.remote !== params.remote ||
      bound.branch !== params.branch ||
      !remotes.includes(bound.remote) ||
      (bound.sha !== undefined && bound.sha !== candidate.sha)
    )
      throw makeError(
        "MECHANICAL_BINDING",
        "Landing and Check targets differ.",
      );
  }
}

export async function runMechanicalJob(
  ledger,
  packet,
  owner,
  {
    githubToken,
    landing = executeLanding,
    runtimeForChecks = checkRuntime,
  } = {},
) {
  let initial;
  let attemptSeq;
  const read = () => loadLedgerState(ledger);
  const current = (state = read()) =>
    assertCurrent(ledger, state, packet, owner, attemptSeq);
  try {
    if (packet.mode === "execute") {
      const { events, result } = await transact(ledger, (state) => {
        const next = current(state);
        return {
          result: next,
          events: [systemEvent("mechanical.started", next.identity)],
        };
      });
      initial = result;
      attemptSeq = events[0].seq;
    } else {
      initial = current();
      attemptSeq = initial.attempt.attemptSeq;
    }
  } catch (error) {
    if (["MECHANICAL_STALE", "STALE_DISPATCH"].includes(error.code))
      return { decision: "stale" };
    throw error;
  }
  const stop = new AbortController();
  const deadline = AbortSignal.timeout(15 * 60_000);
  const signal = AbortSignal.any([stop.signal, deadline]);
  const monitor = setInterval(() => {
    try {
      current();
    } catch (error) {
      stop.abort(error);
    }
  }, 1000);
  monitor.unref();
  async function abandon() {
    await transact(ledger, (state) => {
      try {
        assertOwner(ledger, state, owner);
      } catch (error) {
        if (error.code === "MECHANICAL_STALE") return {};
        throw error;
      }
      const event = supersededEvent(state, packet, attemptSeq);
      return { events: event ? [event] : [] };
    });
    return { decision: "stale" };
  }
  try {
    let result;
    let target;
    let trust;
    let runtime;
    let input;
    let failureCode = "authorization-denied";
    try {
      runtime = runtimeForChecks();
      trust = await runtime.observe(packet.proposerCid, signal);
      failureCode = "invalid-bundle";
      const bundle = await loadProposerBundle(packet.proposerCid, { signal });
      failureCode = "invalid-binding";
      input = await frozenInput(ledger, initial, bundle, signal);
      await matchHistoryChecks(
        initial,
        input.params,
        input.candidate,
        runtime.remotes,
        signal,
      );
      failureCode = "target-denied";
      target = landingTarget(packet.proposerCid, input.params);
      if (!target) result = denied(failureCode);
    } catch (error) {
      stop.signal.throwIfAborted();
      result = denied(
        typeof error.code === "string" ? failureCode : "mechanical-internal",
      );
    }
    let validatedAt = 0;
    const reauthorize = async (recheckSignal) => {
      current();
      try {
        const latestRuntime = runtimeForChecks();
        if (
          canonicalJson(landingTarget(packet.proposerCid, input.params)) !==
            canonicalJson(target) ||
          canonicalJson(latestRuntime.remotes) !==
            canonicalJson(runtime.remotes)
        )
          throw authorizationChanged();
        await recheckTrust(latestRuntime.observe, trust, recheckSignal);
      } catch {
        throw authorizationChanged();
      }
      current();
      recheckSignal.throwIfAborted();
      validatedAt = performance.now();
    };
    if (!result) {
      try {
        const fence = proposerWriteFence(
          ledger,
          target.remote.replace(/^(https:\/\/github\.com\/.+)\.git$/u, "$1"),
          attemptSeq,
        );
        const recoveredWriteState = fence.observe();
        if (packet.mode === "revalidate") {
          result = fallback("previous-attempt", "recovery");
        } else if (
          stageDirectives(read()._raw, initial.task, initial.stage).some(
            (directive) =>
              directive.role == null ||
              directive.role === initial.stage.proposer,
          )
        ) {
          result = fallback("judgment-required", "directives");
        } else {
          try {
            result = await landing({
              ...input,
              workspace: packet.workspace,
              target,
              signal,
              mode: packet.mode,
              githubToken,
              fence,
              recoveredWriteState:
                packet.mode === "observe" ? recoveredWriteState : "none",
              beforeWrite: async () => {
                if (packet.mode !== "execute") throw authorizationChanged();
                await reauthorize(signal);
              },
            });
          } finally {
            // An unconfirmed write takes precedence over timeout or fallback.
            fence.observe();
          }
        }
      } catch (error) {
        stop.signal.throwIfAborted();
        if (["MECHANICAL_STALE", "STALE_DISPATCH"].includes(error.code))
          throw error;
        result =
          error.code === "MECHANICAL_AUTHORIZATION"
            ? denied("authorization-changed")
            : error.code === "MECHANICAL_WRITE_UNCONFIRMED"
              ? denied("write-unconfirmed")
              : deadline.aborted
                ? fallback("ci-timeout", "checks", { writeState: "unknown" })
                : denied("mechanical-internal");
      }
    }
    const checkedResult =
      result?.outcome === "proposed"
        ? validOutput(result)
        : result?.outcome === "fallback"
          ? shape(result, ["outcome", "diagnostic"]) &&
            validDiagnostic(result.diagnostic)
          : result?.outcome === "denied" &&
            shape(result, ["outcome", "code"]) &&
            isMechanicalBlock(result.code);
    if (!checkedResult)
      result = denied(
        result?.outcome === "proposed"
          ? "mechanical-internal"
          : "invalid-observation",
      );
    if (packet.mode === "observe" && result.outcome === "fallback")
      result = fallback("interrupted", "recovery", result.diagnostic.observed);

    return await withObjectSnapshots(async () => {
      let storedObj;
      if (result.outcome === "proposed") {
        const dir = await mkdtemp(join(tmpdir(), "silvermoon-proposer-"));
        try {
          for (const [file, text] of Object.entries(result.files))
            await writeFile(join(dir, file), text, { flag: "wx" });
          const draft = await storeStageProposal(
            ledger,
            dir,
            packet.taskId,
            packet.stageId,
            initial.stage.label || packet.stageId,
          );
          storedObj = await draft.store({ signal });
        } finally {
          await rm(dir, { recursive: true, force: true });
        }
      }
      if (result.outcome !== "denied") {
        try {
          await reauthorize(
            AbortSignal.any([stop.signal, AbortSignal.timeout(30_000)]),
          );
        } catch (error) {
          if (error.code !== "MECHANICAL_AUTHORIZATION") throw error;
          result = denied("authorization-changed");
        }
      }
      const beforeCommit = () => {
        current();
        if (
          result.outcome !== "denied" &&
          performance.now() - validatedAt >= 5000
        )
          throw authorizationChanged();
      };
      if (result.outcome === "proposed") {
        try {
          await publishObjectViews(
            ledger,
            (state) => {
              const { task, index, identity } = current(state);
              return stageProposalPlan(
                state,
                task,
                index,
                storedObj,
                result.summary,
                "silvermoon",
                {
                  ...identity,
                  source: "mechanical",
                  attemptSeq,
                  authorizationDigest: checkDigest({ trust, target }),
                },
              );
            },
            { beforeCommit },
          );
        } catch (error) {
          const attempt = mechanicalAttempt(
            read().tasks.get(packet.taskId),
            packet.basisCid,
          );
          if (
            attempt?.attemptSeq !== attemptSeq ||
            attempt.outcome !== "proposed"
          )
            throw error;
          await repairObjectViews(ledger);
        }
        return { decision: "proposed" };
      }
      const blocked = result.outcome === "denied";
      await transact(
        ledger,
        (state) => {
          const { identity } = current(state);
          const old =
            packet.mode === "revalidate"
              ? supersededEvent(state, packet, attemptSeq)
              : null;
          const event = systemEvent(
            packet.mode === "revalidate"
              ? "mechanical.revalidated"
              : "mechanical.finished",
            {
              ...identity,
              attemptSeq,
              outcome: blocked ? "blocked" : "fallback",
              code: blocked ? result.code : result.diagnostic.code,
              ...(!blocked && { diagnostic: result.diagnostic }),
            },
          );
          return { events: old ? [old, event] : [event] };
        },
        { beforeCommit },
      );
      return { decision: blocked ? "blocked" : "fallback" };
    });
  } catch (error) {
    if (["MECHANICAL_STALE", "STALE_DISPATCH"].includes(error.code))
      return abandon();
    throw error;
  } finally {
    clearInterval(monitor);
  }
}
