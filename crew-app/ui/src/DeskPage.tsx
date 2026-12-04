import { Btn, Card, CardTitle, PageHeader } from '@kirocrew/app-sdk/ui'
import { useCallback, useEffect, useId, useState, type ReactNode } from 'react'
import type { DeskApi, Health, KeyInfo, OutboxItem, SignedRecord } from './api'
import { initialLang, LANG_NAMES, LANGS, type Lang, message, type MessageKey, translator } from './i18n'
import { Qr } from './Qr'

// "A · Archive paper" colors, used only on the record preview so its contrast is
// fixed whatever the dashboard theme is. Ratios are recorded in docs/kiro-journal.md.
const PAPER = { card: '#FFFDF8', hairline: '#D8CBB2', ink: '#1B2A44', muted: '#6B5E48', seal: '#B0302B' }
type RecordType = 'DIPLOMA' | 'TRANSCRIPT' | 'BIRTH_CERTIFICATE'
type Trust = 'ISSUED' | 'RECONSTRUCTED'
interface Evidence {
  name: string
  kind: 'REPORT_CARD_PHOTO' | 'GRADE_SHEET' | 'TEACHER_STATEMENT' | 'REGISTER_PAGE' | 'OTHER'
  description: string
  sha256: string
}

const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const newRecordId = () => b64u(crypto.getRandomValues(new Uint8Array(16)))
// The issue date is the school's local calendar date. toISOString() is UTC, so in Haiti and the
// Dominican Republic (UTC-5 / UTC-4) a record signed in the evening got tomorrow's date.
const pad2 = (n: number) => String(n).padStart(2, '0')
const today = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
/** SHA-256 in the browser: the evidence file itself never leaves this computer. */
async function hashFile(f: File): Promise<string> {
  return b64u(new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer())))
}
const clean = (s: string) => s.normalize('NFC').trim()

function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1 mb-3">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children(id)}
    </div>
  )
}
const inputCls = 'border rounded px-2 py-2 text-sm bg-transparent'
/** 44 px touch target (tech.md), inline because arbitrary Tailwind values may be missing from the dashboard CSS. */
const TOUCH = { minHeight: 44 } as const

// Page layout in inline styles: the dashboard's CSS is not guaranteed to have every
// Tailwind utility. The page fills the host's bounded column; the scroll area is a grid
// whose rows take their content height (gridAutoRows: max-content), so no section is
// squeezed. A flex column shrank them: the dashboard's Card has `.card-glow
// { overflow: hidden }`, which sets its minimum height to 0 (bug found in Kiro Crew,
// 2026-12-02). Checked by test/layout.test.mjs.
const PAGE_STYLE = { display: 'flex', flexDirection: 'column', flex: '1 1 0%', minHeight: 0 } as const
const SCROLL_STYLE = {
  flex: '1 1 0%',
  minHeight: 0,
  overflowY: 'auto',
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr)',
  gridAutoRows: 'max-content',
  alignContent: 'start',
  rowGap: 16,
  padding: '0 24px 32px',
} as const

