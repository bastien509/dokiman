// Loads the public Dokiman registry and revocation logs from a registry site and replays them
// with @dokiman/core: every hash link and every operator signature is checked against a PINNED
// operator key before anything is trusted (design.md section 4). Read-only: only GET requests.
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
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

export const DEFAULT_REGISTRY = "https://dokiman.amah.ai";
const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

export interface Trust {
  source: string;
  operatorPublicKey: string;
  /** True when the operator key came from config (env or .secrets/operator.pub), not from the site itself. */
  operatorPinned: boolean;
  fetchedAt: string;
  registry: RegistryState;
  revocations: RevocationState;
  registryHead: Head;
  revocationHead: Head;
  ctx: VerifyContext;
}

export type Fetch = (url: string) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** The operator key to pin: DOKIMAN_OPERATOR_PUB, else the repo's .secrets/operator.pub, else none. */
export function pinnedOperatorKey(): string | undefined {
  const env = process.env.DOKIMAN_OPERATOR_PUB?.trim();
  if (env) return env;
  const file = resolve(repo, ".secrets/operator.pub");
  return existsSync(file) ? readFileSync(file, "utf8").trim() : undefined;
}

export function registryBase(value?: string): string {
  const base = (value ?? process.env.DOKIMAN_REGISTRY_URL ?? DEFAULT_REGISTRY).replace(/\/+$/, "");
  const u = new URL(base);
  const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname);
  if (!(u.protocol === "https:" || (u.protocol === "http:" && loopback)) || (u.pathname !== "/" && u.pathname !== "")) {
    throw new Error("registry must be https://host (or http://localhost) with no path");
  }
  return base;
}

async function getJson(fetchFn: Fetch, url: string): Promise<unknown> {
  const r = await fetchFn(url);
  if (!r.ok) throw new Error(`GET ${url}: HTTP ${r.status}`);
  return r.json();
}

/** Fetch both logs and replay them. Throws with the failing seq and reason if anything does not verify. */
export async function loadTrust(opts: { base?: string; fetch?: Fetch; operatorKey?: string; now?: () => Date } = {}): Promise<Trust> {
  const base = registryBase(opts.base);
  const fetchFn: Fetch = opts.fetch ?? ((u) => fetch(u));
  const pinned = opts.operatorKey ?? pinnedOperatorKey();
  const operator = pinned ?? ((await getJson(fetchFn, `${base}/api/operator`)) as { publicKey: string }).publicKey;
  const opKey = fromBase64url(operator);
  const reg = (await getJson(fetchFn, `${base}/api/log/registry/entries?after=-1`)) as { entries: LogEntry[]; head: Head; sig: string };
  const rev = (await getJson(fetchFn, `${base}/api/log/revocations/entries?after=-1`)) as { entries: LogEntry[]; head: Head; sig: string };
  const r = replayRegistry(reg.entries, opKey);
  if (!r.ok) throw new Error(`registry log does not verify at seq ${r.seq}: ${r.failure} ${r.detail}`);
  if (r.head.hash !== reg.head.hash || !headSigValid(reg.head, reg.sig, opKey)) throw new Error("registry head does not match its entries or its signature");
  const v = replayRevocations(rev.entries, opKey, r.state);
  if (!v.ok) throw new Error(`revocation log does not verify at seq ${v.seq}: ${v.failure} ${v.detail}`);
  if (v.head.hash !== rev.head.hash || !headSigValid(rev.head, rev.sig, opKey)) throw new Error("revocation head does not match its entries or its signature");
  const fetchedAt = (opts.now ?? (() => new Date()))().toISOString().replace(/\.\d{3}Z$/, "Z");
  return {
    source: base,
    operatorPublicKey: operator,
    operatorPinned: pinned !== undefined,
    fetchedAt,
    registry: r.state,
    revocations: v.state,
    registryHead: r.head,
    revocationHead: v.head,
    ctx: { registry: registryView(r.state), revocations: revocationView(v.state), offline: false, snapshotAt: fetchedAt },
  };
}
