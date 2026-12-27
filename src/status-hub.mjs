import { createEventWakeup } from "./event-wakeup.mjs";

function byTask(executions) {
  const groups = new Map();
  for (const item of executions ?? []) {
    const group = groups.get(item.taskId);
    if (group) group.push(item);
    else groups.set(item.taskId, [item]);
  }
  return groups;
}

export function createStatusHub(
  projectsSource,
  { watchEvents, discoveryMs = 2000, heartbeatMs = 15000 } = {},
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
  function observeExecutions(observer, sample, notify) {
    const { executionKey, executions, entry } = sample;
    const previous = observer.execution;
    observer.execution = { executionKey, executions };
    if (!notify || !previous || previous.executionKey === executionKey) return;
    const before = byTask(previous.executions);
    const after = byTask(executions);
    const ids = [...new Set([...before.keys(), ...after.keys()])].sort();
    const changed = ids.filter(
      (id) => JSON.stringify(before.get(id)) !== JSON.stringify(after.get(id)),
    );
    const { historyId, latestSeq } = entry;
    const payload = {
      slug: observer.project.slug,
      historyId,
      latestSeq,
      taskIds: changed.length ? changed : ids,
      known: executions !== null,
    };
    const frame = `event: execution\ndata: ${JSON.stringify(payload)}\n\n`;
    if (Buffer.byteLength(frame) <= 8192) broadcast(frame);
    else emit("execution", { ...payload, taskIds: null });
  }
  function projectEvent(slug, state) {
    emit("project", { slug, state });
  }
  function stop() {
    clearInterval(discoveryTimer);
    clearInterval(heartbeat);
    for (const [slug, observer] of observers) {
      observer.wakeup?.close();
      projectsSource.unpin(slug);
    }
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
    projectsSource.pin(slug);
    function unavailable(initial) {
      if (observer.unavailable) return;
      observer.unavailable = true;
      if (initial && baselineNotices) baselineNotices.push(slug);
      else projectEvent(slug, "unavailable");
    }
    observer.unavailableNotice = unavailable;
    function scan(dirty, initial = false) {
      if (observer.discoveryFailed) return;
      let next;
      const previous = observer.previous;
      try {
        next = projectsSource.sample(project, {
          dirty: dirty || observer.unavailable,
          afterSeq: previous?.latestSeq,
        });
      } catch {
        unavailable(initial);
        return;
      }
      const { entry, delta, runnerKey, runner } = next;
      const { historyId, latestSeq, gateKey } = entry;
      observer.previous = { historyId, latestSeq, runnerKey, gateKey };
      const sameHistory = previous?.historyId === historyId;
      observeExecutions(
        observer,
        next,
        available && sameHistory && !observer.unavailable,
      );
      if (previous && previous.historyId !== historyId) {
        observer.unavailable = false;
        projectEvent(slug, "removed");
        projectEvent(slug, "added");
        return;
      }
      if (observer.unavailable) {
        observer.unavailable = false;
        projectEvent(slug, "recovered");
      }
      if (!previous) return;
      for (const event of delta) {
        if (!subscribers.size) break;
        emit("ledger", { slug, seq: event.seq, historyId, event });
      }
      if (previous.runnerKey !== runnerKey) {
        emit("runner", { slug, latestSeq, runner });
      }
      if (previous.gateKey !== gateKey)
        emit("gates", { slug, historyId, latestSeq });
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
      projects = projectsSource.discover();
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
      const candidate = projects.get(slug);
      if (
        !projects.has(slug) ||
        (candidate && candidate.identity !== observer.project.identity)
      ) {
        observer.wakeup?.close();
        observers.delete(slug);
        projectsSource.unpin(slug);
        projectEvent(slug, "removed");
      } else {
        observer.discoveryFailed = candidate === null;
        if (observer.discoveryFailed) observer.unavailableNotice();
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
    observeStatus(slug, sample) {
      const observer = observers.get(slug);
      if (
        available &&
        observer &&
        !observer.unavailable &&
        !observer.discoveryFailed &&
        observer.project.identity === sample.entry.identity &&
        observer.previous?.historyId === sample.entry.historyId
      )
        observeExecutions(observer, sample, true);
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