export default function DeskPage({ desk }: { desk: DeskApi }) {
  const [lang, setLang] = useState<Lang>(initialLang)
  const t = translator(lang)
  const [health, setHealth] = useState<Health | null>(null)
  const [keys, setKeys] = useState<KeyInfo[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    try {
      const [h, k] = await Promise.all([desk.health(), desk.keys()])
      setHealth(h)
      setKeys(k.keys)
    } catch (e) {
      setError(String((e as Error).message))
    }
  }, [desk])
  useEffect(() => {
    void refresh()
  }, [refresh])

  const run = async (f: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try {
      await f()
      await refresh()
    } catch (e) {
      const err = e as { code?: string; message?: string }
      setError(`${err.code ?? 'ERROR'}: ${err.message ?? String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  /** A legal or security notice; an unreviewed translation shows the English text too (I18N-3). */
  const Notice = ({ k, tone = 'muted' }: { k: MessageKey; tone?: 'muted' | 'warn' }) => {
    const m = message(lang, k)
    return (
      <div role="note" className={`text-sm mb-2 ${tone === 'warn' ? 'font-semibold' : ''}`}>
        <p>{m.text}</p>
        {m.needsReview && (
          <p lang="en" className="text-muted">
            <span className="sr-only">{t('notice.unreviewed')} </span>
            {m.english}
          </p>
        )}
      </div>
    )
  }

  return (
    <div lang={lang} style={PAGE_STYLE}>
      <PageHeader title={t('app.title')} subtitle={t('app.subtitle')} />
      <div data-testid="dk-scroll" style={SCROLL_STYLE}>
        <div className="flex items-center gap-2">
          <label htmlFor="dk-lang" className="text-sm">
            {t('lang.label')}
          </label>
          <select id="dk-lang" className={inputCls} style={TOUCH} value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
            {LANGS.map((l) => (
              <option key={l} value={l}>
                {LANG_NAMES[l]}
              </option>
            ))}
          </select>
        </div>

        <Card>
          <Notice k="notice.demo" tone="warn" />
          <Notice k="notice.keysLocal" />
          {health && !health.crypto && <Notice k="health.cryptoMissing" tone="warn" />}
          {health && health.hostGaps.length > 0 && (
            <p className="text-sm">
              {t('health.hostGaps')} <code>{health.hostGaps.join(', ')}</code>
            </p>
          )}
        </Card>

        <div aria-live="polite" role="status">
          {error && (
            <p className="text-sm font-semibold">
              {t('error.prefix')} {error}
            </p>
          )}
        </div>

        <KeystoreCard t={t} health={health} busy={busy} run={run} desk={desk} />
        {health?.keystore.unlocked && <KeysCard t={t} keys={keys} busy={busy} run={run} desk={desk} />}
        {health?.keystore.unlocked && keys.length > 0 && (
          <SignCard t={t} keys={keys} busy={busy} run={run} desk={desk} Notice={Notice} />
        )}
      </div>
    </div>
  )
}

type Ctx = {
  t: (k: MessageKey) => string
  busy: boolean
  run: (f: () => Promise<unknown>) => Promise<void>
  desk: DeskApi
}

function KeystoreCard({ t, health, busy, run, desk }: Ctx & { health: Health | null }) {
  const [pass, setPass] = useState('')
  const ks = health?.keystore
  const submit = (f: (p: string) => Promise<unknown>) =>
    run(async () => {
      await f(pass)
      setPass('')
    })
  return (
    <Card>
      <CardTitle>{t('keystore.title')}</CardTitle>
      <p className="text-sm mb-2">{!ks?.exists ? t('keystore.none') : ks.unlocked ? t('keystore.unlocked') : t('keystore.locked')}</p>
      {ks?.unlocked ? (
        <Btn disabled={busy} onClick={() => run(() => desk.lock())}>
          {t('keystore.lock')}
        </Btn>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void submit(ks?.exists ? desk.unlock : desk.createKeystore)
          }}
        >
          <Field label={t('keystore.passphrase')}>
            {(id) => (
              <input id={id} className={inputCls} style={TOUCH} type="password" autoComplete="off" value={pass} onChange={(e) => setPass(e.target.value)} />
            )}
          </Field>
          {!ks?.exists && <p className="text-sm text-muted mb-2">{t('keystore.passphraseHint')}</p>}
          <Btn primary type="submit" disabled={busy || pass.length < 12}>
            {ks?.exists ? t('keystore.unlock') : t('keystore.create')}
          </Btn>
        </form>
      )}
    </Card>
  )
}

function KeysCard({ t, keys, busy, run, desk }: Ctx & { keys: KeyInfo[] }) {
  const [label, setLabel] = useState('DEMO ')
  const [issuerId, setIssuerId] = useState('lycee-demo-soleil')
  const [seed, setSeed] = useState('')
  return (
    <Card>
      <CardTitle>{t('keys.title')}</CardTitle>
      {keys.length === 0 ? (
        <p className="text-sm">{t('keys.none')}</p>
      ) : (
        <ul className="text-sm mb-3">
          {keys.map((k) => (
            <li key={k.keyId}>
              {k.label} · {k.issuerId} · <code>{k.keyId}</code>
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-muted mb-2">{t('keys.registryNote')}</p>
      <Field label={t('keys.label')}>{(id) => <input id={id} className={inputCls} style={TOUCH} value={label} onChange={(e) => setLabel(e.target.value)} />}</Field>
      <Field label={t('keys.issuerId')}>
        {(id) => <input id={id} className={`${inputCls} font-mono`} style={TOUCH} value={issuerId} onChange={(e) => setIssuerId(e.target.value)} />}
      </Field>
      <div className="flex gap-2 flex-wrap mb-3">
        <Btn disabled={busy || !label.includes('DEMO')} onClick={() => run(() => desk.generateKey(clean(label), clean(issuerId)))}>
          {t('keys.generate')}
        </Btn>
      </div>
      <Field label={t('keys.seedHex')}>
        {(id) => <input id={id} className={`${inputCls} font-mono`} style={TOUCH} type="password" autoComplete="off" value={seed} onChange={(e) => setSeed(e.target.value.trim())} />}
      </Field>
      <Btn
        disabled={busy || !/^[0-9a-f]{64}$/i.test(seed) || !label.includes('DEMO')}
        onClick={() =>
          run(async () => {
            await desk.importKey(clean(label), clean(issuerId), seed.toLowerCase())
            setSeed('')
          })
        }
      >
        {t('keys.import')}
      </Btn>
    </Card>
  )
}

function SignCard({ t, keys, busy, run, desk, Notice }: Ctx & { keys: KeyInfo[]; Notice: (p: { k: MessageKey }) => JSX.Element }) {
  const [keyId, setKeyId] = useState(keys[0]!.keyId)
  const [type, setType] = useState<RecordType>('DIPLOMA')
  const [trust, setTrust] = useState<Trust>('ISSUED')
  const [recordId, setRecordId] = useState(newRecordId)
  const [issued, setIssued] = useState(today)
  const [name, setName] = useState('')
  const [born, setBorn] = useState('')
  const [f, setF] = useState({ title: '', year: '', level: '', fromYear: '', toYear: '', place: '', mother: '', father: '' })
  const [evidenceNote, setEvidenceNote] = useState('')
  const [evidence, setEvidence] = useState<Evidence[]>([])
  const [result, setResult] = useState<SignedRecord | null>(null)
  const [reason, setReason] = useState('SUPERSEDED')
  const [outbox, setOutbox] = useState<OutboxItem[]>([])
  useEffect(() => {
    desk.outbox().then((o) => setOutbox(o.items)).catch(() => undefined)
  }, [desk])
  const key = keys.find((k) => k.keyId === keyId) ?? keys[0]!
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })

  const subject = () => {
    if (type === 'DIPLOMA') return { title: clean(f.title), year: Number(f.year) }
    if (type === 'TRANSCRIPT') return { level: clean(f.level), fromYear: Number(f.fromYear), toYear: Number(f.toYear) }
    return { place: clean(f.place), ...(f.mother.trim() ? { mother: clean(f.mother) } : {}), ...(f.father.trim() ? { father: clean(f.father) } : {}) }
  }
  const sign = () =>
    run(async () => {
      const card = {
        v: 1,
        id: recordId,
        type,
        trust,
        issuerId: key.issuerId,
        issued,
        holder: { name: clean(name), born },
        subject: subject(),
        demo: true,
        ...(trust === 'RECONSTRUCTED' ? { evidence: clean(evidenceNote) } : {}),
      }
      const body =
        trust === 'RECONSTRUCTED'
          ? { v: 1, recordId, evidence: evidence.map(({ kind, description, sha256 }) => ({ kind, description: clean(description), sha256 })) }
          : undefined
      const out = await desk.sign(key.keyId, card, body)
      setResult(out.record)
      setRecordId(newRecordId())
    })
  const download = (r: SignedRecord) => {
    // The same file format the website reads (apps/web/src/lib/records.ts, RecordFile), so a
    // record signed here opens in the verifier and the wallet ("Open a record file").
    const blob = new Blob([JSON.stringify({ format: 'dokiman-record', v: 1, url: r.url, ...(r.body ? { body: r.body } : {}) }, null, 2)], {
      type: 'application/json',
    })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${r.card.id}.dokiman.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <>
      <Card>
        <CardTitle>{t('sign.title')}</CardTitle>
        <Field label={t('sign.key')}>
          {(id) => (
            <select id={id} className={inputCls} style={TOUCH} value={keyId} onChange={(e) => setKeyId(e.target.value)}>
              {keys.map((k) => (
                <option key={k.keyId} value={k.keyId}>
                  {k.label} ({k.issuerId})
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t('sign.type')}>
          {(id) => (
            <select id={id} className={inputCls} style={TOUCH} value={type} onChange={(e) => setType(e.target.value as RecordType)}>
              {(['DIPLOMA', 'TRANSCRIPT', 'BIRTH_CERTIFICATE'] as const).map((x) => (
                <option key={x} value={x}>
                  {t(`type.${x}`)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t('sign.trust')}>
          {(id) => (
            <select id={id} className={inputCls} style={TOUCH} value={trust} onChange={(e) => setTrust(e.target.value as Trust)}>
              <option value="ISSUED">{t('trust.ISSUED')}</option>
              <option value="RECONSTRUCTED">{t('trust.RECONSTRUCTED')}</option>
            </select>
          )}
        </Field>
        <p className="text-sm text-muted mb-3">{t(`trust.${trust}.notice`)} {t('sign.declaredNote')}</p>
        <Field label={t('sign.recordId')}>{(id) => <input id={id} className={`${inputCls} font-mono`} style={TOUCH} value={recordId} readOnly />}</Field>
        <Field label={t('sign.issued')}>{(id) => <input id={id} className={inputCls} style={TOUCH} type="date" value={issued} onChange={(e) => setIssued(e.target.value)} />}</Field>
        <Field label={t('sign.holderName')}>{(id) => <input id={id} className={inputCls} style={TOUCH} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label={t('sign.holderBorn')}>{(id) => <input id={id} className={inputCls} style={TOUCH} type="date" value={born} onChange={(e) => setBorn(e.target.value)} />}</Field>
        {type === 'DIPLOMA' && (
          <>
            <Field label={t('sign.title.field')}>{(id) => <input id={id} className={inputCls} style={TOUCH} value={f.title} maxLength={120} onChange={set('title')} />}</Field>
            <Field label={t('sign.year')}>{(id) => <input id={id} className={inputCls} style={TOUCH} inputMode="numeric" value={f.year} onChange={set('year')} />}</Field>
          </>
        )}
        {type === 'TRANSCRIPT' && (
          <>
            <Field label={t('sign.level')}>{(id) => <input id={id} className={inputCls} style={TOUCH} value={f.level} maxLength={80} onChange={set('level')} />}</Field>
            <Field label={t('sign.fromYear')}>{(id) => <input id={id} className={inputCls} style={TOUCH} inputMode="numeric" value={f.fromYear} onChange={set('fromYear')} />}</Field>
            <Field label={t('sign.toYear')}>{(id) => <input id={id} className={inputCls} style={TOUCH} inputMode="numeric" value={f.toYear} onChange={set('toYear')} />}</Field>
          </>
        )}
        {type === 'BIRTH_CERTIFICATE' && (
          <>
            <Field label={t('sign.place')}>{(id) => <input id={id} className={inputCls} style={TOUCH} value={f.place} maxLength={80} onChange={set('place')} />}</Field>
            <Field label={t('sign.mother')}>{(id) => <input id={id} className={inputCls} style={TOUCH} value={f.mother} maxLength={80} onChange={set('mother')} />}</Field>
            <Field label={t('sign.father')}>{(id) => <input id={id} className={inputCls} style={TOUCH} value={f.father} maxLength={80} onChange={set('father')} />}</Field>
          </>
        )}
        {trust === 'RECONSTRUCTED' && (
          <>
            <Field label={t('sign.evidenceNote')}>
              {(id) => <input id={id} className={inputCls} style={TOUCH} value={evidenceNote} maxLength={140} onChange={(e) => setEvidenceNote(e.target.value)} />}
            </Field>
            <Field label={t('sign.evidenceFiles')}>
              {(id) => (
                <input
                  id={id}
                  type="file"
                  multiple
                  className="text-sm"
                  onChange={async (e) => {
                    const files = Array.from(e.target.files ?? []).slice(0, 20)
                    const hashed = await Promise.all(files.map(async (file) => ({ name: file.name, kind: 'REPORT_CARD_PHOTO' as const, description: '', sha256: await hashFile(file) })))
                    setEvidence(hashed)
                  }}
                />
              )}
            </Field>
            {evidence.map((ev, i) => (
              <Field key={ev.sha256 + i} label={`${t('sign.evidenceDescription')}: ${ev.name}`}>
                {(id) => (
                  <input
                    id={id}
                    className={inputCls} style={TOUCH}
                    maxLength={140}
                    value={ev.description}
                    onChange={(e) => setEvidence(evidence.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))}
                  />
                )}
              </Field>
            ))}
          </>
        )}
        <Btn primary disabled={busy || !name.includes('DEMO') || !born} onClick={() => void sign()}>
          {t('sign.submit')}
        </Btn>
      </Card>

      {result && (
        <section aria-labelledby="dk-result" style={{ background: PAPER.card, color: PAPER.ink, border: `1px solid ${PAPER.hairline}`, borderRadius: 8, padding: 20 }}>
          <h2 id="dk-result" style={{ fontFamily: 'Georgia, "Times New Roman", serif', fontSize: 20, margin: '0 0 8px' }}>
            {t('result.title')}
          </h2>
          <p style={{ color: PAPER.seal, fontWeight: 700, margin: '0 0 8px' }}>{t('notice.demo')}</p>
          <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'center' }}>
            <Qr value={result.url} label={`${t('result.qrAlt')} ${result.card.id}`} />
            <div style={{ flex: 1, minWidth: 220 }}>
              <div
                aria-label={t('sign.trust')}
                style={{ display: 'inline-block', border: `3px double ${PAPER.seal}`, color: PAPER.seal, borderRadius: 999, padding: '8px 16px', transform: 'rotate(-6deg)', fontWeight: 800, letterSpacing: 1 }}
              >
                {t(`trust.${result.card.trust as Trust}`)}
              </div>
              <p style={{ color: PAPER.muted, margin: '12px 0' }}>{t(`trust.${result.card.trust as Trust}.notice`)}</p>
              <p style={{ fontFamily: 'ui-monospace, monospace', fontSize: 12, wordBreak: 'break-all' }}>{result.card.id}</p>
            </div>
          </div>
          <p style={{ color: PAPER.muted, fontSize: 14 }}>{t('result.meaning')}</p>
          <label htmlFor="dk-url" style={{ fontSize: 14, fontWeight: 600 }}>
            {t('result.link')}
          </label>
          <textarea id="dk-url" readOnly value={result.url} rows={3} style={{ width: '100%', fontFamily: 'ui-monospace, monospace', fontSize: 12, color: PAPER.ink, background: '#FFFFFF', border: `1px solid ${PAPER.hairline}` }} />
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <Btn onClick={() => void navigator.clipboard.writeText(result.url)}>{t('result.copy')}</Btn>
            <Btn onClick={() => download(result)}>{t('result.download')}</Btn>
          </div>
        </section>
      )}

      <Card>
        <CardTitle>{t('revoke.title')}</CardTitle>
        <Notice k="result.meaning" />
        <Field label={t('revoke.reason')}>
          {(id) => (
            <select id={id} className={inputCls} style={TOUCH} value={reason} onChange={(e) => setReason(e.target.value)}>
              {(['SUPERSEDED', 'ERROR', 'FRAUD'] as const).map((r) => (
                <option key={r} value={r}>
                  {t(`reason.${r}`)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Btn
          disabled={busy || !result}
          onClick={() =>
            run(async () => {
              await desk.revoke(key.keyId, result!.card.id, reason)
              setOutbox((await desk.outbox()).items)
            })
          }
        >
          {t('revoke.submit')}
        </Btn>
        {outbox.length > 0 && (
          <div className="mt-2">
            <h4 className="text-sm font-semibold">{t('outbox.title')}</h4>
            <ul className="text-sm" aria-live="polite">
              {outbox.map((it) => (
                <li key={`${it.request.data.issuerId}/${it.request.data.recordId}`}>
                  <code>{it.request.data.recordId}</code> · {t(`outbox.${it.status}`)}
                  {it.seq !== undefined && ` (#${it.seq})`}
                  {it.lastError && it.status !== 'sent' && ` · ${it.lastError}`}
                </li>
              ))}
            </ul>
            {outbox.some((it) => it.status === 'queued') && (
              <Btn disabled={busy} onClick={() => run(async () => setOutbox((await desk.flush()).items))}>
                {t('outbox.flush')}
              </Btn>
            )}
          </div>
        )}
      </Card>
    </>
  )
}
