import { evaluateTask } from "./dual-loop.mjs";

export function resolveGateScope(adapter, maxRejections, runner) {
  const running = runner?.status === "running" && runner.diagnostic === null;
  const scopedAdapter = adapter ?? (running ? runner.adapter : null);
  const runnerThreshold =
    running && scopedAdapter === runner.adapter ? runner.maxRejections : null;
  return {
    adapter: scopedAdapter ?? null,
    modelChecks: scopedAdapter == null ? "unknown" : "evaluated",
    maxRejections: maxRejections ?? runnerThreshold ?? 3,
    maxRejectionsSource:
      maxRejections != null
        ? "explicit"
        : runnerThreshold != null
          ? "runner"
          : "default",
  };
}

export function taskWaitView(raw, task, gateScope) {
  const { blocked, blockers, gates, dependencies } = evaluateTask(
    raw,
    task,
    gateScope,
  );
  return {
    status: task.status,
    waitModel: raw.waitModel,
    parentId: task.parentId ?? null,
    dependsOn: task.dependsOn,
    blocked,
    blockers,
    gates,
    dependencies,
    gateScope,
  };
}

export function workerTaskWaitView(raw, task, gateScope) {
  const view = taskWaitView(raw, task, gateScope);
  const safe = (gate) => {
    const visible = { ...gate };
    delete visible.message;
    return visible;
  };
  return {
    ...view,
    blockers: view.blockers.map(safe),
    gates: view.gates.map(safe),
  };
}
