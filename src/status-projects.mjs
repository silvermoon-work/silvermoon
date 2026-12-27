import { randomUUID } from "node:crypto";
import { lstatSync, readdirSync, realpathSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { assertArchiveSlug } from "./archive-format.mjs";
import { decodeStrictUtf8 } from "./cli-shared.mjs";
import {
  getCurrentSegmentPath,
  getEventsDir,
  listSealedSegments,
  parseJsonl,
  PROJECT_IDENTITY_FILE,
  readEvents,
  validateProjectIdentity,
} from "./events.mjs";
import { guardProjectAccess, RESTORE_MARKER } from "./project-maintenance.mjs";
import { readRegularFile } from "./read-regular-file.mjs";
import { inspectRunnerExecutions } from "./runner-status.mjs";
import { resolveGateScope } from "./task-wait-view.mjs";
import {
  HISTORY_WINDOW,
  projectStatusGates,
  projectStatusTasks,
  replayStatusEvents,
} from "./status-view.mjs";

const MAX_UNOBSERVED_PROJECTS = 128;

function directoryIdentity(path) {
  const stat = lstatSync(path, { bigint: true, throwIfNoEntry: false });
  if (!stat?.isDirectory() || relative(path, realpathSync(path))) return null;
  return `${stat.dev}:${stat.ino}`;
}

function discoverRoot(projectsDir) {
  let parent;
  try {
    parent = realpathSync(dirname(projectsDir));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
  const path = join(parent, basename(projectsDir));
  const identity = directoryIdentity(path);
  if (!identity) {
    if (!lstatSync(path, { throwIfNoEntry: false })) return null;
    throw new Error("Invalid projects directory.");
  }
  const names = readdirSync(path);
  if (directoryIdentity(path) !== identity) {
    throw new Error("Projects directory changed during discovery.");
  }
  return { path, identity, names, configuredParent: dirname(projectsDir) };
}

function candidate(root, slug) {
  const path = join(root.path, slug);
  const ledgerIdentity = directoryIdentity(path);
  if (!ledgerIdentity) return null;
  const eventsDir = getEventsDir(path);
  const eventsIdentity = directoryIdentity(eventsDir);
  if (!eventsIdentity) return null;
  return {
    slug,
    path,
    eventsDir,
    configuredParent: root.configuredParent,
    identity: `${root.identity}/${ledgerIdentity}/${eventsIdentity}`,
    restoring: Boolean(
      lstatSync(join(path, RESTORE_MARKER), { throwIfNoEntry: false }),
    ),
  };
}

// A null entry means a candidate could not be inspected, not that it disappeared.
function discoverProjects(projectsDir) {
  const root = discoverRoot(projectsDir);
  const projects = new Map();
  for (const slug of root?.names.sort() ?? []) {
    try {
      assertArchiveSlug(slug);
    } catch {
      continue;
    }
    try {
      const project = candidate(root, slug);
      if (project) projects.set(slug, project);
    } catch {
      projects.set(slug, null);
    }
  }
  return projects;
}

function findStatusProject(projectsDir, slug) {
  const root = discoverRoot(projectsDir);
  return root?.names.includes(slug) ? candidate(root, slug) : null;
}

function readCompleteSegment(path, current) {
  const bytes = readRegularFile(path, { optional: current });
  if (!bytes?.length) return [];
  const end = bytes.lastIndexOf(10) + 1;
  if (!current && end !== bytes.length)
    throw new Error("Incomplete sealed segment.");
  return parseJsonl(decodeStrictUtf8(bytes.subarray(0, end)), path);
}

function fingerprint({ path, eventsDir }) {
  return JSON.stringify(
    [
      eventsDir,
      getCurrentSegmentPath(path),
      join(path, PROJECT_IDENTITY_FILE),
      ...listSealedSegments(path).map((segment) => segment.path),
    ].map((file) => {
      const stat = lstatSync(file, { bigint: true, throwIfNoEntry: false });
      return [
        basename(file),
        stat &&
          `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`,
      ];
    }),
  );
}

function runnerAdapter({ status, diagnostic, adapter }) {
  return status === "running" &&
    diagnostic === null &&
    typeof adapter === "string" &&
    /^[A-Za-z0-9][A-Za-z0-9._-]*$/.exec(adapter)?.[0] === adapter
    ? adapter
    : null;
}

function sampleStatusProject(
  project,
  previous,
  { dirty, afterSeq, sampleRunner },
) {
  const { path, slug, identity } = project;
  function checkIdentity() {
    const rootPath = dirname(path);
    const rootIdentity = directoryIdentity(rootPath);
    if (
      relative(dirname(rootPath), realpathSync(project.configuredParent)) ||
      !rootIdentity ||
      candidate({ path: rootPath, identity: rootIdentity }, slug)?.identity !==
        identity
    ) {
      throw new Error("Project directory changed while sampling.");
    }
  }
  checkIdentity();
  const { check } = guardProjectAccess(path);
  const before = fingerprint(project);
  let entry = previous;
  let observation;
  let delta;
  if (
    entry &&
    !dirty &&
    entry.fingerprint === before &&
    (afterSeq === undefined || afterSeq >= entry.latestSeq - HISTORY_WINDOW)
  ) {
    observation = sampleRunner(path, entry.pauseState);
    const { runner } = observation;
    if (
      JSON.stringify(entry.gateScope) !==
      JSON.stringify(resolveGateScope(runnerAdapter(runner), null, runner))
    )
      observation = undefined;
  }
  if (!observation) {
    const events = readEvents(path, { readSegment: readCompleteSegment });
    const { raw, completed, summaries, previousDigest, digest } =
      replayStatusEvents(events, previous?.latestSeq);
    let state = raw;
    const bytes = readRegularFile(join(path, PROJECT_IDENTITY_FILE), {
      optional: true,
      limit: 4096,
    });
    if (bytes)
      state = validateProjectIdentity(
        slug,
        state,
        JSON.parse(decodeStrictUtf8(bytes)),
      );
    if (state.project?.slug !== slug)
      throw new Error("Invalid project identity.");
    if (previous && state.latestSeq < previous.latestSeq)
      throw new Error("Ledger head moved backwards.");
    const pauseState = { paused: state.runner.paused };
    observation = sampleRunner(path, pauseState);
    const { runner } = observation;
    const adapter = runnerAdapter(runner);
    const gates = projectStatusGates(
      raw,
      adapter,
      resolveGateScope(adapter, null, runner),
    );
    const projected = projectStatusTasks(raw, completed, gates.gateScope);
    entry = {
      ...projected,
      ...gates,
      waitModel: raw.waitModel,
      gateKey: JSON.stringify([
        gates,
        projected.tasks.map(({ id, dependencies, blockers, gates }) => [
          id,
          dependencies,
          blockers,
          gates,
        ]),
      ]),
      identity,
      latestSeq: state.latestSeq,
      pauseState,
      digest,
      historyId:
        previous && previous.digest === previousDigest
          ? previous.historyId
          : randomUUID(),
      history: summaries.slice(-HISTORY_WINDOW),
      fingerprint: before === fingerprint(project) ? before : null,
    };
    if (afterSeq !== undefined) delta = summaries.slice(afterSeq);
  }
  const { runner, executions, executionKey } = observation;
  const { status, running, paused, diagnostic, pid, startedAt } = runner;
  check();
  checkIdentity();
  return {
    entry,
    delta:
      delta ??
      (afterSeq === undefined
        ? []
        : entry.history.slice(
            Math.max(0, afterSeq - (entry.latestSeq - entry.history.length)),
          )),
    runner: { status, running, paused, diagnostic },
    executions,
    executionKey,
    runnerKey: JSON.stringify([
      status,
      running,
      paused,
      diagnostic,
      pid,
      startedAt,
      entry.gateScope.adapter,
    ]),
  };
}

export function createStatusProjects(projectsDir, sampleRunner) {
  const observe = sampleRunner
    ? (path, pause) => {
        const runner = sampleRunner(path, pause);
        const executions = runner.status === "stopped" ? [] : null;
        return { runner, executions, executionKey: JSON.stringify(executions) };
      }
    : inspectRunnerExecutions;
  const entries = new Map();
  const pinned = new Set();
  function trim() {
    let unpinned = entries.size;
    for (const slug of pinned) if (entries.has(slug)) unpinned--;
    if (unpinned <= MAX_UNOBSERVED_PROJECTS) return;
    for (const slug of entries.keys()) {
      if (pinned.has(slug)) continue;
      entries.delete(slug);
      if (--unpinned <= MAX_UNOBSERVED_PROJECTS) break;
    }
  }
  function forgetChanged(slug, project) {
    if (
      project === undefined ||
      (project && entries.get(slug)?.identity !== project.identity)
    )
      entries.delete(slug);
  }
  return {
    discover() {
      const projects = discoverProjects(projectsDir);
      for (const slug of entries.keys())
        forgetChanged(slug, projects.get(slug));
      return projects;
    },
    find(slug) {
      const project = findStatusProject(projectsDir, slug);
      forgetChanged(slug, project ?? undefined);
      return project;
    },
    sample(project, { dirty = false, afterSeq } = {}) {
      const previous = entries.get(project.slug);
      const sampled = sampleStatusProject(
        project,
        previous?.identity === project.identity ? previous : null,
        { dirty, afterSeq, sampleRunner: observe },
      );
      entries.delete(project.slug);
      entries.set(project.slug, sampled.entry);
      trim();
      return sampled;
    },
    pin(slug) {
      pinned.add(slug);
    },
    unpin(slug) {
      pinned.delete(slug);
      trim();
    },
  };
}
