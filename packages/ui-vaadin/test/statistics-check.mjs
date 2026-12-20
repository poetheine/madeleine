#!/usr/bin/env node
// Vaadin의 사용 통계가 끊겼는지 (docs/security/security-ui-vaadin.md 6절 1 ~ 4 · 6, 10-6절 VA14 · VA15). 설치한 때와 판을 올릴 때마다 돌린다.
// 쓰는 법 (저장소 맨 위에서): node packages/ui-vaadin/test/statistics-check.mjs   — 2분 안쪽
// 자기 임시 Vite 서버(127.0.0.1 · 빈 번호 · 자기 캐시 폴더)만 쓴다. 떠 있는 개발 서버는 건드리지 않는다. 라이선스 열쇠도 필요 없다.
// 장치를 뗀 대조에서 전송이 잡히지 않으면 전체가 실패다 — 재는 법이 낡은 것이다
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { STATISTICS_ALIAS } from '../src/statistics-alias.ts'
import { FIRST_USE, freePort, launch, loadVite, openContext, PACKAGE, reporter, ROOT, stored, twoDaysAgo } from './lib.mjs'

const FIXTURE = join(PACKAGE, 'test/fixture')
const WORDS = ['tools.vaadin.com', 'vaadin.statistics', 'vaadin-dev-mode', 'vaadin.developmentmode.force']
const WAIT = 15_000
const result = reporter()
const ok = result.check

const vite = await loadVite()
const tmp = await mkdtemp(join(tmpdir(), 'ui-vaadin-stat-'))

const config = (alias, cacheDir) => ({
  configFile: false,
  envFile: false,
  root: FIXTURE,
  cacheDir,
  logLevel: 'error',
  resolve: { alias: alias ? [STATISTICS_ALIAS] : [] },
})

async function serve(alias, name) {
  const cacheDir = join(tmp, name)
  const port = await freePort()
  const server = await vite.createServer({
    ...config(alias, cacheDir),
    optimizeDeps: { entries: ['on.html', 'off.html'] },
    server: { host: '127.0.0.1', port, strictPort: true, hmr: false, fs: { allow: [PACKAGE, join(ROOT, 'node_modules'), cacheDir] } },
  })
  await server.listen()
  return { server, cacheDir, origin: `http://127.0.0.1:${port}` }
}

// 지은 파일에서 낱말 세기 (.js만. .map은 화면에 실리지 않는다)
async function countWords(dir) {
  const files = (await readdir(dir, { recursive: true })).filter((f) => /\.m?js$/.test(f))
  const text = (await Promise.all(files.map((f) => readFile(join(dir, f), 'utf8')))).join('\n')
  return { files: files.length, counts: Object.fromEntries(WORDS.map((w) => [w, text.split(w).length - 1])) }
}
const total = (c) => Object.values(c.counts).reduce((a, b) => a + b, 0)

// 표 · 고르기 · 날짜를 한 번씩 쓰고 기다린다
async function visit(browser, origin, path, seeded) {
  const { context, outside, errors } = await openContext(browser, origin)
  if (seeded) await context.addInitScript(([k, v]) => location.protocol === 'http:' && (localStorage.getItem(k) ?? localStorage.setItem(k, v)), [FIRST_USE, twoDaysAgo()])
  const page = await context.newPage()
  await page.goto(`${origin}/${path}`)
  await page.getByText('둘째').click()
  await page.locator('vaadin-select').click()
  await page.getByRole('option', { name: '하나' }).click()
  await page.locator('vaadin-date-picker input').click()
  await page.locator('vaadin-date-picker[opened]').waitFor()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(WAIT)
  const names = await stored(page)
  const checker = await page.evaluate(() => 'usageStatsChecker' in (window.Vaadin ?? {}))
  await context.close()
  return { outside, errors, names, checker }
}

