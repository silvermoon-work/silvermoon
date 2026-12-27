import { readRegularFile } from "./read-regular-file.mjs";
import { loadCheckBundle } from "./check-bundle.mjs";
import { executeAuthorizedCheck } from "./check-execution.mjs";
import { assertObjectCid, localIpabTrustReader } from "./ipab-store.mjs";
import { createTrustObserver } from "./check-trust.mjs";
import { parseCheckJson, canonicalJson, checkError } from "./check-json.mjs";
import { isAbsolute } from "node:path";

try {
  if (
    process.argv.length !== 3 ||
    !process.env.SILVERMOON_CHECK_TRUST_ROOT ||
    !isAbsolute(process.env.SILVERMOON_CHECK_TRUST_ROOT)
  )
    throw checkError("CHECK_TRUST_CONFIG");
  const cid = assertObjectCid(process.argv[2]);
  const rootKey = parseCheckJson(
    readRegularFile(process.env.SILVERMOON_CHECK_TRUST_ROOT, { limit: 4096 }),
    4096,
  );
  const signal = AbortSignal.timeout(30_000);
  const plan = await loadCheckBundle(cid, { signal });
  const reader = localIpabTrustReader();
  const { response } = await executeAuthorizedCheck({
    cid,
    plan,
    signal,
    observe: createTrustObserver(reader, rootKey),
    async sample({ signal }) {
      const chunks = [];
      const max = 1088 * 1024;
      let total = 0;
      const abort = () => process.stdin.destroy(signal.reason);
      signal.throwIfAborted();
      signal.addEventListener("abort", abort, { once: true });
      try {
        for await (const chunk of process.stdin) {
          total += chunk.length;
          if (total > max) throw checkError("CHECK_JSON_LIMIT");
          chunks.push(chunk);
        }
      } finally {
        signal.removeEventListener("abort", abort);
      }
      return canonicalJson(parseCheckJson(Buffer.concat(chunks), max));
    },
  });
  process.stdout.write(`${response}\n`);
} catch (error) {
  const code =
    typeof error.code === "string" &&
    /^CHECK_[A-Z0-9_]{1,80}$/u.test(error.code)
      ? error.code
      : error.name === "TimeoutError"
        ? "CHECK_TIMEOUT"
        : "CHECK_ERROR";
  process.stderr.write(`${code}\n`);
  process.exitCode = 1;
}
