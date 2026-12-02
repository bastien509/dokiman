import fc from "fast-check";
import { beforeAll, describe, expect, it } from "vitest";
import {
  changePassphrase,
  createVault,
  decryptItem,
  encryptItem,
  fromBase64url,
  isCoreError,
  KDF_MIN_ITERATIONS,
  toBase64url,
  type UnlockedVault,
  unlockVault,
  type VaultItem,
} from "../src/index.js";
import { cryptoRandom, runs } from "./helpers.js";

/**
 * Properties use 1,000 PBKDF2 iterations through the test-only `iterations` and
 * `minIterations` options, so 1,000 runs finish in seconds. The real 600,000-iteration
 * path, and the refusal of weaker headers, are covered by the examples below.
 */
const FAST = { iterations: 1000, minIterations: 1000 };
const passArb = fc.string({ minLength: 12, maxLength: 40 }).filter((s) => [...s.normalize("NFC")].length >= 12);
const itemIdArb = fc.stringMatching(/^[A-Za-z0-9_-]{1,64}$/);

async function code(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return "OK";
  } catch (e) {
    return isCoreError(e) ? e.code : String(e);
  }
}

function flip(b64: string, pos: number, mask: number): string {
  const b = fromBase64url(b64);
  const i = pos % b.length;
  b[i] = b[i]! ^ mask;
  return toBase64url(b);
}

let vault: UnlockedVault;
let other: UnlockedVault;
beforeAll(async () => {
  vault = await createVault("correct horse battery staple", cryptoRandom, FAST);
  other = await createVault("another passphrase here", cryptoRandom, FAST);
});

describe("PROPERTY 3: vault round trip and tamper detection", () => {
  it("decrypt(encrypt(x)) = x for any item ID and plaintext", async () => {
    await fc.assert(
      fc.asyncProperty(itemIdArb, fc.uint8Array({ maxLength: 2048 }), async (id, pt) => {
        const item = await encryptItem(vault, id, pt, cryptoRandom);
        expect(await decryptItem(vault, item)).toEqual(pt);
      }),
      runs(),
    );
  });

  it("any flipped byte of IV or ciphertext/tag fails, and returns no plaintext", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uint8Array({ minLength: 1, maxLength: 512 }),
        fc.boolean(),
        fc.nat(),
        fc.integer({ min: 1, max: 255 }),
        async (pt, inIv, pos, mask) => {
          const item = await encryptItem(vault, "record-1", pt, cryptoRandom);
          const bad: VaultItem = inIv ? { ...item, iv: flip(item.iv, pos, mask) } : { ...item, ct: flip(item.ct, pos, mask) };
          expect(await code(decryptItem(vault, bad))).toBe("VAULT_DECRYPT_FAILED");
        },
      ),
      runs(),
    );
  });

  it("an item moved to another slot, or into another vault, fails (AAD)", async () => {
    await fc.assert(
      fc.asyncProperty(itemIdArb, itemIdArb, fc.uint8Array({ maxLength: 256 }), async (a, b, pt) => {
        const item = await encryptItem(vault, a, pt, cryptoRandom);
        if (a !== b) expect(await code(decryptItem(vault, { ...item, itemId: b }))).toBe("VAULT_DECRYPT_FAILED");
        expect(await code(decryptItem(other, item))).toBe("VAULT_DECRYPT_FAILED");
      }),
      runs(),
    );
  });

  it("a wrong passphrase never unlocks; the right one always does", async () => {
    await fc.assert(
      fc.asyncProperty(passArb, passArb, async (right, wrong) => {
        const v = await createVault(right, cryptoRandom, FAST);
        const ok = await unlockVault(v.header, right, FAST);
        expect(ok.authKeyHash).toBe(v.authKeyHash);
        if (wrong.normalize("NFC") !== right.normalize("NFC")) {
          expect(await code(unlockVault(v.header, wrong, FAST))).toBe("VAULT_WRONG_PASSPHRASE");
        }
      }),
      runs(),
    );
  });

  it("two encryptions never share an IV", async () => {
    const seen = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      const item = await encryptItem(vault, "same", new Uint8Array([1, 2, 3]), cryptoRandom);
      expect(seen.has(item.iv)).toBe(false);
      seen.add(item.iv);
    }
  });

  it("each encryption asks the random source for a fresh IV (no IV reuse inside the code)", async () => {
    const calls: number[] = [];
    const counting = (n: number) => {
      calls.push(n);
      return cryptoRandom(n);
    };
    await encryptItem(vault, "a", new Uint8Array(4), counting);
    await encryptItem(vault, "a", new Uint8Array(4), counting);
    expect(calls).toEqual([12, 12]);
  });
});

