import { ed25519 } from "@noble/curves/ed25519.js";
import { sha256 as nobleSha256 } from "@noble/hashes/sha2.js";
import { concat, type RandomBytes, toHex, utf8 } from "./bytes.js";

/** Domain-separation contexts. Every signature covers `context || 0x00 || message`. */
export const CTX = {
  record: "dokiman/record/v1",
  witness: "dokiman/witness/v1",
  log: "dokiman/log/v1",
  logIssuer: "dokiman/log/issuer/v1",
  head: "dokiman/head/v1",
} as const;
export type Context = (typeof CTX)[keyof typeof CTX];

export function sha256(b: Uint8Array): Uint8Array {
  return nobleSha256(b);
}

export function sha256Hex(b: Uint8Array): string {
  return toHex(nobleSha256(b));
}

export function domainMessage(ctx: Context, message: Uint8Array): Uint8Array {
  return concat(utf8(ctx), new Uint8Array([0]), message);
}

/** Key ID: first 8 bytes of SHA-256 of the 32-byte public key. */
export function keyIdOf(publicKey: Uint8Array): Uint8Array {
  return nobleSha256(publicKey).slice(0, 8);
}

export type KeyRole = "issuer" | "holder" | "witness" | "operator";

export interface SigningKey {
  role: KeyRole;
  label: string;
  /** True for every key made for the demo; its label must contain "DEMO". */
  demo: boolean;
  secretKey: Uint8Array;
  publicKey: Uint8Array;
}

export function keyFromSecret(
  secretKey: Uint8Array,
  meta: { role: KeyRole; label: string; demo: boolean },
): SigningKey {
  if (secretKey.length !== 32) throw new Error("Ed25519 secret key must be 32 bytes");
  return { ...meta, secretKey, publicKey: ed25519.getPublicKey(secretKey) };
}

export function generateKey(
  randomBytes: RandomBytes,
  meta: { role: KeyRole; label: string; demo: boolean },
): SigningKey {
  return keyFromSecret(randomBytes(32), meta);
}

export function sign(ctx: Context, message: Uint8Array, key: SigningKey): Uint8Array {
  return ed25519.sign(domainMessage(ctx, message), key.secretKey);
}

/**
 * Strict RFC 8032 verification (`zip215: false`), the same rule OpenSSL applies in
 * the Python desk. Never throws: malformed keys or signatures return false.
 */
export function verifySig(
  ctx: Context,
  message: Uint8Array,
  signature: Uint8Array,
  publicKey: Uint8Array,
): boolean {
  if (signature.length !== 64 || publicKey.length !== 32) return false;
  try {
    return ed25519.verify(signature, domainMessage(ctx, message), publicKey, { zip215: false });
  } catch {
    return false;
  }
}
