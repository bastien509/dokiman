import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  emptyHead,
  emptyRegistry,
  type Head,
  headAfter,
  headSigValid,
  issuerSign,
  type LogEntry,
  makeEntry,
  type RegistryState,
  replayRegistry,
  replayRevocations,
  signHead,
  type SigningKey,
} from "../src/index.js";
import { buildWorld, demoKey, kid, pub, runs } from "./helpers.js";

const operator = demoKey("operator", "operator");
const POOL = Array.from({ length: 48 }, (_, i) => demoKey(`pool ${i}`, "issuer"));

type Choice = { kind: number; a: number; b: number };
const choiceArb = fc.record({ kind: fc.nat(3), a: fc.nat(), b: fc.nat() });

const timeAt = (seq: number) => new Date(Date.UTC(2026, 0, 1, 0, seq)).toISOString().replace(".000Z", "Z");
const dayAt = (seq: number) => new Date(Date.UTC(2001, 0, 1 + seq * 10)).toISOString().slice(0, 10);

/** Turn random choices into a valid registry log by tracking a small model. */
function buildLog(choices: Choice[]): LogEntry[] {
  const entries: LogEntry[] = [];
  let head: Head = emptyHead("registry");
  let nextKey = 0;
  const issuers: string[] = [];
  const keys: { issuer: string; key: SigningKey; active: boolean; compromised: boolean; validFrom: string }[] = [];
  const push = (op: string, data: Record<string, unknown>, issuerSig?: string) => {
    const e = makeEntry(head, { op, data: data as never, at: timeAt(head.seq + 1), ...(issuerSig ? { issuerSig } : {}) }, operator);
    entries.push(e);
    head = headAfter(e);
  };
  const freshKey = () => POOL[nextKey++ % POOL.length]!;
  for (const c of [{ kind: 0, a: 0, b: 0 }, ...choices]) {
    if (nextKey >= POOL.length) break;
    if (c.kind === 0) {
      const id = `demo-issuer-${issuers.length}`;
      issuers.push(id);
      push("ISSUER_ADD", { issuerId: id, name: `DEMO School ${issuers.length}`, kind: "SCHOOL", country: "HT", demo: true });
    } else if (c.kind === 1) {
      const issuer = issuers[c.a % issuers.length]!;
      const key = freshKey();
      const validFrom = dayAt(head.seq + 1);
      push("KEY_ADD", { issuerId: issuer, keyId: kid(key), publicKey: pub(key), validFrom, label: key.label });
      keys.push({ issuer, key, active: true, compromised: false, validFrom });
    } else if (c.kind === 2) {
      const active = keys.filter((k) => k.active && !k.compromised);
      if (!active.length) continue;
      const old = active[c.a % active.length]!;
      const key = freshKey();
      const validFrom = dayAt(head.seq + 1);
      const data = { issuerId: old.issuer, oldKeyId: kid(old.key), newKeyId: kid(key), publicKey: pub(key), validFrom, label: key.label };
      push("KEY_ROTATE", data, issuerSign("registry", "KEY_ROTATE", data, old.key));
      old.active = false;
      keys.push({ issuer: old.issuer, key, active: true, compromised: false, validFrom });
    } else {
      const open = keys.filter((k) => !k.compromised);
      if (!open.length) continue;
      const k = open[c.a % open.length]!;
      const reason = c.b % 2 === 0 && k.active ? "ROTATED" : "COMPROMISED";
      push("KEY_REVOKE", { issuerId: k.issuer, keyId: kid(k.key), reason, effective: dayAt(head.seq + 1) });
      if (reason === "ROTATED") k.active = false;
      else k.compromised = true;
    }
  }
  return entries;
}

const logArb = fc.array(choiceArb, { minLength: 1, maxLength: 14 }).map(buildLog);

function replay(entries: unknown[]) {
  return replayRegistry(entries, operator.publicKey);
}

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

