import { createHash, createPublicKey, verify } from "node:crypto";
import { assertObjectCid } from "./ipab-store.mjs";
import {
  canonicalJson,
  checkDigest,
  checkError,
  parseCheckJson,
  shape,
} from "./check-json.mjs";

const MAX_PAGE_BYTES = 1024 * 1024;
const same = (a, b) => canonicalJson(a) === canonicalJson(b);
const digestToken = (token) =>
  createHash("sha256").update(token, "ascii").digest("hex");
const u64 = (value) =>
  typeof value === "string" &&
  /^(?:0|[1-9][0-9]{0,19})$/u.test(value) &&
  BigInt(value) <= 18446744073709551615n;
const tokenString = (value) =>
  typeof value === "string" &&
  value.length > 0 &&
  /^[a-zA-Z0-9_-]+$/u.test(value);
function decode(value, limit) {
  if (!tokenString(value) || value.length > Math.ceil((limit * 4) / 3))
    throw checkError("CHECK_TRUST_SIGNATURE");
  const bytes = Buffer.from(value, "base64url");
  if (bytes.toString("base64url") !== value)
    throw checkError("CHECK_TRUST_SIGNATURE");
  return bytes;
}

function publicKeyId(key) {
  if (
    !shape(key, ["crv", "kty", "x"]) ||
    key.crv !== "Ed25519" ||
    key.kty !== "OKP" ||
    decode(key.x, 32).length !== 32
  )
    throw checkError("CHECK_TRUST_KEY");
  return createHash("sha256").update(canonicalJson(key)).digest("base64url");
}

function signed(token, key, typ) {
  if (typeof token !== "string" || token.length > MAX_PAGE_BYTES)
    throw checkError("CHECK_TRUST_SIGNATURE");
  const parts = token.split(".");
  if (parts.length !== 3) throw checkError("CHECK_TRUST_SIGNATURE");
  const [h, p, s] = parts;
  const header = parseCheckJson(decode(h, 512), 512);
  if (!same(header, { alg: "EdDSA", typ, kid: publicKeyId(key) }))
    throw checkError("CHECK_TRUST_SIGNATURE");
  const signature = decode(s, 64);
  if (
    signature.length !== 64 ||
    !verify(
      null,
      Buffer.from(`${h}.${p}`, "ascii"),
      createPublicKey({ key, format: "jwk" }),
      signature,
    )
  )
    throw checkError("CHECK_TRUST_SIGNATURE");
  return parseCheckJson(decode(p, 64 * 1024), 64 * 1024);
}

export async function readTrustPages(list, cid, signal) {
  let after = null;
  let version;
  let size = 0;
  const cursors = new Set();
  const records = new Set();
  for (let i = 0; i < 64; i++) {
    signal?.throwIfAborted();
    const page = await list({ cid, scope: null, limit: 1, after }, signal);
    if (
      !shape(page, ["epoch", "revision", "next", "records"]) ||
      !u64(page.epoch) ||
      !u64(page.revision) ||
      !Array.isArray(page.records) ||
      (page.next !== null &&
        (!tokenString(page.next) || page.next.length > 256))
    )
      throw checkError("CHECK_TRUST_PAGE");
    size += Buffer.byteLength(canonicalJson(page));
    if (size > MAX_PAGE_BYTES) throw checkError("CHECK_TRUST_PAGE_LIMIT");
    const current = { epoch: page.epoch, revision: page.revision };
    if (version && !same(version, current))
      throw checkError("CHECK_TRUST_PAGE_DRIFT");
    version = current;
    if (!page.records.length && (after !== null || page.next !== null))
      throw checkError("CHECK_TRUST_PAGE");
    for (const token of page.records) {
      if (typeof token !== "string" || records.has(token))
        throw checkError("CHECK_TRUST_PAGE");
      records.add(token);
    }
    if (page.next === null) return { ...version, records: [...records].sort() };
    if (cursors.has(page.next) || (after !== null && page.next <= after))
      throw checkError("CHECK_TRUST_CURSOR");
    cursors.add(page.next);
    after = page.next;
  }
  throw checkError("CHECK_TRUST_PAGE_LIMIT");
}

