// Wallet client (VLT-1..12). Encrypts and decrypts only in the browser with @dokiman/core's
// vault format; the server receives the header, the auth key (only to authorize writes,
// stored there as a hash) and ciphertext. A local copy keeps the wallet usable offline.
import {
  createVault,
  decryptItem,
  encryptItem,
  fromBase64url,
  fromUtf8,
  toBase64url,
  type UnlockedVault,
  unlockVault,
  utf8,
  type VaultHeader,
  type VaultItem,
} from "@dokiman/core";
import type { WalletEntry } from "./records";

const rnd = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const LOCAL = (id: string) => `dokiman.vault.${id}`;
const LAST = "dokiman.vault.last";

interface LocalCopy {
  header: VaultHeader;
  items: VaultItem[];
  version: number;
  dirty: boolean;
}

export interface OpenWallet {
  vault: UnlockedVault;
  id: string;
  entries: Map<string, WalletEntry>;
  version: number;
  /** True when the server copy is behind this device. */
  dirty: boolean;
}

function readLocal(id: string): LocalCopy | undefined {
  try {
    const raw = localStorage.getItem(LOCAL(id));
    return raw ? (JSON.parse(raw) as LocalCopy) : undefined;
  } catch {
    return undefined;
  }
}
function writeLocal(id: string, c: LocalCopy) {
  try {
    localStorage.setItem(LOCAL(id), JSON.stringify(c));
    localStorage.setItem(LAST, id);
  } catch {
    /* quota: the server copy still holds it */
  }
}
export function lastWalletId(): string {
  try {
    return localStorage.getItem(LAST) ?? "";
  } catch {
    return "";
  }
}

const auth = (v: UnlockedVault) => ({ Authorization: `Dokiman ${toBase64url(v.authKey)}` });

export async function createWallet(passphrase: string): Promise<OpenWallet> {
  const vault = await createVault(passphrase, rnd);
  const id = vault.header.vaultId;
  writeLocal(id, { header: vault.header, items: [], version: 0, dirty: false });
  const r = await fetch("/api/vault", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ header: vault.header, authKeyHash: vault.authKeyHash }),
  }).catch(() => undefined);
  return { vault, id, entries: new Map(), version: 0, dirty: !r?.ok };
}

export class WalletError extends Error {}

export async function openWallet(id: string, passphrase: string): Promise<OpenWallet> {
  const clean = id.trim();
  let local = readLocal(clean);
  let header = local?.header;
  if (!header) {
    const r = await fetch(`/api/vault/${encodeURIComponent(clean)}/header`).catch(() => undefined);
    if (!r || r.status === 404) throw new WalletError("NOT_FOUND");
    if (!r.ok) throw new WalletError("NETWORK");
    header = ((await r.json()) as { header: VaultHeader }).header;
  }
  let vault: UnlockedVault;
  try {
    vault = await unlockVault(header, passphrase);
  } catch {
    throw new WalletError("WRONG");
  }
  // Prefer the server copy when it is newer and this device has nothing unsaved.
  const r = await fetch(`/api/vault/${encodeURIComponent(clean)}`, { headers: auth(vault) }).catch(() => undefined);
  if (r?.ok) {
    const remote = (await r.json()) as { items: VaultItem[]; version: number };
    if (!local || (!local.dirty && remote.version >= local.version)) {
      local = { header, items: remote.items, version: remote.version, dirty: false };
      writeLocal(clean, local);
    }
  }
  const entries = new Map<string, WalletEntry>();
  for (const item of local?.items ?? []) {
    try {
      entries.set(item.itemId, JSON.parse(fromUtf8(await decryptItem(vault, item))) as WalletEntry);
    } catch {
      /* an item that does not decrypt is skipped, never shown half-decrypted */
    }
  }
  return { vault, id: clean, entries, version: local?.version ?? 0, dirty: local?.dirty ?? false };
}

/** Encrypt every entry and save here, then try the server. Returns whether the server took it. */
export async function saveWallet(w: OpenWallet): Promise<{ synced: boolean; wallet: OpenWallet }> {
  const items: VaultItem[] = [];
  for (const [itemId, entry] of w.entries) items.push(await encryptItem(w.vault, itemId, utf8(JSON.stringify(entry)), rnd));
  writeLocal(w.id, { header: w.vault.header, items, version: w.version, dirty: true });
  const r = await fetch(`/api/vault/${encodeURIComponent(w.id)}`, {
    method: "PUT",
    headers: { "content-type": "application/json", ...auth(w.vault) },
    body: JSON.stringify({ baseVersion: w.version, items }),
  }).catch(() => undefined);
  if (r?.ok) {
    const { version } = (await r.json()) as { version: number };
    writeLocal(w.id, { header: w.vault.header, items, version, dirty: false });
    return { synced: true, wallet: { ...w, version, dirty: false } };
  }
  return { synced: false, wallet: { ...w, dirty: true } };
}

export const newItemId = (prefix: string) => `${prefix}-${toBase64url(rnd(9))}`;

/** VLT-9: draw the photo on a canvas and re-encode it, which drops EXIF and GPS data. */
export async function cleanPhoto(file: File, maxSide = 1600): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.82);
}

// ---- share links: AES-256-GCM with a random key that lives only in the URL fragment ----
export async function createShare(payload: unknown, days = 7): Promise<{ url: string; expiresAt: string }> {
  const keyRaw = rnd(32);
  const iv = rnd(12);
  const key = await crypto.subtle.importKey("raw", keyRaw, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new Uint8Array(utf8(JSON.stringify(payload)))));
  const r = await fetch("/api/share", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ iv: toBase64url(iv), ct: toBase64url(ct), days }),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = (await r.json()) as { id: string; expiresAt: string };
  return { url: `${location.origin}/s/${j.id}#${toBase64url(keyRaw)}`, expiresAt: j.expiresAt };
}

export async function openShare(id: string, keyText: string): Promise<{ payload: unknown; expiresAt: string } | "GONE" | "BAD_KEY"> {
  const r = await fetch(`/api/share/${encodeURIComponent(id)}`);
  if (r.status === 404) return "GONE";
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = (await r.json()) as { iv: string; ct: string; expiresAt: string };
  try {
    const key = await crypto.subtle.importKey("raw", new Uint8Array(fromBase64url(keyText)), "AES-GCM", false, ["decrypt"]);
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: new Uint8Array(fromBase64url(j.iv)) }, key, new Uint8Array(fromBase64url(j.ct)));
    return { payload: JSON.parse(fromUtf8(new Uint8Array(pt))), expiresAt: j.expiresAt };
  } catch {
    return "BAD_KEY";
  }
}