// 5 빌드한 어댑터를 연다 (VA14 · VA15): 실제 화면이 들어오는 길(@madeleine/ui-vaadin)로 칸 여덟을 남의 글과 함께
// 개발 모드는 표식을 심고 본다 (VA22): 빌드에서는 끄는 줄이 없어도 false로 나와, 꺼진 것만으로는 증거가 못 된다. 대조(끄는 줄을 뺀 빌드)는 button-check.mjs에 있다
const MARK = '표식'
async function visitBuilt(browser, origin) {
  const { context, outside, errors } = await openContext(browser, origin)
  await context.addInitScript(([k, v, mark]) => {
    if (location.protocol !== 'http:') return
    localStorage.setItem(k, v)
    window.Vaadin = { developmentMode: mark }
    const define = customElements.define.bind(customElements)
    customElements.define = (name, ...rest) => {
      if (name.startsWith('vaadin-')) window.__first ??= { name, mode: window.Vaadin?.developmentMode }
      define(name, ...rest)
    }
  }, [FIRST_USE, twoDaysAgo(), MARK])
  const page = await context.newPage()
  await page.goto(`${origin}/cells.html`)
  await page.locator('vaadin-date-picker input').waitFor()
  await page.locator('vaadin-select').click()
  await page.getByRole('option').nth(1).waitFor()
  const options = await page.getByRole('option').allInnerTexts()
  await page.getByRole('option').nth(1).click()
  await page.locator('textarea').fill('고친 글')
  await page.waitForTimeout(WAIT)
  const seen = await page.evaluate(() => ({ first: window.__first, ran: '__x' in window, made: document.querySelectorAll('#root :is(img, b)').length, cells: document.querySelectorAll('[data-ui-lib="vaadin"]').length, given: window.__given }))
  const names = await stored(page)
  await context.close()
  return { outside, errors, names, options, ...seen }
}

const list = (a) => (a.length ? a.join(', ') : '0')

