#!/usr/bin/env node
/**
 * Layout regression test for the desk page (bug: sections squeezed, page not scrollable,
 * found in Kiro Crew on 2026-12-02). Builds test/index.html, serves it on loopback, opens
 * it in headless Chrome or Edge (DevTools protocol, Node 22's built-in WebSocket, no npm
 * dependency) in a 600 px tall shell, and checks:
 *   1. no section is clipped: every card shows its full content (scrollHeight <= clientHeight);
 *   2. the page's scroll container really scrolls (content taller than the shell);
 *   3. after scrolling to the end, the "Sign record" button is inside the visible area.
 * Exit 0 on pass, 1 on failure. Run: npm run test:layout (in crew-app/ui).
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const here = fileURLToPath(new URL('.', import.meta.url))
const out = join(here, '.harness')
await build({ configFile: join(here, 'vite.harness.config.ts') })

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }
const server = createServer((req, res) => {
  const path = normalize(join(out, decodeURIComponent((req.url ?? '/').split('?')[0]).replace(/^\/+$/, 'index.html')))
  if (!path.startsWith(out) || !existsSync(path)) return void res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[extname(path)] ?? 'application/octet-stream' }).end(readFileSync(path))
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const url = `http://127.0.0.1:${server.address().port}/index.html`

const BROWSERS = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium']
const exe = BROWSERS.find((p) => existsSync(p))
if (!exe) {
  console.error('layout test: no Chrome or Edge found')
  process.exit(1)
}
const port = 9400 + Math.floor(Math.random() * 400)
const browser = spawn(exe, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'dk-layout-'))}`, 'about:blank'], { stdio: 'ignore' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let targets
for (let i = 0; i < 50 && !targets; i++) {
  await sleep(200)
  targets = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).catch(() => undefined)
}
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r, { once: true }))
let id = 0
const pending = new Map()
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m)
    pending.delete(m.id)
  }
})
const send = (method, params = {}) => new Promise((res) => (pending.set(++id, res), ws.send(JSON.stringify({ id, method, params }))))
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? 'evaluate failed')
  return r.result.result.value
}

let failed = false
try {
  await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url })
  let ready = false
  for (let i = 0; i < 50 && !ready; i++) {
    await sleep(200)
    ready = await evaluate(`!!document.querySelector('[data-testid="dk-scroll"]') && [...document.querySelectorAll('button')].some(b => b.textContent === 'Sign record')`)
  }
  if (!ready) throw new Error('the page did not render the sign form')
  const r = await evaluate(`(() => {
    const scroll = document.querySelector('[data-testid="dk-scroll"]')
    const cards = [...scroll.querySelectorAll('.card-glow')].map((c) => ({ title: (c.querySelector('h3')?.textContent ?? c.textContent).slice(0, 40), clientHeight: c.clientHeight, scrollHeight: c.scrollHeight }))
    const before = { clientHeight: scroll.clientHeight, scrollHeight: scroll.scrollHeight }
    scroll.scrollTop = scroll.scrollHeight
    const box = scroll.getBoundingClientRect()
    const btn = [...scroll.querySelectorAll('button')].find((b) => b.textContent === 'Sign record').getBoundingClientRect()
    return { cards, before, scrollTop: scroll.scrollTop, boxTop: box.top, boxBottom: box.bottom, btnTop: btn.top, btnBottom: btn.bottom }
  })()`)
  const check = (ok, what) => {
    console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`)
    if (!ok) failed = true
  }
  for (const c of r.cards) check(c.scrollHeight <= c.clientHeight + 1, `card "${c.title}" not clipped (content ${c.scrollHeight}px, shown ${c.clientHeight}px)`)
  check(r.cards.length >= 4, `all sections rendered (${r.cards.length} cards)`)
  check(r.before.scrollHeight > r.before.clientHeight, `scroll container has more content than the 600 px shell (${r.before.scrollHeight}px > ${r.before.clientHeight}px)`)
  check(r.scrollTop > 0, `scroll container scrolls (scrollTop ${r.scrollTop}px)`)
  check(r.btnTop >= r.boxTop - 1 && r.btnBottom <= r.boxBottom + 1, `"Sign record" button visible after scrolling (button ${Math.round(r.btnTop)}-${Math.round(r.btnBottom)}, view ${Math.round(r.boxTop)}-${Math.round(r.boxBottom)})`)
} catch (e) {
  console.log(`FAIL ${e.message}`)
  failed = true
} finally {
  ws.close()
  browser.kill()
  server.close()
}
console.log(failed ? 'layout test: FAILED' : 'layout test: passed')
process.exit(failed ? 1 : 0)