export function createTrustObserver(reader, coldKey) {
  const root = publicKeyId(coldKey);
  async function readHost(signal) {
    const status = await reader.status(signal);
    if (
      status.trustUnavailable !== false ||
      status.watchdog?.state !== "healthy" ||
      typeof status.deviceId !== "string" ||
      !status.deviceId
    )
      throw checkError("CHECK_TRUST_HOST");
    const authority = await reader.inspect(signal);
    if (
      authority.root !== root ||
      !u64(authority.epoch) ||
      !u64(authority.generation)
    )
      throw checkError("CHECK_TRUST_ROOT");
    const roster = signed(authority.roster, coldKey, "ipab-roster-v1+jws");
    if (
      !shape(roster, ["root", "epoch", "generation", "members"]) ||
      roster.root !== root ||
      roster.epoch !== authority.epoch ||
      roster.generation !== authority.generation ||
      !Array.isArray(roster.members) ||
      roster.members.length !== 1 ||
      !shape(roster.members[0], ["deviceId", "key"]) ||
      roster.members[0].deviceId !== status.deviceId
    )
      throw checkError("CHECK_TRUST_ROSTER");
    const { deviceId, key } = roster.members[0];
    return {
      host: {
        root,
        epoch: roster.epoch,
        generation: roster.generation,
        rosterDigest: digestToken(authority.roster),
        deviceId,
        memberKeyId: publicKeyId(key),
      },
      key,
    };
  }
  return async function observe(cid, signal) {
    assertObjectCid(cid);
    const first = await readHost(signal);
    const l0 = await readTrustPages(reader.list, cid, signal);
    const e0 = await reader.evaluate(cid, signal);
    const l1 = await readTrustPages(reader.list, cid, signal);
    const e1 = await reader.evaluate(cid, signal);
    const l2 = await readTrustPages(reader.list, cid, signal);
    const last = await readHost(signal);
    signal?.throwIfAborted();
    if (
      !same(first, last) ||
      !same(l0, l1) ||
      !same(l1, l2) ||
      !same(e0, e1) ||
      e0.epoch !== first.host.epoch ||
      e0.epoch !== l0.epoch
    )
      throw checkError("CHECK_TRUST_DRIFT");
    if (!shape(e0, ["trusted", "epoch", "barrier"]) || !tokenString(e0.barrier))
      throw checkError("CHECK_TRUST_VERDICT");
    if (e0.trusted !== true) throw checkError("CHECK_TRUST_DENIED");
    const counters = new Set();
    let max;
    for (const token of l0.records) {
      const decision = signed(token, first.key, "ipab-decision-v1+jws");
      if (
        !shape(
          decision,
          ["root", "epoch", "appCid", "deviceId", "action", "counter"],
          ["barrier"],
        ) ||
        decision.root !== root ||
        decision.epoch !== e0.epoch ||
        decision.appCid !== cid ||
        decision.deviceId !== null ||
        !["approve", "revoke"].includes(decision.action) ||
        (decision.action === "approve" && !tokenString(decision.barrier)) ||
        !u64(decision.counter) ||
        counters.has(decision.counter)
      )
        throw checkError("CHECK_TRUST_DECISION");
      counters.add(decision.counter);
      if (!max || BigInt(max.counter) < BigInt(decision.counter))
        max = { ...decision, digest: digestToken(token) };
    }
    if (max?.action !== "approve" || max.barrier !== e0.barrier)
      throw checkError("CHECK_TRUST_EVIDENCE");
    return {
      v: 1,
      cid,
      scope: null,
      host: first.host,
      trusted: true,
      barrier: e0.barrier,
      revision: l0.revision,
      recordsDigest: checkDigest(l0.records.map(digestToken).sort()),
      approvalCounter: max.counter,
      approvalDigest: max.digest,
    };
  };
}

export async function recheckTrust(observe, baseline, signal) {
  if (!same(baseline, await observe(baseline.cid, signal)))
    throw checkError("CHECK_TRUST_DRIFT");
}
