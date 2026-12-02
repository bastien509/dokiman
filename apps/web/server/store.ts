// Server storage behind one interface (design 4, 7). Append-only logs: the Store has no
// update or delete for log entries (REG-7). Vaults and shares hold ciphertext only.
import { appendFileSync, closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { LogEntry, Stream, VaultHeader, VaultItem } from "@dokiman/core";

export interface VaultDoc {
  header: VaultHeader;
  /** SHA-256 hex of the vault's auth key; the auth key itself is never stored. */
  authKeyHash: string;
  items: VaultItem[];
  version: number;
  updatedAt: string;
}

export interface ShareDoc {
  iv: string;
  ct: string;
  expiresAt: string;
  /** SHA-256 hex of the delete token. */
  deleteHash: string;
}

export interface Store {
  readLog(stream: Stream): LogEntry[];
  append(stream: Stream, entry: LogEntry): void;
  getVault(id: string): VaultDoc | undefined;
  putVault(id: string, doc: VaultDoc): void;
  getShare(id: string): ShareDoc | undefined;
  putShare(id: string, doc: ShareDoc): void;
  deleteShare(id: string): void;
}

export function memoryStore(): Store {
  const logs: Record<Stream, LogEntry[]> = { registry: [], revocations: [] };
  const vaults = new Map<string, VaultDoc>();
  const shares = new Map<string, ShareDoc>();
  return {
    readLog: (s) => structuredClone(logs[s]),
    append: (s, e) => void logs[s].push(structuredClone(e)),
    getVault: (id) => structuredClone(vaults.get(id)),
    putVault: (id, d) => void vaults.set(id, structuredClone(d)),
    getShare: (id) => structuredClone(shares.get(id)),
    putShare: (id, d) => void shares.set(id, structuredClone(d)),
    deleteShare: (id) => void shares.delete(id),
  };
}

const SAFE_ID = /^[A-Za-z0-9_-]{16,64}$/;

/** Files under `dir` (the ignored var/ folder): <stream>.jsonl, vaults/<id>.json, shares/<id>.json. */
export function fileStore(dir: string): Store {
  mkdirSync(join(dir, "vaults"), { recursive: true });
  mkdirSync(join(dir, "shares"), { recursive: true });
  const cache: Partial<Record<Stream, LogEntry[]>> = {};
  const logPath = (s: Stream) => join(dir, `${s}.jsonl`);
  const docPath = (kind: "vaults" | "shares", id: string) => {
    if (!SAFE_ID.test(id)) throw new Error("bad id");
    return join(dir, kind, `${id}.json`);
  };
  const readJson = <T>(p: string): T | undefined => (existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as T) : undefined);
  const writeJson = (p: string, v: unknown) => {
    const tmp = `${p}.tmp`;
    writeFileSync(tmp, JSON.stringify(v));
    renameSync(tmp, p);
  };
  return {
    readLog(s) {
      if (!cache[s]) {
        const p = logPath(s);
        cache[s] = existsSync(p)
          ? readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as LogEntry)
          : [];
      }
      return structuredClone(cache[s]!);
    },
    append(s, e) {
      this.readLog(s);
      const fd = openSync(logPath(s), "a");
      try {
        appendFileSync(fd, `${JSON.stringify(e)}\n`);
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
      cache[s]!.push(structuredClone(e));
    },
    getVault: (id) => (SAFE_ID.test(id) ? readJson<VaultDoc>(docPath("vaults", id)) : undefined),
    putVault: (id, d) => writeJson(docPath("vaults", id), d),
    getShare: (id) => (SAFE_ID.test(id) ? readJson<ShareDoc>(docPath("shares", id)) : undefined),
    putShare: (id, d) => writeJson(docPath("shares", id), d),
    deleteShare: (id) => {
      if (SAFE_ID.test(id)) rmSync(docPath("shares", id), { force: true });
    },
  };
}