describe("PROPERTY 4: the registry log is tamper-evident", () => {
  it("any valid operation sequence replays, and incremental replay equals full replay", () => {
    fc.assert(
      fc.property(logArb, fc.nat(), (entries, cut) => {
        const full = replay(entries);
        expect(full.ok).toBe(true);
        const k = cut % (entries.length + 1);
        const first = replay(entries.slice(0, k));
        if (!first.ok) throw new Error("prefix failed");
        const rest = replayRegistry(entries.slice(k), operator.publicKey, { head: first.head, state: first.state });
        expect(rest.ok && full.ok && rest.head).toEqual(full.ok && full.head);
      }),
      runs(),
    );
  });

  it("editing any entry breaks verification at that entry", () => {
    fc.assert(
      fc.property(logArb, fc.nat(), fc.nat(2), (entries, pos, how) => {
        const i = pos % entries.length;
        const bad = clone(entries) as Record<string, unknown>[];
        const e = bad[i]!;
        if (how === 0) e.at = String(e.at).replace(/:(\d\d)Z$/, (_m, s) => `:${String((Number(s) + 1) % 60).padStart(2, "0")}Z`);
        else if (how === 1) (e.data as Record<string, unknown>).issuerId = "demo-issuer-x";
        else e.operatorSig = String(e.operatorSig).startsWith("A") ? `B${String(e.operatorSig).slice(1)}` : `A${String(e.operatorSig).slice(1)}`;
        const r = replay(bad);
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.seq).toBe(i);
      }),
      runs(),
    );
  });

  it("removing any entry breaks verification at that entry, or changes the head if it was the last", () => {
    fc.assert(
      fc.property(logArb, fc.nat(), (entries, pos) => {
        const i = pos % entries.length;
        const original = replay(entries);
        const r = replay(entries.filter((_, j) => j !== i));
        if (i === entries.length - 1) {
          expect(r.ok && original.ok && r.head.hash !== original.head.hash).toBe(true);
        } else {
          expect(r.ok).toBe(false);
          if (!r.ok) expect(r.seq).toBe(i);
        }
      }),
      runs(),
    );
  });

  it("inserting a copy of any entry, or swapping two neighbours, breaks verification", () => {
    fc.assert(
      fc.property(logArb, fc.nat(), fc.boolean(), (entries, pos, insert) => {
        const i = pos % entries.length;
        if (insert) {
          const bad = [...entries.slice(0, i + 1), entries[i]!, ...entries.slice(i + 1)];
          const r = replay(bad);
          expect(r.ok).toBe(false);
          if (!r.ok) expect(r.seq).toBe(i + 1);
        } else {
          if (entries.length < 2) return;
          const j = Math.min(i, entries.length - 2);
          const bad = [...entries];
          [bad[j], bad[j + 1]] = [bad[j + 1]!, bad[j]!];
          const r = replay(bad);
          expect(r.ok).toBe(false);
          if (!r.ok) expect(r.seq).toBe(j);
        }
      }),
      runs(),
    );
  });

  it("a history rewritten and re-signed by the operator is reported as a FORK to a client with an earlier head", () => {
    fc.assert(
      fc.property(logArb.filter((e) => e.length >= 2), fc.nat(), (entries, pos) => {
        const k = 1 + (pos % (entries.length - 1)); // client cached entries [0, k)
        const cached = replay(entries.slice(0, k));
        if (!cached.ok) throw new Error("prefix failed");
        const before = { issuers: cached.state.issuers.size, keys: cached.state.keys.size };

        // The operator rewrites entry k-1 (one second later) and re-signs everything after it.
        let head = k - 1 === 0 ? emptyHead("registry") : headAfter(entries[k - 2]!);
        const rewritten: LogEntry[] = [];
        for (let j = k - 1; j < entries.length; j++) {
          const e = entries[j]!;
          const at = j === k - 1 ? e.at.replace(/:00Z$/, ":01Z") : e.at;
          const n = makeEntry(head, { op: e.op, data: e.data as never, at, ...(e.issuerSig ? { issuerSig: e.issuerSig } : {}) }, operator);
          rewritten.push(n);
          head = headAfter(n);
        }
        expect(replay([...entries.slice(0, k - 1), ...rewritten]).ok).toBe(true); // valid on its own
        const r = replayRegistry(rewritten.slice(1), operator.publicKey, { head: cached.head, state: cached.state });
        expect(r.ok).toBe(false);
        if (!r.ok) {
          expect(r.failure).toBe("FORK");
          expect(r.seq).toBe(k);
        }
        expect({ issuers: cached.state.issuers.size, keys: cached.state.keys.size }).toEqual(before);
      }),
      runs(),
    );
  });
});

