// Record files, links and the wallet item format.
import { canonicalize, envelopeFromInput, fromUtf8, parseCanonical, toBase64url, fromBase64url } from "@dokiman/core";

/** `.dokiman.json`: the QR link plus the optional full record (grades, evidence, witnesses). */
export interface RecordFile {
  format: "dokiman-record";
  v: 1;
  url: string;
  body?: unknown;
}

export interface WalletRecord {
  kind: "record";
  url: string;
  body?: unknown;
  addedAt: string;
}
export interface WalletPhoto {
  kind: "photo";
  doc: "PASSPORT" | "OTHER_ID";
  /** JPEG re-encoded through a canvas, so EXIF and GPS data are gone (VLT-9). */
  dataUrl: string;
  addedAt: string;
}
export type WalletEntry = WalletRecord | WalletPhoto;

export function parseRecordFile(text: string): RecordFile | undefined {
  try {
    const j = JSON.parse(text) as Partial<RecordFile>;
    if (j && j.format === "dokiman-record" && j.v === 1 && typeof j.url === "string") {
      return { format: "dokiman-record", v: 1, url: j.url, ...(j.body !== undefined ? { body: j.body } : {}) };
    }
  } catch {
    /* fall through */
  }
  return undefined;
}

export function recordFileText(url: string, body?: unknown): string {
  return JSON.stringify({ format: "dokiman-record", v: 1, url, ...(body ? { body } : {}) } satisfies RecordFile, null, 2);
}

/** The record ID inside a link, without verifying (used for de-duplication and item IDs). */
export function recordIdOf(url: string): string | undefined {
  try {
    const env = envelopeFromInput(url);
    // envelope = version(1) | n(1) | n × (keyId 8 | sig 64) | canonical card
    const n = env[1] ?? 0;
    const card = parseCanonical(fromUtf8(env.subarray(2 + n * 72))) as { id?: unknown };
    return typeof card.id === "string" ? card.id : undefined;
  } catch {
    return undefined;
  }
}

export function download(name: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Flip one character of the signed card inside a link (demo "Tamper one byte"). */
export function tamperLink(url: string): { url: string; from: string; to: string } | undefined {
  const env = envelopeFromInput(url);
  const n = env[1] ?? 0;
  const cardStart = 2 + n * 72;
  const text = fromUtf8(env.subarray(cardStart));
  // Change the first digit of the issue date's year, e.g. 2020 -> 2021, the way a forger would.
  const m = /"issued":"(\d{4})/.exec(text);
  if (!m) return undefined;
  const idx = text.indexOf(m[0]) + m[0].length - 1;
  const from = text[idx]!;
  const to = from === "9" ? "8" : String(Number(from) + 1);
  const changed = new Uint8Array(env);
  changed[cardStart + new TextEncoder().encode(text.slice(0, idx)).length] = to.charCodeAt(0);
  const base = url.split("#")[0] ?? "";
  return { url: `${base}#${toBase64url(changed)}`, from: `"issued":"…${m[1]}`, to: `"issued":"…${m[1]!.slice(0, 3)}${to}` };
}

export { canonicalize, fromBase64url };
