#!/usr/bin/env node
// Grid · Tabs 입구의 차례 (docs/security/security-vaadin-grid.md 6-3 8 · 7절 ②, 이슈 #200 · #201): 표식을 심고 vaadin-grid · vaadin-tabs가 등록되는 순간 개발 모드가 꺼져 있나.
// 대조로 끄는 줄(statistics-off.ts)을 뺀 빌드는 표식이 남아야 한다 — 남지 않으면 재는 법이 낡은 것. 남의 글이 HTML로 그려지지 않는지도 본다
// 쓰는 법 (저장소 맨 위에서): node packages/ui-vaadin/test/order-check.mjs — 임시 폴더에 짓고 자기 임시 서버(빈 번호)로 연다. 떠 있는 개발 서버는 건드리지 않는다
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { STATISTICS_ALIAS } from '../src/statistics-alias.ts'
import { FIRST_USE, freePort, launch, loadVite, openContext, PACKAGE, reporter, stored, twoDaysAgo } from './lib.mjs'

const FIXTURE = join(PACKAGE, 'test/fixture')
const MARK = '표식'
const result = reporter()
const ok = result.check
const list = (a) => (a.length ? a.join(', ') : '0')
const vite = await loadVite()
const tmp = await mkdtemp(join(tmpdir(), 'ui-vaadin-order-'))
const servers = []

async function serve(name, off) {
  const outDir = join(tmp, name)
  const drop = { name: 'no-off', enforce: 'pre', transform: (_, id) => (id.endsWith('/ui-vaadin/src/statistics-off.ts') ? 'export {}' : null) }
  await vite.build({ configFile: false, envFile: false, root: FIXTURE, cacheDir: join(tmp, `${name}-cache`), logLevel: 'error', plugins: off ? [drop] : [], resolve: { alias: [STATISTICS_ALIAS] }, build: { outDir, emptyOutDir: true, target: 'es2022', rolldownOptions: { input: join(FIXTURE, 'order.html') } } })
  const port = await freePort()
  servers.push(await vite.preview({ configFile: false, envFile: false, root: FIXTURE, logLevel: 'error', build: { outDir }, preview: { host: '127.0.0.1', port, strictPort: true } }))
  return `http://127.0.0.1:${port}`
}

async function visit(browser, origin) {
  const { context, outside, errors } = await openContext(browser, origin)
  await context.addInitScript(([k, v, mark]) => {
    if (location.protocol !== 'http:') return
    localStorage.setItem(k, v)
    window.Vaadin = { developmentMode: mark }
    window.__at = {}
    const define = customElements.define.bind(customElements)
    customElements.define = (name, ...rest) => {
      if (name === 'vaadin-grid' || name === 'vaadin-tabs') window.__at[name] = window.Vaadin?.developmentMode
      define(name, ...rest)
    }
  }, [FIRST_USE, twoDaysAgo(), MARK])
  const page = await context.newPage()
  await page.goto(`${origin}/order.html`)
  await page.locator('[data-cell]').first().waitFor({ timeout: 15000 })
  const seen = await page.evaluate(() => ({ at: window.__at, ran: '__x' in window, made: document.querySelectorAll('#root :is(img, b)').length, cells: [...document.querySelectorAll('[data-cell]')].map((c) => c.textContent) }))
  const names = await stored(page)
  await context.close()
  return { ...seen, outside, errors, names }
}

const browser = await launch()
try {
  const [on, off] = [await serve('on', false), await serve('off', true)]
  const a = await visit(browser, on)
  ok(a.at['vaadin-grid'] === false && a.at['vaadin-tabs'] === false, 'Grid · Tabs가 등록되는 순간 개발 모드가 꺼져 있다 (심은 표식이 바뀌었다)', JSON.stringify(a.at))
  ok(!a.ran && a.made === 0 && a.cells.some((t) => t.includes('<img src=x')), '칸의 남의 글이 글자 그대로 (img · b 0)', JSON.stringify({ ran: a.ran, made: a.made }))
  ok(a.outside.length === 0 && a.names.join() === `local:${FIRST_USE}`, '바깥 요청 0 · 새 저장값 0', `바깥 ${list(a.outside)} · 저장값(심은 것 포함) ${list(a.names)}`)
  ok(a.errors.length === 0, '오류 0', list(a.errors))
  const c = await visit(browser, off)
  ok(c.at['vaadin-grid'] === MARK && c.at['vaadin-tabs'] === MARK, '대조: 끄는 줄을 뺀 빌드는 표식이 남는다', JSON.stringify(c.at))
} finally {
  await browser.close()
  for (const s of servers) await s.close()
  await rm(tmp, { recursive: true, force: true })
}
console.log(result.failed ? `\n실패 ${result.failed}` : '\n모두 통과')
process.exit(result.failed ? 1 : 0)
