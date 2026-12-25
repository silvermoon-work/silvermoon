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
