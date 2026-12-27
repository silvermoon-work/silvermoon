import { threadId, workerData } from "node:worker_threads";
import { canonicalJson, parseCheckJson } from "./check-json.mjs";
import { compileCheckPlan, interpretCheck } from "./check-plan.mjs";

const { port, plan } = workerData;
const check = compileCheckPlan(parseCheckJson(plan, 1024 * 1024));
port.once("message", (frame) => {
  void respond(frame).catch(() => {
    port.close();
    process.exitCode = 1;
  });
});

async function respond(frame) {
  const input = parseCheckJson(frame, 1088 * 1024);
  const result = canonicalJson(await interpretCheck(check, input));
  port.postMessage({
    pid: process.pid,
    threadId,
    json: result,
    isolated:
      Object.keys(process.env).length === 0 && process.execArgv.length === 0,
  });
  port.close();
}
