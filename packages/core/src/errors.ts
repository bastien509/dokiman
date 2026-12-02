/** One error type for the core layer: a machine-readable code and an i18n message key. */
export type CoreErrorCode =
  | "CANONICAL_INVALID"
  | "BASE64_INVALID"
  | "SCHEMA_INVALID"
  | "KEY_ROLE"
  | "KEY_MISMATCH"
  | "DEMO_RULE"
  | "BODY_MISMATCH"
  | "ENVELOPE_INVALID"
  | "CARD_TOO_LARGE"
  | "LOG_INVALID"
  | "VAULT_UNSUPPORTED_KDF"
  | "VAULT_WEAK_KDF"
  | "VAULT_WRONG_PASSPHRASE"
  | "VAULT_DECRYPT_FAILED"
  | "VAULT_ITEM_TOO_LARGE"
  | "VAULT_INVALID";

export class CoreError extends Error {
  readonly code: CoreErrorCode;
  readonly messageKey: string;

  constructor(code: CoreErrorCode, detail?: string) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = "CoreError";
    this.code = code;
    this.messageKey = `error.${code}`;
  }
}

export function isCoreError(e: unknown, code?: CoreErrorCode): e is CoreError {
  return e instanceof CoreError && (code === undefined || e.code === code);
}
