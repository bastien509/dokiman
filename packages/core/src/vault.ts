import { z } from "zod";
import { concat, fromBase64url, type RandomBytes, toBase64url, utf8 } from "./bytes.js";
import { sha256Hex } from "./crypto.js";
import { CoreError } from "./errors.js";
import { b64 } from "./record.js";

/**
 * Wallet vault, encrypted in the browser with WebCrypto (works the same in Node 20+).
 *   PBKDF2-SHA256(passphrase, salt, 600,000) -> master
 *   HKDF(master, "dokiman/vault/wrap/v1")    -> wrapKey (AES-256-GCM)
 *   HKDF(master, "dokiman/vault/auth/v1")    -> authKey (server stores SHA-256 of it)
 *   dataKey = random 32 bytes, wrapped by wrapKey; items: AES-256-GCM(dataKey, random IV, AAD)
 * Argon2id is a planned upgrade: the header names the KDF, so a new one can be added.
 */
export const KDF_NAME = "PBKDF2-SHA256";
export const KDF_MIN_ITERATIONS = 600_000;
export const MAX_ITEM_BYTES = 5 * 1024 * 1024;
const CTX_WRAP = "dokiman/vault/wrap/v1";
const CTX_AUTH = "dokiman/vault/auth/v1";
const CTX_ITEM = "dokiman/vault/item/v1";

export const vaultHeaderSchema = z.strictObject({
  v: z.literal(1),
  vaultId: b64(16),
  kdf: z.strictObject({ name: z.string(), iterations: z.number().int().positive(), salt: b64(16) }),
  wrappedKey: z.strictObject({ iv: b64(12), ct: b64(48) }),
});
export type VaultHeader = z.infer<typeof vaultHeaderSchema>;

export const ITEM_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
export const vaultItemSchema = z.strictObject({
  itemId: z.string().regex(ITEM_ID_RE),
  iv: b64(12),
  ct: z.string().regex(/^[A-Za-z0-9_-]+$/),
});
export type VaultItem = z.infer<typeof vaultItemSchema>;

export interface UnlockedVault {
  header: VaultHeader;
  dataKey: CryptoKey;
  /** Sent to the server to authorize writes; never stored there in clear. */
  authKey: Uint8Array;
  authKeyHash: string;
}

/** Test-only knob: lets property tests use fewer iterations. Product code never passes it. */
export interface KdfOptions {
  iterations?: number;
  minIterations?: number;
}

const subtle = (): SubtleCrypto => {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new CoreError("VAULT_INVALID", "WebCrypto not available");
  return s;
};

/** Copy into a fresh ArrayBuffer-backed view (what WebCrypto's types expect). */
const buf = (u: Uint8Array): Uint8Array<ArrayBuffer> => new Uint8Array(u);

async function deriveKeys(passphrase: string, salt: Uint8Array, iterations: number, vaultId: Uint8Array) {
  const s = subtle();
  const pw = await s.importKey("raw", buf(utf8(passphrase.normalize("NFC"))), "PBKDF2", false, ["deriveBits"]);
  const master = await s.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: buf(salt), iterations }, pw, 256);
  const hk = await s.importKey("raw", master, "HKDF", false, ["deriveBits"]);
  const hkdf = (info: string) =>
    s.deriveBits({ name: "HKDF", hash: "SHA-256", salt: buf(vaultId), info: buf(utf8(info)) }, hk, 256);
  const wrapRaw = await hkdf(CTX_WRAP);
  const authKey = new Uint8Array(await hkdf(CTX_AUTH));
  const wrapKey = await s.importKey("raw", wrapRaw, "AES-GCM", false, ["encrypt", "decrypt"]);
  return { wrapKey, authKey };
}

const wrapAad = (vaultId: Uint8Array) => concat(utf8(CTX_WRAP), new Uint8Array([0]), vaultId);
const itemAad = (vaultId: Uint8Array, itemId: string) =>
  concat(utf8(CTX_ITEM), new Uint8Array([0]), vaultId, utf8(itemId));

async function importDataKey(raw: Uint8Array): Promise<CryptoKey> {
  return subtle().importKey("raw", buf(raw), "AES-GCM", false, ["encrypt", "decrypt"]);
}

async function wrap(passphrase: string, vaultId: Uint8Array, dataKeyRaw: Uint8Array, rnd: RandomBytes, iterations: number) {
  const salt = rnd(16);
  const iv = rnd(12);
  const { wrapKey, authKey } = await deriveKeys(passphrase, salt, iterations, vaultId);
  const ct = new Uint8Array(
    await subtle().encrypt({ name: "AES-GCM", iv: buf(iv), additionalData: buf(wrapAad(vaultId)) }, wrapKey, buf(dataKeyRaw)),
  );
  const header: VaultHeader = {
    v: 1,
    vaultId: toBase64url(vaultId),
    kdf: { name: KDF_NAME, iterations, salt: toBase64url(salt) },
    wrappedKey: { iv: toBase64url(iv), ct: toBase64url(ct) },
  };
  return { header, authKey };
}