const browser = await launch()
const servers = []
try {
  const on = await serve(true, 'on')
  const off = await serve(false, 'off')
  servers.push(on.server, off.server)

  const [a1, a2, c1, c2, v] = await Promise.all([
    visit(browser, on.origin, 'on.html', false),
    visit(browser, on.origin, 'on.html', true),
    visit(browser, off.origin, 'off.html', false),
    visit(browser, off.origin, 'off.html', true),
    visit(browser, off.origin, 'on.html', true),
  ])
  ok(a1.outside.length === 0 && a1.names.length === 0, '1 빈 저장소 · 장치 켬', `바깥 요청 ${list(a1.outside)} · 저장값 ${list(a1.names)}`)
  ok(a2.outside.length === 0 && a2.names.join() === `local:${FIRST_USE}`, '2 처음 쓴 날을 이틀 전으로 · 장치 켬', `바깥 요청 ${list(a2.outside)} · 저장값(심은 것 포함) ${list(a2.names)}`)
  ok(!a1.checker && !a2.checker, '  window.Vaadin.usageStatsChecker 없음')
  ok(a1.errors.length + a2.errors.length === 0, '  오류 0', list([...a1.errors, ...a2.errors]))
  ok(c1.names.includes('local:vaadin.statistics.basket'), '3 대조(장치 둘 다 뗌) · 빈 저장소에서 저장값이 생긴다', list(c1.names))
  const sent = c2.outside.filter((u) => new URL(u).hostname === 'tools.vaadin.com')
  ok(sent.length >= 1, '3 대조(장치 둘 다 뗌) · 이틀 전으로 심으면 전송 시도가 잡힌다 (끊음)', `${sent.length}번 ${list([...new Set(sent)])}`)

  ok(v.outside.length === 0 && v.names.join() === `local:${FIRST_USE}`, '3 alias만 풀렸을 때 statistics-off 한 줄이 혼자 막는다', `바깥 요청 ${list(v.outside)} · 저장값(심은 것 포함) ${list(v.names)}`)

  // 4 글자로 보기 — alias만 따로 잰다
  const devOn = await countWords(join(on.cacheDir, 'deps'))
  const devOff = await countWords(join(off.cacheDir, 'deps'))
  ok(devOn.files > 0 && total(devOn) === 0, '4 개발 서버의 미리 묶은 파일 (alias 켬)', `${devOn.files}개 파일 · ${JSON.stringify(devOn.counts)}`)
  ok(total(devOff) >= 1, '4 개발 서버, alias만 뺌 — 낱말이 나와야 한다', JSON.stringify(devOff.counts))
  const outDir = join(tmp, 'build')
  await vite.build({ ...config(true, join(tmp, 'build-cache')), build: { outDir, emptyOutDir: true, rolldownOptions: { input: join(FIXTURE, 'on.html') } } })
  const built = await countWords(outDir)
  ok(built.files > 0 && total(built) === 0, '4 임시 폴더에 지은 빌드 (alias 켬)', `${built.files}개 파일 · ${JSON.stringify(built.counts)}`)

  const cellsDir = join(tmp, 'cells')
  await vite.build({ ...config(true, join(tmp, 'cells-cache')), build: { outDir: cellsDir, emptyOutDir: true, rolldownOptions: { input: join(FIXTURE, 'cells.html') } } })
  const port = await freePort()
  const preview = await vite.preview({ configFile: false, envFile: false, root: FIXTURE, logLevel: 'error', build: { outDir: cellsDir }, preview: { host: '127.0.0.1', port, strictPort: true } })
  servers.push(preview)
  const b = await visitBuilt(browser, `http://127.0.0.1:${port}`)
  const words = await countWords(cellsDir)
  ok(total(words) === 0, '5 빌드한 어댑터의 낱말', JSON.stringify(words.counts))
  ok(b.cells === 8 && b.outside.length === 0 && b.names.join() === `local:${FIRST_USE}`, '5 빌드한 어댑터의 칸 여덟을 열고 15초', `칸 ${b.cells} · 바깥 요청 ${list(b.outside)} · 저장값(심은 것 포함) ${list(b.names)}`)
  ok(b.first?.mode === false, '5 첫 칸이 등록되는 순간 개발 모드가 꺼져 있다 (심은 표식이 바뀌었다)', JSON.stringify(b.first))
  ok(!b.ran && b.made === 0 && b.options.length === 2 && b.options.every((t) => t.includes('<img src=x')), "5 이름표 · 자리 글 · 값 · 선택지의 꺾쇠가 글자 그대로, 선택지의 component: 'img'도 요소가 되지 않는다", JSON.stringify({ ran: b.ran, made: b.made, options: b.options.length }))
  ok(b.given?.select === 'b' && b.given?.textarea === '고친 글', '5 고른 값 · 쓴 글이 폼으로 나온다', JSON.stringify(b.given))
  ok(b.errors.length === 0, '5 오류 0', list(b.errors))
} finally {
  await browser.close()
  for (const s of servers) await s.close()
  await rm(tmp, { recursive: true, force: true })
}

// 6 잠금 파일의 @vaadin/* 이름이 적어 둔 것과 같은가 (유료 · 유료가 섞인 이름 막기)
const namesIn = (lock) => [...new Set([...lock.matchAll(/^ {2}'(@vaadin\/[^@']+)@/gm)].map((m) => m[1]))].sort()
const allowed = (await readFile(join(PACKAGE, 'test/vaadin-names.txt'), 'utf8')).trim().split('\n').sort()
const lock = await readFile(join(ROOT, 'pnpm-lock.yaml'), 'utf8')
const differ = (names) => [...names.filter((n) => !allowed.includes(n)).map((n) => `+${n}`), ...allowed.filter((n) => !names.includes(n)).map((n) => `-${n}`)]
ok(differ(namesIn(lock)).length === 0, `6 잠금 파일의 @vaadin/* 이름 ${allowed.length}개`, `다른 것 ${list(differ(namesIn(lock)))}`)
ok(differ(namesIn(`${lock}\n  '@vaadin/grid-pro@25.3.7':\n`)).join() === '+@vaadin/grid-pro', '6 대조: 유료 이름 한 줄을 더한 가짜 잠금 파일은 떨어진다')

console.log(result.failed ? `\n실패 ${result.failed}` : '\n모두 통과')
process.exit(result.failed ? 1 : 0)