describe("vault at the real parameters (examples)", () => {
  it("creates with PBKDF2-SHA256 at 600,000 iterations, unlocks, refuses a wrong passphrase", async () => {
    const v = await createVault("Nadège DEMO passphrase", cryptoRandom);
    expect(v.header.kdf).toMatchObject({ name: "PBKDF2-SHA256", iterations: KDF_MIN_ITERATIONS });
    const item = await encryptItem(v, "diploma", new TextEncoder().encode("DEMO record"), cryptoRandom);
    const again = await unlockVault(v.header, "Nadège DEMO passphrase");
    expect(new TextDecoder().decode(await decryptItem(again, item))).toBe("DEMO record");
    expect(await code(unlockVault(v.header, "Nadege DEMO passphrase"))).toBe("VAULT_WRONG_PASSPHRASE");
  });

  it("NFC and NFD spellings of the same passphrase unlock the same vault", async () => {
    const nfc = "Kreyòl pase pawòl";
    const v = await createVault(nfc, cryptoRandom, FAST);
    expect((await unlockVault(v.header, nfc.normalize("NFD"), FAST)).authKeyHash).toBe(v.authKeyHash);
  });

  it("refuses a header weakened below 600,000 iterations or naming another KDF (hostile server)", async () => {
    const v = await createVault("Nadège DEMO passphrase", cryptoRandom, FAST);
    expect(await code(unlockVault(v.header, "Nadège DEMO passphrase"))).toBe("VAULT_WEAK_KDF");
    expect(await code(unlockVault({ ...v.header, kdf: { ...v.header.kdf, name: "MD5" } }, "x", FAST))).toBe("VAULT_UNSUPPORTED_KDF");
    expect(await code(unlockVault({ ...v.header, extra: 1 }, "x", FAST))).toBe("VAULT_INVALID");
  });

  it("changing the passphrase re-wraps the data key: old items still decrypt, old passphrase fails (VLT-5)", async () => {
    const v = await createVault("first passphrase!", cryptoRandom, FAST);
    const item = await encryptItem(v, "id-scan", new Uint8Array([9, 9, 9]), cryptoRandom);
    const changed = await changePassphrase(v.header, "first passphrase!", "second passphrase!", cryptoRandom, FAST);
    expect(changed.header.kdf.salt).not.toBe(v.header.kdf.salt);
    expect(changed.authKeyHash).not.toBe(v.authKeyHash);
    const reopened = await unlockVault(changed.header, "second passphrase!", FAST);
    expect(await decryptItem(reopened, item)).toEqual(new Uint8Array([9, 9, 9]));
    expect(await code(unlockVault(changed.header, "first passphrase!", FAST))).toBe("VAULT_WRONG_PASSPHRASE");
  });

  it("refuses passphrases under 12 characters and items over 5 MB", async () => {
    expect(await code(createVault("short", cryptoRandom, FAST))).toBe("VAULT_INVALID");
    expect(await code(encryptItem(vault, "big", new Uint8Array(5 * 1024 * 1024 + 1), cryptoRandom))).toBe("VAULT_ITEM_TOO_LARGE");
  });

  it("the header and items hold no plaintext and no key material", async () => {
    const v = await createVault("Nadège DEMO passphrase", cryptoRandom, FAST);
    const item = await encryptItem(v, "diploma", new TextEncoder().encode("Nadège DEMO Pierre"), cryptoRandom);
    const stored = JSON.stringify({ header: v.header, item, authKeyHash: v.authKeyHash });
    expect(stored).not.toContain("Nadège");
    expect(stored).not.toContain(toBase64url(v.authKey));
  });
});
