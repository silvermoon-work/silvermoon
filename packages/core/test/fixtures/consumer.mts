import {
  apply,
  applyBatch,
  initial,
  query,
  decodeState,
  encodeState,
  decodeWrite,
  encodeWrite,
  decodeBatch,
  encodeBatch,
  decodeQuery,
  encodeQuery,
} from "@silvermoon-work/core";
import type {
  Action,
  Answer,
  Batch,
  Query,
  Result,
  State,
  Write,
} from "@silvermoon-work/core";

function unwrap<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r.value;
}
const generation = "00000000-0000-4000-8000-000000000001";
const envelope = {
  actor: { kind: "assistant" },
  expectedGeneration: generation,
} as const;
const action: Action = { type: "task.create", taskId: "example" };
const write: Write = { ...envelope, action };
const batch: Batch = {
  ...envelope,
  actions: [{ type: "task.setTitle", taskId: "example", title: "Example" }],
};
const q = { type: "task", taskId: "example" } satisfies Query;
function smoke(): Answer<typeof q> {
  const starting: State = unwrap(initial(generation));
  const created = apply(
    starting,
    unwrap(decodeWrite(unwrap(encodeWrite(write)))),
  );
  if (!created.ok) throw new Error(created.code);
  const titled = applyBatch(
    created.state,
    unwrap(decodeBatch(unwrap(encodeBatch(batch)))),
  );
  if (!titled.ok) throw new Error(titled.code);
  const restored = unwrap(decodeState(unwrap(encodeState(titled.state))));
  const parsed = unwrap(decodeQuery(unwrap(encodeQuery(q))));
  if (parsed.type !== "task") throw new Error("Wrong query branch.");
  return unwrap(query(restored, parsed));
}
function readonlyContract(state: State) {
  // @ts-expect-error The public snapshot is deeply readonly.
  state.tasks[0]!.title = "oops";
}
void readonlyContract;
const first = JSON.stringify(smoke());
const globals = [
  "process",
  "Date",
  "performance",
  "crypto",
  "fetch",
  "Buffer",
] as const;
const saved = globals.map(
  (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const,
);
const random = Math.random;
try {
  for (const key of globals)
    Object.defineProperty(globalThis, key, {
      configurable: true,
      get() {
        throw new Error(`Unexpected host access: ${key}`);
      },
    });
  Math.random = () => {
    throw new Error("Unexpected random access.");
  };
  if (JSON.stringify(smoke()) !== first)
    throw new Error("Host changed Core output.");
} finally {
  Math.random = random;
  for (const [key, descriptor] of saved) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
}
const hidden = "@silvermoon-work/core/dist/model/rules.js";
try {
  await import(hidden);
  throw new Error("Internal path was exported.");
} catch (error) {
  if (
    !(error instanceof Error) ||
    !("code" in error) ||
    error.code !== "ERR_PACKAGE_PATH_NOT_EXPORTED"
  )
    throw error;
}
console.log(
  "Isolated tarball: declarations, eight codecs, writes, query, host isolation and private exports passed.",
);
