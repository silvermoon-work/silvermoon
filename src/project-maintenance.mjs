import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID } from "node:crypto";
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmdirSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

export const RESTORE_MARKER = ".restore-incomplete";
const writers = new AsyncLocalStorage();

function namespace(ledger) {
  const parent = dirname(ledger);
  const name = basename(ledger).normalize("NFC").toLowerCase();
  const key = createHash("sha256").update(name).digest("hex");
  return { parent, prefix: `.silvermoon-${key}-` };
}

function busy() {
  return Object.assign(
    new Error(
      "Project maintenance or writers are active; verify any residual markers before retrying.",
    ),
    {
      code: "LOCK_BUSY",
    },
  );
}

export function ledgerIdentity(path) {
  const stat = lstatSync(path, { bigint: true, throwIfNoEntry: false });
  if (!stat?.isDirectory()) throw busy();
  return `${stat.dev}:${stat.ino}`;
}

export function assertSameLedger(path, identity) {
  if (ledgerIdentity(path) !== identity) throw busy();
}

function assertNoMaintenance(parent, prefix) {
  if (
    lstatSync(join(parent, `${prefix}maintenance`), { throwIfNoEntry: false })
  )
    throw busy();
}

export function guardProjectAccess(ledgerDir) {
  const requested = resolve(ledgerDir);
  const ledger = realpathSync(requested);
  const { parent, prefix } = namespace(ledger);
  const identity = ledgerIdentity(ledger);
  const check = () => {
    const lease = writers.getStore()?.get(ledger);
    if (!lease?.open || lease.identity !== identity)
      assertNoMaintenance(parent, prefix);
    assertSameLedger(ledger, identity);
    if (
      realpathSync(requested) !== ledger ||
      lstatSync(join(ledger, RESTORE_MARKER), { throwIfNoEntry: false })
    )
      throw busy();
  };
  check();
  return { check, ledger, parent, prefix, identity };
}

export async function withProjectWriter(ledgerDir, fn) {
  const { check, ledger, parent, prefix, identity } =
    guardProjectAccess(ledgerDir);
  const active = writers.getStore();
  if (active?.get(ledger)?.open) return fn(check);
  const marker = join(parent, `${prefix}writer-${randomUUID()}`);
  writeFileSync(marker, `${process.pid}\n`, { flag: "wx", mode: 0o600 });
  const lease = { identity, open: true };
  try {
    check();
    return await writers.run(new Map(active).set(ledger, lease), () =>
      fn(check),
    );
  } finally {
    lease.open = false;
    unlinkSync(marker);
  }
}

export async function withProjectMaintenance(ledgerDir, phase, fn) {
  const { parent, prefix } = namespace(resolve(ledgerDir));
  const physical = realpathSync(parent);
  const ledger = join(physical, basename(ledgerDir));
  const gate = join(physical, `${prefix}maintenance`);
  try {
    mkdirSync(gate, { mode: 0o700 });
  } catch (error) {
    if (error.code === "EEXIST") throw busy();
    throw error;
  }
  const record = join(gate, "owner.json");
  let recorded = false;
  try {
    writeFileSync(
      record,
      JSON.stringify({ token: randomUUID(), pid: process.pid, phase }),
      {
        flag: "wx",
        mode: 0o600,
      },
    );
    recorded = true;
    if (
      readdirSync(physical).some((name) => name.startsWith(`${prefix}writer-`))
    )
      throw busy();
    return await fn(ledger, async (write) => {
      const lease = { identity: ledgerIdentity(ledger), open: true };
      try {
        return await writers.run(new Map([[ledger, lease]]), write);
      } finally {
        lease.open = false;
      }
    });
  } finally {
    if (recorded) unlinkSync(record);
    rmdirSync(gate);
  }
}

export async function withProjectInitialization(ledgerDir, fn) {
  const path = resolve(ledgerDir);
  mkdirSync(dirname(path), { recursive: true });
  return withProjectMaintenance(path, "init", async (ledger) => {
    const existing = lstatSync(ledger, { throwIfNoEntry: false });
    if (existing && (!existing.isDirectory() || readdirSync(ledger).length))
      throw Object.assign(
        new Error(
          `Project initialization requires an absent or empty ledger: ${ledger}.`,
        ),
        { code: "LOCK_BUSY" },
      );
    const stage = mkdtempSync(join(dirname(ledger), ".silvermoon-init-"));
    const lease = { identity: ledgerIdentity(stage), open: true };
    try {
      const result = await writers.run(new Map([[stage, lease]]), () =>
        fn(stage),
      );
      if (existing) rmdirSync(ledger);
      else {
        mkdirSync(ledger, { mode: 0o700 });
        rmdirSync(ledger);
      }
      try {
        renameSync(stage, ledger);
      } catch (error) {
        if (existing && !lstatSync(ledger, { throwIfNoEntry: false }))
          mkdirSync(ledger, { mode: existing.mode });
        throw error;
      }
      return { ...result, ledgerDir: path };
    } finally {
      lease.open = false;
      if (lstatSync(stage, { throwIfNoEntry: false }))
        rmSync(stage, { recursive: true });
    }
  });
}

export function projectWriter(fn) {
  return (options) => withProjectWriter(options.ledgerDir, () => fn(options));
}
