import { ALL_ROLES, SUBAGENT_ROLES } from "./config.mjs";

export const STAGES = [
  {
    id: "requirements",
    label: "需求定义",
    deliverable: "01-requirements",
    proposer: "pm",
    defaultApprovers: ["user"],
    bugApprovers: [],
    bugSkipped: false,
  },
  {
    id: "tech-design",
    label: "技术方案",
    deliverable: "02-tech-design",
    proposer: "arch",
    defaultApprovers: [],
    bugApprovers: [],
    bugSkipped: true,
  },
  {
    id: "test-plan",
    label: "测试计划",
    deliverable: "03-test-plan",
    proposer: "qa",
    defaultApprovers: ["pm"],
    bugApprovers: [],
    bugSkipped: true,
  },
  {
    id: "implementation",
    label: "产品实现",
    deliverable: "04-implementation",
    proposer: "dev",
    defaultApprovers: ["arch"],
    bugApprovers: ["arch"],
    bugSkipped: false,
  },
  {
    id: "deployment",
    label: "部署验证",
    deliverable: "05-deployment",
    proposer: "dev",
    defaultApprovers: ["qa"],
    bugApprovers: ["qa"],
    bugSkipped: false,
  },
  {
    id: "acceptance",
    label: "交付验收",
    deliverable: "06-acceptance",
    proposer: "pm",
    defaultApprovers: ["user"],
    bugApprovers: ["user"],
    bugSkipped: false,
  },
];

export const STAGE_MAP = new Map(STAGES.map((s) => [s.id, s]));
export const VALID_KINDS = ["feature", "task", "bug"];
export const APPROVER_ROLES = ["user", "pm", "arch", "dev", "qa"];
export const SNAPSHOT_SCHEMA_VERSION = 1;

export function formatWorkItemId(num) {
  if (!Number.isInteger(num) || num < 1) {
    throw new Error(`Work item ID must be a positive integer: ${num}`);
  }
  return String(num);
}

export function normalizeWorkItemId(raw) {
  const text = String(raw ?? "").trim();
  if (!/^[1-9]\d*$/.test(text)) {
    throw new Error(
      `Invalid work item ID "${raw}". Expected a positive integer (e.g. 1, 2, 10).`,
    );
  }
  return formatWorkItemId(Number.parseInt(text, 10));
}

export function compareWorkItemIds(a, b) {
  return Number.parseInt(a, 10) - Number.parseInt(b, 10);
}

export function assertValidStage(stageId) {
  const def = STAGE_MAP.get(stageId);
  if (!def) {
    throw new Error(
      `Unknown stage "${stageId}". Valid stages: ${STAGES.map((s) => s.id).join(", ")}`,
    );
  }
  return def;
}

export function assertValidApprovers(approvers) {
  if (!Array.isArray(approvers)) {
    throw new Error("Approvers must be an array of role IDs.");
  }
  const unique = [];
  for (const role of approvers) {
    const normalized = String(role).trim().toLowerCase();
    if (!normalized) continue;
    if (!APPROVER_ROLES.includes(normalized)) {
      throw new Error(
        `Invalid approver role "${role}". Allowed approver roles: ${APPROVER_ROLES.join(", ")}`,
      );
    }
    if (!unique.includes(normalized)) {
      unique.push(normalized);
    }
  }
  return unique;
}

export function defaultTowerConfig(kind = "feature") {
  const isBug = kind === "bug";
  const skipped = new Set();
  const approvers = {};
  for (const stage of STAGES) {
    if (isBug && stage.bugSkipped) {
      skipped.add(stage.id);
    }
    approvers[stage.id] = isBug
      ? [...stage.bugApprovers]
      : [...stage.defaultApprovers];
  }
  return { skippedStages: [...skipped], stageApprovers: approvers };
}

export function createEmptyRawState() {
  return {
    project: {
      slug: null,
      goal: null,
      initializedAt: null,
    },
    roleModels: {},
    wiki: {},
    runner: { paused: false, reason: null, updatedAt: null, seq: 0 },
    directives: [],
    directiveMap: new Map(),
    rawItems: new Map(),
    maxWorkItemNum: 0,
    latestSeq: 0,
    eventCount: 0,
  };
}