export function checkPassphrase(passphrase: string): void {
  if ([...passphrase.normalize("NFC")].length < 12) throw new CoreError("VAULT_INVALID", "passphrase under 12 characters");
}

export async function createVault(passphrase: string, rnd: RandomBytes, opts: KdfOptions = {}): Promise<UnlockedVault> {
  checkPassphrase(passphrase);
  const iterations = opts.iterations ?? KDF_MIN_ITERATIONS;
  const vaultId = rnd(16);
  const dataKeyRaw = rnd(32);
  const { header, authKey } = await wrap(passphrase, vaultId, dataKeyRaw, rnd, iterations);
  return { header, dataKey: await importDataKey(dataKeyRaw), authKey, authKeyHash: sha256Hex(authKey) };
}

async function unwrapRaw(headerInput: unknown, passphrase: string, opts: KdfOptions) {
  const parsed = vaultHeaderSchema.safeParse(headerInput);
  if (!parsed.success) throw new CoreError("VAULT_INVALID", "bad header");
  const header = parsed.data;
  // A hostile server could serve a weakened header; refuse it (VLT-1).
  if (header.kdf.name !== KDF_NAME) throw new CoreError("VAULT_UNSUPPORTED_KDF", header.kdf.name);
  if (header.kdf.iterations < (opts.minIterations ?? KDF_MIN_ITERATIONS)) {
    throw new CoreError("VAULT_WEAK_KDF", String(header.kdf.iterations));
  }
  const vaultId = fromBase64url(header.vaultId);
  const { wrapKey, authKey } = await deriveKeys(passphrase, fromBase64url(header.kdf.salt), header.kdf.iterations, vaultId);
  let raw: Uint8Array;
  try {
    raw = new Uint8Array(
      await subtle().decrypt(
        { name: "AES-GCM", iv: buf(fromBase64url(header.wrappedKey.iv)), additionalData: buf(wrapAad(vaultId)) },
        wrapKey,
        buf(fromBase64url(header.wrappedKey.ct)),
      ),
    );
  } catch {
    throw new CoreError("VAULT_WRONG_PASSPHRASE");
  }
  return { header, raw, authKey };
}

export async function unlockVault(header: unknown, passphrase: string, opts: KdfOptions = {}): Promise<UnlockedVault> {
  const { header: h, raw, authKey } = await unwrapRaw(header, passphrase, opts);
  return { header: h, dataKey: await importDataKey(raw), authKey, authKeyHash: sha256Hex(authKey) };
}

/** New salt, new auth key, same data key: items are not re-encrypted (VLT-5). */
export async function changePassphrase(
  header: unknown,
  oldPassphrase: string,
  newPassphrase: string,
  rnd: RandomBytes,
  opts: KdfOptions = {},
): Promise<UnlockedVault> {
  checkPassphrase(newPassphrase);
  const { header: h, raw } = await unwrapRaw(header, oldPassphrase, opts);
  const vaultId = fromBase64url(h.vaultId);
  const { header: nh, authKey } = await wrap(newPassphrase, vaultId, raw, rnd, opts.iterations ?? h.kdf.iterations);
  return { header: nh, dataKey: await importDataKey(raw), authKey, authKeyHash: sha256Hex(authKey) };
}

export async function encryptItem(vault: UnlockedVault, itemId: string, plaintext: Uint8Array, rnd: RandomBytes): Promise<VaultItem> {
  if (!ITEM_ID_RE.test(itemId)) throw new CoreError("VAULT_INVALID", "bad item id");
  if (plaintext.length > MAX_ITEM_BYTES) throw new CoreError("VAULT_ITEM_TOO_LARGE");
  const iv = rnd(12);
  const ct = await subtle().encrypt(
    { name: "AES-GCM", iv: buf(iv), additionalData: buf(itemAad(fromBase64url(vault.header.vaultId), itemId)) },
    vault.dataKey,
    buf(plaintext),
  );
  return { itemId, iv: toBase64url(iv), ct: toBase64url(new Uint8Array(ct)) };
}

/** All-or-nothing: AES-GCM checks the tag before releasing any plaintext (VLT-6). */
export async function decryptItem(vault: UnlockedVault, item: unknown): Promise<Uint8Array> {
  const parsed = vaultItemSchema.safeParse(item);
  if (!parsed.success) throw new CoreError("VAULT_DECRYPT_FAILED", "bad item");
  const it = parsed.data;
  try {
    const pt = await subtle().decrypt(
      {
        name: "AES-GCM",
        iv: buf(fromBase64url(it.iv)),
        additionalData: buf(itemAad(fromBase64url(vault.header.vaultId), it.itemId)),
      },
      vault.dataKey,
      buf(fromBase64url(it.ct)),
    );
    return new Uint8Array(pt);
  } catch {
    throw new CoreError("VAULT_DECRYPT_FAILED");
  }
}
