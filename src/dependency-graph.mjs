import { makeError } from "./errors.mjs";

export const edgeKey = ({ at, taskId, stageId }) =>
  JSON.stringify([at, taskId, stageId]);

const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export function sortDependencies(edges) {
  return [...edges].sort(
    (a, b) =>
      order(a.at ?? "", b.at ?? "") ||
      a.taskId.length - b.taskId.length ||
      order(a.taskId, b.taskId) ||
      order(a.stageId ?? "", b.stageId ?? ""),
  );
}

export function wholeTaskDependencies(ids = []) {
  return sortDependencies(
    ids.map((taskId) => ({ at: null, taskId, stageId: null })),
  );
}

export function assertMilestoneGraph(tasks) {
  const graph = new Map();
  const stages = new Map();
  let selfReference;
  const entry = (id) => `${id}:I`;
  const finish = (id) => `${id}:F`;
  // Stage identifiers are lowercase; the uppercase sentinel names cannot collide.
  const stage = (id, at) => `${id}:${at}`;
  for (const task of tasks.values()) {
    const active = new Set();
    stages.set(task.id, active);
    let prev = entry(task.id);
    graph.set(prev, []);
    for (const { stageId, skipped } of task.tower?.stages ?? []) {
      if (skipped) continue;
      active.add(stageId);
      const node = stage(task.id, stageId);
      graph.set(node, [prev]);
      prev = node;
    }
    graph.set(finish(task.id), [prev]);
  }
  for (const task of tasks.values()) {
    for (const edge of task.dependencies) {
      const { at, taskId, stageId } = edge;
      if (
        !stages.has(taskId) ||
        (at !== null && !stages.get(task.id).has(at)) ||
        (stageId !== null && !stages.get(taskId).has(stageId))
      ) {
        throw makeError(
          "INVALID_DEPENDENCY",
          `Task ${task.id}${at === null ? "" : `:${at}`} waits for unavailable ${taskId}${stageId === null ? "" : `:${stageId}`}. Remove or retarget the dependency first.`,
          { taskId: task.id, at, target: { taskId, stageId } },
        );
      }
      graph
        .get(at === null ? entry(task.id) : stage(task.id, at))
        .push(stageId === null ? finish(taskId) : stage(taskId, stageId));
      if (task.id === taskId && !selfReference) selfReference = edge;
    }
  }

  const visited = new Set();
  const positions = new Map();
  for (const start of graph.keys()) {
    if (visited.has(start)) continue;
    const path = [];
    const enter = (node) => {
      visited.add(node);
      positions.set(node, path.length);
      path.push({ node, next: graph.get(node).values() });
    };
    enter(start);
    while (path.length) {
      const frame = path.at(-1);
      const next = frame.next.next();
      if (next.done) {
        positions.delete(frame.node);
        path.pop();
      } else if (positions.has(next.value)) {
        const cycle = [
          ...path.slice(positions.get(next.value)).map(({ node }) => node),
          next.value,
        ];
        throw makeError(
          "DEPENDENCY_CYCLE",
          `Dependency cycle detected: ${cycle.join(" -> ")}`,
          { cycle },
        );
      } else if (!visited.has(next.value)) {
        enter(next.value);
      }
    }
  }
  if (selfReference) {
    const { taskId, at, stageId } = selfReference;
    throw makeError(
      "INVALID_DEPENDENCY",
      `Task ${taskId} cannot configure a dependency on another of its own stages.`,
      { taskId, at, target: { taskId, stageId } },
    );
  }
}

/**
 * Joint cycle detection across BOTH `dependsOn` (A waits for B) and `blocksParent` (Parent waits for Child).
 * Returns `{ hasCycle: boolean, cycle: string[] | null }`.
 */
export function detectJointDependencyCycle(tasksIterable) {
  const adj = new Map();
  const nodes = new Set();

  for (const t of tasksIterable) {
    const id = String(t.id);
    nodes.add(id);
    if (!adj.has(id)) adj.set(id, new Set());

    for (const dep of t.dependsOn || []) {
      const depId = String(dep);
      nodes.add(depId);
      if (!adj.has(depId)) adj.set(depId, new Set());
      // t waits for dep
      adj.get(id).add(depId);
    }

    if (t.parentId && t.blocksParent !== false) {
      const pId = String(t.parentId);
      nodes.add(pId);
      if (!adj.has(pId)) adj.set(pId, new Set());
      // parent waits for blocking child
      adj.get(pId).add(id);
    }
  }

  const color = new Map(); // 0=white, 1=gray, 2=black
  const stack = [];

  function dfs(u) {
    color.set(u, 1);
    stack.push(u);
    const neighbors = [...(adj.get(u) || [])].sort();
    for (const v of neighbors) {
      const c = color.get(v) || 0;
      if (c === 1) {
        const idx = stack.indexOf(v);
        return [...stack.slice(idx), v];
      }
      if (c === 0) {
        const found = dfs(v);
        if (found) return found;
      }
    }
    stack.pop();
    color.set(u, 2);
    return null;
  }

  const sortedNodes = [...nodes].sort();
  for (const n of sortedNodes) {
    if ((color.get(n) || 0) === 0) {
      const cycle = dfs(n);
      if (cycle) {
        return { hasCycle: true, cycle };
      }
    }
  }
  return { hasCycle: false, cycle: null };
}