export function serializeRawState(rawState) {
  const serializedItems = [];
  for (const item of rawState.rawItems.values()) {
    serializedItems.push({
      id: item.id,
      title: item.title,
      kind: item.kind,
      parentId: item.parentId,
      relatedTo: item.relatedTo,
      repo: item.repo,
      description: item.description,
      createdAt: item.createdAt,
      createdBy: item.createdBy,
      skippedStages: [...item.skippedSet].sort(),
      stageApprovers: item.stageApprovers,
      proposals: item.proposals,
      reviews: item.reviews,
      rejectionCounts: item.rejectionCounts,
      scheduleState: item.scheduleState,
      dependsOn: item.dependsOn,
    });
  }
  return {
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    seq: rawState.latestSeq,
    eventCount: rawState.eventCount,
    project: rawState.project,
    roleModels: rawState.roleModels,
    wiki: rawState.wiki,
    runner: rawState.runner,
    directives: rawState.directives,
    maxWorkItemNum: rawState.maxWorkItemNum,
    rawItems: serializedItems,
  };
}

export function deserializeRawState(snapshot) {
  if (
    !snapshot ||
    typeof snapshot !== "object" ||
    snapshot.schemaVersion !== SNAPSHOT_SCHEMA_VERSION ||
    !Number.isInteger(snapshot.seq) ||
    snapshot.seq < 0
  ) {
    return null;
  }
  const cloned = structuredClone(snapshot);
  const rawState = createEmptyRawState();
  rawState.project = cloned.project || rawState.project;
  rawState.roleModels = cloned.roleModels || {};
  rawState.wiki = cloned.wiki || {};
  rawState.runner = cloned.runner || rawState.runner;
  rawState.directives = Array.isArray(cloned.directives)
    ? cloned.directives
    : [];
  for (const d of rawState.directives) {
    rawState.directiveMap.set(d.seq, d);
  }
  rawState.maxWorkItemNum = Number.isInteger(cloned.maxWorkItemNum)
    ? cloned.maxWorkItemNum
    : 0;
  rawState.latestSeq = cloned.seq;
  rawState.eventCount = Number.isInteger(cloned.eventCount)
    ? cloned.eventCount
    : cloned.seq;
  for (const item of Array.isArray(cloned.rawItems) ? cloned.rawItems : []) {
    rawState.rawItems.set(item.id, {
      ...item,
      repo:
        typeof item.repo === "string" && item.repo.trim()
          ? item.repo.trim()
          : null,
      children: [],
      skippedSet: new Set(
        Array.isArray(item.skippedStages) ? item.skippedStages : [],
      ),
    });
  }
  return rawState;
}

