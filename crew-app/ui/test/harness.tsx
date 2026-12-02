/**
 * Layout harness: renders DeskPage inside a fixed-height app shell, like a Kiro Crew
 * dashboard page, with a fake desk API that reports an unlocked keystore and one key,
 * so every section (notices, keystore, keys, sign form, revoke) is on the page.
 */
import { createRoot } from 'react-dom/client'
import type { DeskApi } from '../src/api'
import DeskPage from '../src/DeskPage'

const key = { keyId: 'vF6hpnuZdv0', label: 'DEMO lycee-demo-soleil A', issuerId: 'lycee-demo-soleil', demo: true, publicKey: 'x', createdAt: '2026-12-02T00:00:00Z' }
const keystore = { exists: true, unlocked: true, autoLockSeconds: 900 }
const never = () => new Promise<never>(() => {})
const fake = {
  health: async () => ({ status: 'ok', crypto: true, signing: 'available', hostGaps: [], keystore }),
  keys: async () => ({ keys: [key], keystore }),
  createKeystore: never,
  unlock: never,
  lock: never,
  generateKey: never,
  importKey: never,
  sign: never,
  revoke: never,
  outbox: async () => ({ items: [] }),
  flush: never,
} as unknown as DeskApi

createRoot(document.getElementById('app')!).render(<DeskPage desk={fake} />)
