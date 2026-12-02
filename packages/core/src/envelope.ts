import { concat, fromBase64url, toBase64url } from "./bytes.js";
import { CoreError } from "./errors.js";

/**
 * Envelope v1: 0x01 || n || n x (keyId 8 bytes || signature 64 bytes) || canonical card.
 * Format v1 allows exactly one signature; the count byte leaves room for later versions.
 */
export const ENVELOPE_VERSION = 1;
export const MAX_ENVELOPE_BYTES = 2048;
export const MAX_INPUT_CHARS = 4096;
export const VERIFY_URL_PREFIX = "https://dokiman.amah.ai/v#";
/**
 * Longest verification link the issuer will produce (QR-2). Field caps count code points, so a
 * card full of 4-byte characters can exceed it; issueRecord() refuses those (CARD_TOO_LARGE).
 */
export const MAX_URL_CHARS = 900;

export interface SignatureBlock {
  keyId: Uint8Array;
  sig: Uint8Array;
}

export interface Envelope {
  sigs: SignatureBlock[];
  cardBytes: Uint8Array;
}

export function encodeEnvelope(env: Envelope): Uint8Array {
  if (env.sigs.length !== 1) throw new CoreError("ENVELOPE_INVALID", "v1 has exactly one signature");
  const blocks = env.sigs.map((s) => {
    if (s.keyId.length !== 8 || s.sig.length !== 64) throw new CoreError("ENVELOPE_INVALID", "bad block");
    return concat(s.keyId, s.sig);
  });
  const out = concat(new Uint8Array([ENVELOPE_VERSION, env.sigs.length]), ...blocks, env.cardBytes);
  if (out.length > MAX_ENVELOPE_BYTES) throw new CoreError("ENVELOPE_INVALID", "too large");
  return out;
}

export function decodeEnvelope(bytes: Uint8Array): Envelope {
  if (bytes.length > MAX_ENVELOPE_BYTES) throw new CoreError("ENVELOPE_INVALID", "too large");
  if (bytes.length < 2) throw new CoreError("ENVELOPE_INVALID", "too short");
  if (bytes[0] !== ENVELOPE_VERSION) throw new CoreError("ENVELOPE_INVALID", "unknown version");
  const n = bytes[1]!;
  if (n !== 1) throw new CoreError("ENVELOPE_INVALID", "v1 has exactly one signature");
  const start = 2 + 72 * n;
  if (bytes.length <= start) throw new CoreError("ENVELOPE_INVALID", "no card");
  const sigs: SignatureBlock[] = [];
  for (let i = 0; i < n; i++) {
    const o = 2 + 72 * i;
    sigs.push({ keyId: bytes.slice(o, o + 8), sig: bytes.slice(o + 8, o + 72) });
  }
  return { sigs, cardBytes: bytes.slice(start) };
}

export function envelopeToUrl(envelope: Uint8Array): string {
  return VERIFY_URL_PREFIX + toBase64url(envelope);
}

const URL_RE = /^https:\/\/[A-Za-z0-9.-]+(?::\d+)?\/v#([A-Za-z0-9_-]+)$/;
const RAW_RE = /^[A-Za-z0-9_-]+$/;

/**
 * Accepts a verify link (`https://<host>/v#<payload>`) or the bare payload. The host is
 * not trusted for anything: only the signature and the registry decide the verdict.
 */
export function envelopeFromInput(input: string): Uint8Array {
  if (input.length > MAX_INPUT_CHARS) throw new CoreError("ENVELOPE_INVALID", "input too long");
  const s = input.trim();
  const m = URL_RE.exec(s);
  const payload = m ? m[1]! : RAW_RE.test(s) ? s : undefined;
  if (payload === undefined) throw new CoreError("ENVELOPE_INVALID", "not a Dokiman link");
  return fromBase64url(payload);
}