export function applyEventsToRawState(rawState, events) {
  const {
    project,
    roleModels,
    wiki,
    runner,
    directives,
    directiveMap,
    rawItems,
  } = rawState;

  for (const ev of events) {
    if (Number.isInteger(ev.seq) && ev.seq <= rawState.latestSeq) {
      continue;
    }
    if (Number.isInteger(ev.seq) && ev.seq > rawState.latestSeq) {
      rawState.latestSeq = ev.seq;
    }
    rawState.eventCount += 1;

    const p = ev.payload || {};
    switch (ev.type) {
      case "project.initialized": {
        project.slug = p.slug || project.slug;
        project.goal = p.goal || project.goal;
        project.initializedAt = ev.ts;
        break;
      }
      case "role.model.set": {
        if (SUBAGENT_ROLES.includes(p.role)) {
          roleModels[p.role] = {
            model: p.model,
            reason: p.reason || null,
            updatedAt: ev.ts,
            actor: ev.actor,
          };
        }
        break;
      }
      case "wiki.updated": {
        wiki.latest = {
          cid: p.cid,
          summary: p.summary || null,
          updatedAt: ev.ts,
          actor: ev.actor,
        };
        break;
      }
      case "work_item.created": {
        const id = normalizeWorkItemId(p.id);
        const num = Number.parseInt(id, 10);
        if (num > rawState.maxWorkItemNum) rawState.maxWorkItemNum = num;
        const kind = VALID_KINDS.includes(p.kind) ? p.kind : "feature";
        const defaults = defaultTowerConfig(kind);
        const skippedSet = new Set(
          Array.isArray(p.skippedStages)
            ? p.skippedStages
            : defaults.skippedStages,
        );
        const stageApprovers = { ...defaults.stageApprovers };
        if (p.stageApprovers && typeof p.stageApprovers === "object") {
          for (const [stageId, list] of Object.entries(p.stageApprovers)) {
            if (STAGE_MAP.has(stageId)) {
              stageApprovers[stageId] = assertValidApprovers(list);
            }
          }
        }
        rawItems.set(id, {
          id,
          title: p.title,
          kind,
          parentId: p.parentId ? normalizeWorkItemId(p.parentId) : null,
          relatedTo: p.relatedTo ? normalizeWorkItemId(p.relatedTo) : null,
          repo:
            typeof p.repo === "string" && p.repo.trim() ? p.repo.trim() : null,
          description: p.description || "",
          createdAt: ev.ts,
          createdBy: ev.actor,
          children: [],
          skippedSet,
          stageApprovers,
          proposals: {},
          reviews: {}, // stageId -> cid -> approverRole -> { decision, comment/reason, ts, actor }
          rejectionCounts: {},
          scheduleState: p.active === true ? "active" : "backlog",
          dependsOn: Array.isArray(p.dependsOn)
            ? [...new Set(p.dependsOn.map((d) => normalizeWorkItemId(d)))]
            : [],
        });
        break;
      }
      case "work_item.activated": {
        const item = rawItems.get(normalizeWorkItemId(p.id));
        if (!item) break;
        item.scheduleState = "active";
        item.dependsOn = Array.isArray(p.dependsOn)
          ? [...new Set(p.dependsOn.map((d) => normalizeWorkItemId(d)))]
          : [];
        break;
      }
      case "work_item.deactivated": {
        const rootId = normalizeWorkItemId(p.id);
        if (!rawItems.has(rootId)) break;
        // Cascade deactivation to all transitive dependents along dependsOn reverse edges
        const toDeactivate = new Set([rootId]);
        let changed = true;
        while (changed) {
          changed = false;
          for (const [candidateId, candidate] of rawItems.entries()) {
            if (toDeactivate.has(candidateId)) continue;
            if (
              candidate.scheduleState === "active" &&
              candidate.dependsOn.some((dep) => toDeactivate.has(dep))
            ) {
              toDeactivate.add(candidateId);
              changed = true;
            }
          }
        }
        for (const tid of toDeactivate) {
          const t = rawItems.get(tid);
          t.scheduleState = "backlog";
          t.dependsOn = [];
        }
        break;
      }
      case "work_item.repo.set": {
        const item = rawItems.get(normalizeWorkItemId(p.id));
        if (!item) break;
        item.repo =
          typeof p.repo === "string" && p.repo.trim() ? p.repo.trim() : null;
        break;
      }
      case "work_item.tower.configured": {
        const item = rawItems.get(normalizeWorkItemId(p.id));
        if (!item) break;
        if (Array.isArray(p.skippedStages)) {
          item.skippedSet = new Set(
            p.skippedStages.filter((s) => STAGE_MAP.has(s)),
          );
        }
        break;
      }
      case "work_item.stage.approvers.set": {
        const item = rawItems.get(normalizeWorkItemId(p.id));
        if (!item || !STAGE_MAP.has(p.stage)) break;
        item.stageApprovers[p.stage] = assertValidApprovers(p.approvers);
        break;
      }
      case "stage.proposed": {
        const item = rawItems.get(normalizeWorkItemId(p.id));
        if (!item || !STAGE_MAP.has(p.stage)) break;
        item.proposals[p.stage] = {
          cid: p.cid,
          baseCid: p.baseCid ?? null,
          dir: p.dir || STAGE_MAP.get(p.stage).deliverable,
          summary: p.summary || null,
          ts: ev.ts,
          actor: ev.actor,
        };
        break;
      }
      case "stage.approved": {
        const item = rawItems.get(normalizeWorkItemId(p.id));
        if (!item || !STAGE_MAP.has(p.stage)) break;
        const stageReviews = (item.reviews[p.stage] ||= {});
        const cidReviews = (stageReviews[p.cid] ||= {});
        cidReviews[p.approver] = {
          decision: "approved",
          comment: p.comment || null,
          ts: ev.ts,
          actor: ev.actor,
        };
        break;
      }
      case "stage.rejected": {
        const item = rawItems.get(normalizeWorkItemId(p.id));
        if (!item || !STAGE_MAP.has(p.stage)) break;
        const stageReviews = (item.reviews[p.stage] ||= {});
        const cidReviews = (stageReviews[p.cid] ||= {});
        cidReviews[p.approver] = {
          decision: "rejected",
          reason: p.reason || "",
          ts: ev.ts,
          actor: ev.actor,
        };
        item.rejectionCounts[p.stage] =
          (item.rejectionCounts[p.stage] || 0) + 1;
        break;
      }
      case "directive.added": {
        const workItemId = p.workItemId
          ? normalizeWorkItemId(p.workItemId)
          : null;
        const dirId = String(p.id || `dir-${ev.seq}`);
        const entry = {
          seq: ev.seq,
          id: dirId,
          workItemId,
          role: String(p.role || "all").toLowerCase(),
          text: String(p.text || ""),
          ts: ev.ts,
          actor: ev.actor,
          ackedBy: {},
        };
        directives.push(entry);
        directiveMap.set(dirId, entry);
        break;
      }
      case "directive.acked": {
        const role = String(p.role || ev.actor || "").toLowerCase();
        const upToSeq = Number.isInteger(p.upToSeq) ? p.upToSeq : null;
        if (p.directiveId && directiveMap.has(p.directiveId)) {
          directiveMap.get(p.directiveId).ackedBy[role] = {
            seq: ev.seq,
            ts: ev.ts,
            actor: ev.actor,
          };
        } else if (upToSeq !== null) {
          const wi = p.workItemId ? normalizeWorkItemId(p.workItemId) : null;
          for (const d of directives) {
            if (d.seq > upToSeq) continue;
            if (wi && d.workItemId && d.workItemId !== wi) continue;
            if (d.role !== "all" && d.role !== role) continue;
            d.ackedBy[role] = { seq: ev.seq, ts: ev.ts, actor: ev.actor };
          }
        }
        break;
      }
      case "runner.paused": {
        runner.paused = true;
        runner.reason = p.reason || null;
        runner.updatedAt = ev.ts;
        runner.seq = ev.seq;
        break;
      }
      case "runner.resumed": {
        runner.paused = false;
        runner.reason = p.reason || null;
        runner.updatedAt = ev.ts;
        runner.seq = ev.seq;
        break;
      }
      default:
        break;
    }
  }

  return rawState;
}

