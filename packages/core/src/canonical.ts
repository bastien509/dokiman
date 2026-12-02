import { CoreError } from "./errors.js";

/**
 * Restricted canonical JSON (a subset of RFC 8785 JCS), chosen so a small Python
 * implementation produces the same bytes:
 * - objects, arrays, strings, safe integers, booleans; no floats, no null;
 * - object keys are ASCII [A-Za-z][A-Za-z0-9_]*, sorted by code unit, no duplicates;
 * - strings are Unicode NFC, well-formed, with no control characters
 *   (U+0000-U+001F, U+007F-U+009F), so only `"` and `\` are ever escaped;
 * - no whitespace between tokens.
 */
export type CanonicalValue =
  | string
  | number
  | boolean
  | CanonicalValue[]
  | { [key: string]: CanonicalValue };

export const MAX_DEPTH = 8;
// Must start with a letter, so `__proto__` and friends can never be keys.
const KEY_RE = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u001f\u007f-\u009f]/;
const LONE_SURROGATE_RE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

export function checkCanonicalString(s: string): void {
  if (LONE_SURROGATE_RE.test(s)) throw new CoreError("CANONICAL_INVALID", "lone surrogate");
  if (CONTROL_RE.test(s)) throw new CoreError("CANONICAL_INVALID", "control character");
  if (s.normalize("NFC") !== s) throw new CoreError("CANONICAL_INVALID", "string not NFC");
}

function encodeString(s: string): string {
  checkCanonicalString(s);
  return `"${s.replace(/[\\"]/g, (c) => `\\${c}`)}"`;
}

function encode(v: unknown, depth: number): string {
  if (depth > MAX_DEPTH) throw new CoreError("CANONICAL_INVALID", "too deep");
  if (typeof v === "string") return encodeString(v);
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "number") {
    if (!Number.isSafeInteger(v)) throw new CoreError("CANONICAL_INVALID", "only safe integers");
    return Object.is(v, -0) ? "0" : String(v);
  }
  if (Array.isArray(v)) return `[${v.map((x) => encode(x, depth + 1)).join(",")}]`;
  if (v !== null && typeof v === "object") {
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) {
      throw new CoreError("CANONICAL_INVALID", "only plain objects");
    }
    const entries = Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined);
    for (const [k] of entries) {
      if (!KEY_RE.test(k)) throw new CoreError("CANONICAL_INVALID", `bad key ${JSON.stringify(k)}`);
    }
    entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, x]) => `"${k}":${encode(x, depth + 1)}`).join(",")}}`;
  }
  throw new CoreError("CANONICAL_INVALID", `unsupported value ${v === null ? "null" : typeof v}`);
}

/** Canonical text of a value. Object properties set to `undefined` are omitted. */
export function canonicalize(value: unknown): string {
  return encode(value, 0);
}

/**
 * Parse text that must already be canonical. Anything else (extra whitespace, other
 * key order, `1.0`, duplicate keys, escapes like `\u0041`) is rejected.
 */
export function parseCanonical(text: string, maxLength = 1_000_000): CanonicalValue {
  if (text.length > maxLength) throw new CoreError("CANONICAL_INVALID", "too long");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new CoreError("CANONICAL_INVALID", "not JSON");
  }
  if (canonicalize(parsed) !== text) throw new CoreError("CANONICAL_INVALID", "not canonical");
  return parsed as CanonicalValue;
}
