import { MessageChannel, Worker } from "node:worker_threads";
import {
  canonicalJson,
  checkError,
  parseCheckJson,
  shape,
} from "./check-json.mjs";
import { compileCheckPlan, validateCheckResult } from "./check-plan.mjs";
import { recheckTrust } from "./check-trust.mjs";

const WORKER = new URL("../lib/check-worker.mjs", import.meta.url);
const RESPONSE_LIMIT = 256 * 1024;
export const startCheckThread = (data, transferList) =>
  new Worker(WORKER, {
    workerData: data,
    transferList,
    env: {},
    execArgv: [],
    argv: [],
    stdout: true,
    stderr: true,
    resourceLimits: {
      maxOldGenerationSizeMb: 64,
      maxYoungGenerationSizeMb: 16,
      stackSizeMb: 4,
    },
  });

function watchThread(worker, port, signal) {
  let fail;
  const failed = new Promise((_, reject) => {
    fail = reject;
  });
  // Attach before any awaited authorization callback can reject.
  void failed.catch(() => {});
  const reject = (code) => fail(checkError(code));
  let json;
  // The private port can deliver before "online" or after threadId is cleared.
  const id = worker.threadId;
  const exited = new Promise((resolve) => worker.once("exit", resolve));
  const portClosed = new Promise((resolve) => port.once("close", resolve));
  const drains = [worker.stdout, worker.stderr].map(
    (stream) =>
      new Promise((resolve) => {
        stream.once("data", () => reject("CHECK_THREAD_OUTPUT"));
        stream.once("end", resolve);
        stream.once("error", () => reject("CHECK_THREAD_OUTPUT"));
        stream.resume();
      }),
  );
  port.on("message", (message) => {
    if (
      json !== undefined ||
      !shape(message, ["json", "pid", "threadId", "isolated"]) ||
      message.isolated !== true ||
      typeof message.json !== "string" ||
      Buffer.byteLength(message.json) > RESPONSE_LIMIT ||
      message.pid !== process.pid ||
      message.threadId !== id ||
      id <= 0
    ) {
      reject("CHECK_THREAD_FRAME");
      return;
    }
    json = message.json;
  });
  port.once("messageerror", () => reject("CHECK_THREAD_FRAME"));
  worker.once("error", () => reject("CHECK_THREAD_CRASH"));
  worker.once("message", () => reject("CHECK_THREAD_FRAME"));
  const abort = () => fail(signal.reason);
  if (signal.aborted) abort();
  else signal.addEventListener("abort", abort, { once: true });
  return {
    async respond(send) {
      await Promise.race([failed, send()]);
      const code = await Promise.race([failed, exited]);
      if (code !== 0) throw checkError("CHECK_THREAD_EXIT");
      await Promise.race([failed, Promise.all(drains)]);
      // Worker exit and the final events on a transferred port are independent.
      await Promise.race([failed, portClosed]);
      if (json === undefined) throw checkError("CHECK_THREAD_EXIT");
      signal.throwIfAborted();
      return json;
    },
    async cleanup() {
      signal.removeEventListener("abort", abort);
      port.close();
      let timer;
      try {
        await Promise.race([
          Promise.all([worker.terminate(), exited]),
          new Promise((_, reject) => {
            timer = setTimeout(
              () => reject(checkError("CHECK_THREAD_RECOVERY")),
              5000,
            );
          }),
        ]);
      } catch {
        throw Object.assign(checkError("CHECK_THREAD_RECOVERY"), {
          whenThreadExits: exited,
        });
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

export async function runCheckThread(
  plan,
  frame,
  {
    start = startCheckThread,
    beforeSend = async () => {},
    signal = AbortSignal.timeout(30_000),
  } = {},
) {
  const check = compileCheckPlan(plan);
  if (typeof frame !== "string" || Buffer.byteLength(frame) > 1088 * 1024)
    throw checkError("CHECK_INPUT_INVALID");
  signal.throwIfAborted();
  const { port1, port2 } = new MessageChannel();
  const sendingCancellation = new AbortController();
  const sendSignal = AbortSignal.any([signal, sendingCancellation.signal]);
  let handle;
  let sending;
  const send = async () => {
    await beforeSend(sendSignal);
    sendSignal.throwIfAborted();
    port1.postMessage(frame);
  };
  try {
    const worker = start({ plan: canonicalJson(plan), port: port2 }, [port2]);
    handle = watchThread(worker, port1, signal);
    const response = await handle.respond(() => {
      sending = send();
      return sending;
    });
    const result = parseCheckJson(response, RESPONSE_LIMIT);
    validateCheckResult(check, result);
    return canonicalJson(result);
  } finally {
    sendingCancellation.abort();
    if (handle) {
      try {
        await handle.cleanup();
      } finally {
        // The response race may have settled before the pre-send Trust read.
        await sending?.catch(() => {});
      }
    } else {
      port1.close();
      port2.close();
    }
  }
}

export async function executeAuthorizedCheck({
  cid,
  plan,
  observe,
  sample,
  start,
  signal: externalSignal,
}) {
  const deadline = AbortSignal.timeout(30_000);
  const signal = externalSignal
    ? AbortSignal.any([deadline, externalSignal])
    : deadline;
  const trust = await observe(cid, signal);
  const recheck = () => recheckTrust(observe, trust, signal);
  const frame = await sample({ signal, recheck });
  await recheck();
  const response = await runCheckThread(plan, frame, {
    signal,
    start,
    beforeSend: (sendSignal) => recheckTrust(observe, trust, sendSignal),
  });
  await recheck();
  return { response, trust };
}
