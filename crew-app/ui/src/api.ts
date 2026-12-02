/**
 * Client for the desk backend, over the host's permission-scoped client
 * (`useAppApi()`), confined to `/apps/dokiman-desk/api` (app.json permissions).
 * The gateway forwards those calls to the backend as `/api/*` and signs each one.
 */
import type { AppApi } from '@kirocrew/app-sdk'

export const API_BASE = '/apps/dokiman-desk/api'

export interface KeyInfo {
  keyId: string
  label: string
  issuerId: string
  demo: boolean
  publicKey: string
  createdAt: string
}
export interface KeystoreStatus {
  exists: boolean
  unlocked: boolean
  autoLockSeconds: number
}
export interface Health {
  status: string
  crypto: boolean
  signing: string
  hostGaps: string[]
  keystore: KeystoreStatus
}
export interface SignedRecord {
  card: Record<string, unknown> & { id: string; trust: string; demo: boolean }
  cardText: string
  envelope: string
  url: string
  body?: Record<string, unknown>
  bodyText?: string
}

export interface OutboxItem {
  request: { op: string; data: { issuerId: string; recordId: string; keyId: string; reason: string }; issuerSig: string }
  status: 'queued' | 'sent' | 'already' | 'rejected'
  queuedAt: string
  attempts: number
  lastTriedAt?: string
  lastError?: string
  seq?: number
}

export class DeskError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

/** The backend's `{error, code}` from a refusal, whatever shape the host gives it in. */
function toDeskError(e: unknown): DeskError {
  const body = (e as { body?: unknown })?.body
  if (typeof body === 'string') {
    try {
      const parsed = JSON.parse(body) as { error?: string; code?: string }
      return new DeskError(parsed.code ?? 'ERROR', parsed.error ?? body.slice(0, 200))
    } catch {
      return new DeskError('ERROR', body.slice(0, 200))
    }
  }
  return new DeskError('ERROR', e instanceof Error ? e.message : String(e))
}

export function deskApi(api: AppApi) {
  const post = async <T,>(path: string, body: unknown): Promise<T> => {
    try {
      return await api.request<T>(`${API_BASE}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    } catch (e) {
      throw toDeskError(e)
    }
  }
  const get = async <T,>(path: string): Promise<T> => {
    try {
      return await api.get<T>(`${API_BASE}${path}`)
    } catch (e) {
      throw toDeskError(e)
    }
  }
  return {
    health: () => get<Health>('/health'),
    keys: () => get<{ keys: KeyInfo[]; keystore: KeystoreStatus }>('/keys'),
    createKeystore: (passphrase: string) => post<{ keystore: KeystoreStatus }>('/keystore/create', { passphrase }),
    unlock: (passphrase: string) => post<{ keystore: KeystoreStatus }>('/keystore/unlock', { passphrase }),
    lock: () => post<{ keystore: KeystoreStatus }>('/keystore/lock', {}),
    generateKey: (label: string, issuerId: string) => post<{ key: KeyInfo }>('/keys', { label, issuerId, demo: true }),
    importKey: (label: string, issuerId: string, seedHex: string) =>
      post<{ key: KeyInfo }>('/keys/import', { label, issuerId, seedHex, demo: true }),
    sign: (keyId: string, card: unknown, body?: unknown) =>
      post<{ record: SignedRecord; signedWith: KeyInfo }>('/records', { keyId, card, ...(body ? { body } : {}) }),
    revoke: (keyId: string, recordId: string, reason: string) =>
      post<{ request: unknown; outbox: OutboxItem }>('/revocations', { keyId, recordId, reason }),
    outbox: () => get<{ items: OutboxItem[] }>('/outbox'),
    flush: () => post<{ items: OutboxItem[] }>('/outbox/flush', {}),
  }
}
export type DeskApi = ReturnType<typeof deskApi>
