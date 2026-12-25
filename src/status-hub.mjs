import { createEventWakeup } from "./event-wakeup.mjs";
import { discoverProjects, sampleStatusProject } from "./status-projects.mjs";

export function createStatusHub(
  projectsDir,
  { watchEvents, sampleRunner, discoveryMs = 2000, heartbeatMs = 15000 } = {},
) {
  const subscribers = new Set();
  const observers = new Map();
  let discoveryTimer;
  let heartbeat;
  let available = true;

  function broadcast(frame) {
    for (const subscriber of subscribers) subscriber.send(frame);
  }
  function emit(type, payload) {
    broadcast(`event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`);
  }
  function projectEvent(slug, state) {
    emit("project", { slug, state });
  }
  function stop() {
    clearInterval(discoveryTimer);
    clearInterval(heartbeat);
    for (const observer of observers.values()) observer.wakeup?.close();
    observers.clear();
    available = true;
  }
  function remove(subscriber) {
    if (subscribers.delete(subscriber) && subscribers.size === 0) stop();
  }

  function add(project, announce, baselineNotices) {
    const { slug, eventsDir } = project;
    const observer = {
      project,
      wakeup: null,
      previous: null,
      unavailable: false,
    };
    observers.set(slug, observer);
    function scan(dirty, initial = false) {
      let next;
      try {
        next = sampleStatusProject(project, observer.previous, {
          dirty: dirty || observer.unavailable,
          sampleRunner,
        });
      } catch {
        if (!observer.unavailable) {
          observer.unavailable = true;
          if (initial && baselineNotices) baselineNotices.push(slug);
          else projectEvent(slug, "unavailable");
        }
        return;
      }
      const previous = observer.previous;
      observer.previous = next;
      if (observer.unavailable) {
        observer.unavailable = false;
        projectEvent(slug, "recovered");
      }
      if (!previous) return;
      for (
        let seq = previous.latestSeq + 1;
        seq <= next.latestSeq && subscribers.size;
        seq++
      ) {
        emit("ledger", { slug, seq });
      }
      if (previous.runnerKey !== next.runnerKey) {
        emit("runner", {
          slug,
          latestSeq: next.latestSeq,
          runner: next.runner,
        });
      }
    }

    if (announce) projectEvent(slug, "added");
    if (!subscribers.size) return;
    scan(true, true);
    if (!subscribers.size) return;
    observer.wakeup = createEventWakeup(
      eventsDir,
      (dirty) => {
        if (observers.get(slug) !== observer) return;
        scan(dirty);
        observer.wakeup.poll();
      },
      watchEvents,
    );
    // Sample again after installing the watch to cover the registration gap.
    observer.wakeup.poll(0);
  }

  function discover(baselineNotices) {
    let projects;
    try {
      projects = discoverProjects(projectsDir);
    } catch {
      if (available) {
        available = false;
        if (!baselineNotices) emit("discovery", { available });
      }
      return;
    }
    if (!available) {
      available = true;
      emit("discovery", { available });
    }
    for (const [slug, observer] of observers) {
      if (
        !projects.has(slug) ||
        (projects.get(slug) &&
          projects.get(slug).identity !== observer.project.identity)
      ) {
        observer.wakeup?.close();
        observers.delete(slug);
        projectEvent(slug, "removed");
      }
    }
    for (const [slug, project] of projects) {
      if (!subscribers.size) break;
      if (project && !project.restoring && !observers.has(slug)) {
        add(project, !baselineNotices, baselineNotices);
      }
    }
  }

  return {
    get size() {
      return subscribers.size;
    },
    knownHead({ slug, identity }) {
      const observer = observers.get(slug);
      if (observer?.project.identity === identity) {
        return observer.previous?.latestSeq;
      }
      return undefined;
    },
    subscribe(subscriber) {
      subscribers.add(subscriber);
      if (subscribers.size === 1) {
        const baselineNotices = [];
        discover(baselineNotices);
        discoveryTimer = setInterval(discover, discoveryMs);
        heartbeat = setInterval(
          () => broadcast(": keepalive\n\n"),
          heartbeatMs,
        );
        subscriber.send(": ready\n\n");
        if (!available) emit("discovery", { available });
        for (const slug of baselineNotices) projectEvent(slug, "unavailable");
      } else {
        subscriber.send(": ready\n\n");
      }
    },
    remove,
    close() {
      for (const subscriber of subscribers) subscriber.end();
      subscribers.clear();
      stop();
    },
  };
}
