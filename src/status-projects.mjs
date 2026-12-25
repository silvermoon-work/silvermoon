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
import { inspectRunner } from "./runner-status.mjs";
import { reduceEvents } from "./tower.mjs";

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
export function discoverProjects(projectsDir) {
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

export function findStatusProject(projectsDir, slug) {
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

export function sampleStatusProject(
  project,
  previous,
  {
    dirty = false,
    minimumSeq = previous?.latestSeq ?? 0,
    sampleRunner = inspectRunner,
  } = {},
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
  let ledger = previous?.ledger;
  let verified = previous?.fingerprint ?? null;
  if (!ledger || dirty || verified !== before) {
    const events = readEvents(path, { readSegment: readCompleteSegment });
    let state = reduceEvents(events);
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
    ledger = { latestSeq: state.latestSeq, runner: state.runner };
    verified = before === fingerprint(project) ? before : null;
  }
  if (ledger.latestSeq < minimumSeq) {
    throw new Error("Ledger head moved backwards.");
  }
  const { status, running, paused, diagnostic, pid, startedAt } = sampleRunner(
    path,
    ledger.runner,
  );
  check();
  checkIdentity();
  return {
    ledger,
    fingerprint: verified,
    latestSeq: ledger.latestSeq,
    runner: { status, running, paused, diagnostic },
    runnerKey: JSON.stringify([
      status,
      running,
      paused,
      diagnostic,
      pid,
      startedAt,
    ]),
  };
}
