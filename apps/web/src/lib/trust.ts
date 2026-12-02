// Loads the public registry and revocation log, verifies every chain link and operator
// signature on this device against the operator key built into the app, and caches the
// result for offline checks (VER-9, REG-5). The verifier never sends a record ID.
import {
  fromBase64url,
  type Head,
  headSigValid,
  type LogEntry,
  registryView,
  replayRegistry,
  replayRevocations,
  type RegistryState,
  revocationView,
  type RevocationState,
  type VerifyContext,
} from "@dokiman/core";

export interface TrustSnapshot {
  ctx: VerifyContext;
  registry: RegistryState;
  revocations: RevocationState;
  registryHead: Head;
  revocationHead: Head;
  registryEntries: LogEntry[];
  revocationEntries: LogEntry[];
  operatorPublicKey: string;
  offline: boolean;
  fetchedAt: string;
  /** Set when the server's log does not verify, or does not extend the cached one (fork). */
  problem?: string;
}

const CACHE_KEY = "dokiman.logs.v1";

let operatorPromise: Promise<string> | undefined;
/** Built in at build time (design 4). Only the dev server falls back to asking the API. */
export function operatorKey(): Promise<string> {
  const built = import.meta.env.VITE_OPERATOR_PUB as string | undefined;
  if (built) return Promise.resolve(built);
  operatorPromise ??= fetch("/api/operator")
    .then((r) => r.json())
    .then((j: { publicKey: string }) => j.publicKey);
  return operatorPromise;
}

interface Cached {
  operator: string;
  fetchedAt: string;
  registry: LogEntry[];
  revocations: LogEntry[];
}

function readCache(): Cached | undefined {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as Cached) : undefined;
  } catch {
    return undefined;
  }
}
function writeCache(c: Cached) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(c));
  } catch {
    /* storage full or blocked: online checks still work */
  }
}

function build(entries: { registry: LogEntry[]; revocations: LogEntry[] }, operator: string, offline: boolean, fetchedAt: string): TrustSnapshot {
  const pub = fromBase64url(operator);
  const reg = replayRegistry(entries.registry, pub);
  if (!reg.ok) throw new Error(`registry seq ${reg.seq}: ${reg.failure}`);
  const rev = replayRevocations(entries.revocations, pub, reg.state);
  if (!rev.ok) throw new Error(`revocations seq ${rev.seq}: ${rev.failure}`);
  return {
    ctx: { registry: registryView(reg.state), revocations: revocationView(rev.state), offline, snapshotAt: fetchedAt },
    registry: reg.state,
    revocations: rev.state,
    registryHead: reg.head,
    revocationHead: rev.head,
    registryEntries: entries.registry,
    revocationEntries: entries.revocations,
    operatorPublicKey: operator,
    offline,
    fetchedAt,
  };
}

/** A new log must start with the cached one, byte for byte (append-only); otherwise it is a fork. */
function extendsCache(cached: LogEntry[], fresh: LogEntry[]): boolean {
  if (fresh.length < cached.length) return false;
  return cached.every((e, i) => JSON.stringify(e) === JSON.stringify(fresh[i]));
}

async function fetchLog(stream: "registry" | "revocations", operator: string) {
  const r = await fetch(`/api/log/${stream}/entries?after=-1`, { cache: "no-store" });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = (await r.json()) as { entries: LogEntry[]; head: Head; sig: string };
  if (!headSigValid(j.head, j.sig, fromBase64url(operator))) throw new Error(`${stream} head signature`);
  return j.entries;
}

export async function loadTrust(): Promise<TrustSnapshot> {
  const operator = await operatorKey();
  const cached = readCache();
  const usable = cached && cached.operator === operator ? cached : undefined;
  try {
    const [registry, revocations] = await Promise.all([fetchLog("registry", operator), fetchLog("revocations", operator)]);
    const fetchedAt = new Date().toISOString();
    if (usable && (!extendsCache(usable.registry, registry) || !extendsCache(usable.revocations, revocations))) {
      // REG-5: keep the old log, warn, verify against the old one.
      const snap = build(usable, operator, true, usable.fetchedAt);
      snap.problem = "FORK";
      return snap;
    }
    const snap = build({ registry, revocations }, operator, false, fetchedAt);
    writeCache({ operator, fetchedAt, registry, revocations });
    return snap;
  } catch (e) {
    if (usable) {
      const snap = build(usable, operator, true, usable.fetchedAt);
      if (e instanceof Error && /signature|seq/.test(e.message)) snap.problem = e.message;
      return snap;
    }
    throw e;
  }
}