export function finalizeState(rawState) {
  const { project, roleModels, wiki, runner, directives, rawItems } = rawState;

  // Link children freshly on every evaluation (never persisted in snapshots)
  for (const item of rawItems.values()) {
    item.children = [];
  }
  for (const item of rawItems.values()) {
    if (item.parentId && rawItems.has(item.parentId)) {
      rawItems.get(item.parentId).children.push(item.id);
    }
  }
  for (const item of rawItems.values()) {
    item.children.sort(compareWorkItemIds);
  }

  // Compute tower state bottom-up (children before parents)
  const computed = new Map();
  const visiting = new Set();

  function evaluateWorkItem(id) {
    if (computed.has(id)) return computed.get(id);
    if (visiting.has(id)) {
      throw new Error(
        `Cycle detected in work item parent-child tree involving ${id}.`,
      );
    }
    visiting.add(id);

    const raw = rawItems.get(id);
    const evaluatedChildren = raw.children.map((childId) =>
      evaluateWorkItem(childId),
    );
    const incompleteChildren = evaluatedChildren
      .filter((c) => !c.complete)
      .map((c) => c.id);

    const stages = [];
    let prevActive = null;

    for (const def of STAGES) {
      const skipped = raw.skippedSet.has(def.id);
      const approvers = [...(raw.stageApprovers[def.id] || [])];

      if (skipped) {
        stages.push({
          id: def.id,
          label: def.label,
          deliverable: def.deliverable,
          proposer: def.proposer,
          approvers,
          skipped: true,
          status: "skipped",
          currentCid: null,
          expectedBaseCid: prevActive ? prevActive.currentCid : null,
          proposal: null,
          reviews: {},
          pendingApprovers: [],
          rejections: [],
          blockedByChildren: [],
        });
        continue;
      }

      const expectedBaseCid = prevActive ? prevActive.currentCid : null;
      const prereqApproved = !prevActive || prevActive.status === "approved";
      const proposal = raw.proposals[def.id] || null;

      let status;
      let currentCid = null;
      let activeReviews = {};
      let pendingApprovers = [];
      let rejections = [];
      let blockedByChildren = [];

      if (!proposal) {
        status = "pending";
      } else if (!prereqApproved || proposal.baseCid !== expectedBaseCid) {
        status = "invalidated";
      } else {
        currentCid = proposal.cid;
        const cidReviews =
          (raw.reviews[def.id] && raw.reviews[def.id][proposal.cid]) || {};
        for (const role of approvers) {
          if (cidReviews[role]) {
            activeReviews[role] = cidReviews[role];
          }
        }

        if (def.id === "acceptance" && incompleteChildren.length > 0) {
          status = "blocked";
          blockedByChildren = [...incompleteChildren];
          pendingApprovers = approvers.filter(
            (r) =>
              !activeReviews[r] || activeReviews[r].decision !== "approved",
          );
        } else if (approvers.length === 0) {
          status = "approved";
        } else {
          rejections = approvers
            .filter(
              (r) =>
                activeReviews[r] && activeReviews[r].decision === "rejected",
            )
            .map((r) => ({
              approver: r,
              reason: activeReviews[r].reason,
              ts: activeReviews[r].ts,
            }));
          pendingApprovers = approvers.filter(
            (r) =>
              !activeReviews[r] || activeReviews[r].decision !== "approved",
          );
          if (rejections.length > 0) {
            status = "rejected";
          } else if (pendingApprovers.length === 0) {
            status = "approved";
          } else {
            status = "proposed";
          }
        }
      }

      const stageState = {
        id: def.id,
        label: def.label,
        deliverable: def.deliverable,
        proposer: def.proposer,
        approvers,
        skipped: false,
        status,
        currentCid,
        expectedBaseCid,
        proposal,
        reviews: activeReviews,
        pendingApprovers,
        rejections,
        rejectionCount: raw.rejectionCounts[def.id] || 0,
        blockedByChildren,
      };
      stages.push(stageState);
      prevActive = stageState;
    }

    const activeStages = stages.filter((s) => !s.skipped);
    const topActive =
      activeStages.length > 0 ? activeStages[activeStages.length - 1] : null;
    const complete = Boolean(
      topActive &&
      topActive.status === "approved" &&
      incompleteChildren.length === 0,
    );

    const result = {
      id: raw.id,
      title: raw.title,
      kind: raw.kind,
      parentId: raw.parentId,
      repo: raw.repo,
      relatedTo: raw.relatedTo,
      description: raw.description,
      createdAt: raw.createdAt,
      createdBy: raw.createdBy,
      scheduleState: complete ? "active" : raw.scheduleState,
      dependsOn: [...raw.dependsOn],
      incompleteDeps: [],
      children: [...raw.children],
      incompleteChildren,
      complete,
      stages,
    };

    visiting.delete(id);
    computed.set(id, result);
    return result;
  }

  for (const id of rawItems.keys()) {
    evaluateWorkItem(id);
  }

  // Populate incompleteDeps after all items are evaluated
  for (const item of computed.values()) {
    item.incompleteDeps = item.dependsOn.filter((depId) => {
      const dep = computed.get(depId);
      return !dep || !dep.complete;
    });
  }

  return {
    project,
    roleModels,
    wiki,
    runner,
    directives,
    workItems: computed,
    nextWorkItemId: formatWorkItemId(rawState.maxWorkItemNum + 1),
    eventCount: rawState.eventCount,
    latestSeq: rawState.latestSeq,
  };
}

export function reduceEvents(events, baseSnapshot = null) {
  const rawState =
    (baseSnapshot ? deserializeRawState(baseSnapshot) : null) ||
    createEmptyRawState();
  applyEventsToRawState(rawState, events);
  return finalizeState(rawState);
}

export function getPendingDirectives(state, workItemId, role) {
  const wi = workItemId ? normalizeWorkItemId(workItemId) : null;
  const r = String(role || "").toLowerCase();
  return (state.directives || []).filter((d) => {
    if (wi && d.workItemId && d.workItemId !== wi) return false;
    if (d.role !== "all" && d.role !== r) return false;
    return !d.ackedBy[r];
  });
}

export function getPreviousActiveStage(workItemState, stageId) {
  let prev = null;
  for (const st of workItemState.stages) {
    if (st.id === stageId) return prev;
    if (!st.skipped) prev = st;
  }
  return null;
}

export function isValidRole(role) {
  return ALL_ROLES.includes(role);
}