describe("registry and revocation rules (examples)", () => {
  const lycee = demoKey("lycee A", "issuer");
  const thief = demoKey("thief", "issuer");
  const add = (head: Head, op: string, data: Record<string, unknown>, at: string, issuerSig?: string, key = operator) =>
    makeEntry(head, { op, data: data as never, at, ...(issuerSig ? { issuerSig } : {}) }, key);
  const e0 = add(emptyHead("registry"), "ISSUER_ADD", { issuerId: "lycee-demo-soleil", name: "Lycée DEMO Soleil", kind: "SCHOOL", country: "HT", demo: true }, "2026-01-01T00:00:00Z");
  const e1 = add(headAfter(e0), "KEY_ADD", { issuerId: "lycee-demo-soleil", keyId: kid(lycee), publicKey: pub(lycee), validFrom: "2000-01-01", label: "DEMO lycee A" }, "2026-01-01T00:01:00Z");
  const failure = (entries: LogEntry[]) => {
    const r = replay(entries);
    return r.ok ? "OK" : `${r.failure}@${r.seq}`;
  };

  it("a valid base log replays", () => expect(failure([e0, e1])).toBe("OK"));
  it("a DEMO issuer needs DEMO in name and id (REG-9)", () => {
    const bad = add(emptyHead("registry"), "ISSUER_ADD", { issuerId: "lycee-soleil", name: "Lycée Soleil", kind: "SCHOOL", country: "HT", demo: true }, "2026-01-01T00:00:00Z");
    expect(failure([bad])).toBe("RULE@0");
  });
  it("a key ID must match its public key", () => {
    const bad = add(headAfter(e0), "KEY_ADD", { issuerId: "lycee-demo-soleil", keyId: kid(thief), publicKey: pub(lycee), validFrom: "2000-01-01", label: "DEMO x" }, "2026-01-01T00:01:00Z");
    expect(failure([e0, bad])).toBe("RULE@1");
  });
  it("a rotation must be signed by the old key (REG-3)", () => {
    const data = { issuerId: "lycee-demo-soleil", oldKeyId: kid(lycee), newKeyId: kid(thief), publicKey: pub(thief), validFrom: "2026-02-01", label: "DEMO thief" };
    const forged = add(headAfter(e1), "KEY_ROTATE", data, "2026-02-01T00:00:00Z", issuerSign("registry", "KEY_ROTATE", data, thief));
    expect(failure([e0, e1, forged])).toBe("RULE@2");
    const real = add(headAfter(e1), "KEY_ROTATE", data, "2026-02-01T00:00:00Z", issuerSign("registry", "KEY_ROTATE", data, lycee));
    expect(failure([e0, e1, real])).toBe("OK");
  });
  it("an entry signed by anyone but the operator fails", () => {
    const bad = add(headAfter(e0), "KEY_ADD", { issuerId: "lycee-demo-soleil", keyId: kid(lycee), publicKey: pub(lycee), validFrom: "2000-01-01", label: "DEMO lycee A" }, "2026-01-01T00:01:00Z", undefined, { ...thief, role: "operator" });
    expect(failure([e0, bad])).toBe("OPERATOR_SIG@1");
  });
  it("time cannot go backwards and streams cannot be mixed", () => {
    const back = add(headAfter(e0), "KEY_ADD", { issuerId: "lycee-demo-soleil", keyId: kid(lycee), publicKey: pub(lycee), validFrom: "2000-01-01", label: "DEMO lycee A" }, "2025-12-31T23:59:59Z");
    expect(failure([e0, back])).toBe("TIME_ORDER@1");
    const wrong = makeEntry(emptyHead("revocations"), { op: "ISSUER_ADD", data: e0.data as never, at: e0.at }, operator);
    expect(failure([wrong])).toBe("STREAM@0");
  });
  it("a revocation needs a registered key of that issuer and its signature (RVK-2)", () => {
    const reg = replay([e0, e1]);
    if (!reg.ok) throw new Error();
    const data = { issuerId: "lycee-demo-soleil", recordId: "AAAAAAAAAAAAAAAAAAAAAA", keyId: kid(lycee), reason: "ERROR" };
    const good = makeEntry(emptyHead("revocations"), { op: "RECORD_REVOKE", data, at: "2026-03-01T00:00:00Z", issuerSig: issuerSign("revocations", "RECORD_REVOKE", data, lycee) }, operator);
    expect(replayRevocations([good], operator.publicKey, reg.state).ok).toBe(true);
    const forged = makeEntry(emptyHead("revocations"), { op: "RECORD_REVOKE", data, at: "2026-03-01T00:00:00Z", issuerSig: issuerSign("revocations", "RECORD_REVOKE", data, thief) }, operator);
    expect(replayRevocations([forged], operator.publicKey, reg.state).ok).toBe(false);
    const unsigned = makeEntry(emptyHead("revocations"), { op: "RECORD_REVOKE", data, at: "2026-03-01T00:00:00Z" }, operator);
    expect(replayRevocations([unsigned], operator.publicKey, reg.state).ok).toBe(false);
    expect(replayRevocations([good, good], operator.publicKey, reg.state).ok).toBe(false);
  });
  it("signed heads verify only with the operator key and the exact head", () => {
    const head = headAfter(e1);
    const sig = signHead(head, operator);
    expect(headSigValid(head, sig, operator.publicKey)).toBe(true);
    expect(headSigValid({ ...head, seq: 2 }, sig, operator.publicKey)).toBe(false);
    expect(headSigValid(head, sig, thief.publicKey)).toBe(false);
  });
  it("the cached state passed in is never modified", () => {
    const state: RegistryState = emptyRegistry();
    replayRegistry([e0, e1], operator.publicKey, { head: emptyHead("registry"), state });
    expect(state.issuers.size).toBe(0);
  });
  it("the shared demo world replays", () => {
    expect(buildWorld().registryEntries.length).toBe(7);
  });
});
