#!/usr/bin/env node
// 양쪽 번짐: Vaadin이 우리 화면을 바꾸지 않는가 · 우리 전역이 Vaadin을 깨지 않는가 (docs/plan/plan-ui-library-side-by-side.md 4-1절,
// docs/security/security-ui-vaadin.md 6절 5 · 7). 판을 올리거나 앱의 전역 CSS를 고친 뒤 다시 돌린다.
//
// 쓰는 법 (저장소 맨 위에서, 개발 서버 43722가 떠 있을 때):
//   node packages/ui-vaadin/test/spill-check.mjs            견주기. 다르면 끝 코드 1
//   node packages/ui-vaadin/test/spill-check.mjs --write    문서에 생긴 이름을 test/globals.json에 새로 적는다 (앞머리 검사는 그대로 하므로, 적기 전에 늘어난 줄을 사람이 본다)
//
// /api 요청은 모두 지어낸 빈 응답이다. 쓰는 사이트(43712 · 43713)는 열지 않는다. 서버는 띄우지도 끄지도 않는다
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { FIRST_USE, launch, openContext, PACKAGE, reporter, ROOT, stored, twoDaysAgo } from './lib.mjs'

const ORIGIN = 'http://127.0.0.1:43722'
const TRIAL = '/cns/dev/plan/ui-library-trial?s=one'
// 이웃 화면: 표본 시안 셋 · Ligand 시험 · 셸만 있는 화면
const NEIGHBOURS = ['/cns/dev/plan/sample-table', '/cns/dev/plan/sample-card-grid', '/cns/dev/plan/sample-list-detail', '/cns/dev/ligand', '/cns/dev/shell-bare']
// 실제 화면: Vaadin이 처음 들어간 글 화면(#142 걸음 4)을 고치다 나온 뒤의 홈 · 책 (docs/plan/plan-primeui-out.md 8절). 글은 지어낸 것
const REAL = ['/gliam/writer/today', '/gliam/writer/books']
// 스스로 Vaadin 칸을 그리는 화면 (#142 걸음 5). 한 번 열면 그 쪽에도 Vaadin이 실려 견줌이 무뎌진다 → 문서의 이름까지 센 뒤 맨 나중에 본다
const WITH_VAADIN = ['/gliam/writer/books/mock-book/posts', '/cns/dev/plan/sample-form']
const POST = '/gliam/writer/books/mock-book/posts/brunch/1'
const BOOKS = { root: '', source: '', books: [{ id: 'mock-book', title: '목업 책', status: 'drafting', version: '0', path: '', hasManifest: true, importedAt: null, fresh: true, pendingEdits: 0 }] }
const MANIFEST = { title: '목업 책', groups: [{ title: '목업 묶음', kind: 'magazine', slug: 'mock', url: null, include: true, posts: [{ key: 'mock-1', title: '목업 글', episode: 1, brunch: { no: 1, url: 'https://example.com', published: null, fileName: null, fixed: true }, file: null, authorship: 'author', checks: null, description: '' }] }] }
const HOME = JSON.parse(await readFile(join(ROOT, 'schemas/pages/writer/home.json'), 'utf8'))
const PREFIX = /^--_?(lumo-)?vaadin-/
const GLOBALS = join(PACKAGE, 'test/globals.json')
// 앞머리가 없는 이름은 여기에 까닭과 함께 적은 것만 (기획안 정할 것 2 "앞머리가 붙은 것만")
const NO_PREFIX = {
  // 화면 가장자리를 비우는 값. 우리 코드는 이 이름을 쓰지 않는다
  vars: /^--safe-area-inset-/,
  // Lit이 스스로 적는 판 번호 · 쓰는 도구의 경고 목록
  window: /^(lit|reactiveElement)/,
}

// 견줄 때 빼는 것: 차례가 흔들리는 메시지 줄 · 모양이 없는 head · Vaadin이 body 끝에 하나 두는 화면 읽기 알림 칸(보이지 않음, a11y-base announce.js)
const NOISE = 'head, script, .message-roll, body > div[aria-live]'

// Vaadin(themable-mixin css-property-observer.js)이 변수의 바뀜을 알려고 html에 두는 안 보이는 ::before. 따로 본다
// 두 쪽이 실은 부품이 다르면 지켜보는 변수의 이름만 다르다
const htmlBefore = (d) => d === '0>html::before 생김' || d.startsWith('0>html::before {transition-property: --_lumo-vaadin-')

const result = reporter()
const ok = result.check
const list = (a, max = 8) => (a.length ? `${a.slice(0, max).join(' | ')}${a.length > max ? ` … 모두 ${a.length}` : ''}` : '0')

// 문서에 거는 것을 처음부터 적어 둔다 + 난수를 고정해 메시지 줄의 차례가 흔들리지 않게
function watch() {
  let n = 1
  Math.random = () => (n = (n * 16807) % 2147483647) / 2147483647
  const seen = { tags: [], registered: [], listeners: [] }
  Object.defineProperty(window, '__seen', { value: seen, enumerable: false })
  const define = customElements.define.bind(customElements)
  customElements.define = (name, ...rest) => (seen.tags.push(name), define(name, ...rest))
  const register = CSS.registerProperty.bind(CSS)
  CSS.registerProperty = (d) => (seen.registered.push(d.name), register(d))
  const add = EventTarget.prototype.addEventListener
  EventTarget.prototype.addEventListener = function (type, ...rest) {
    const where = this === window || this === undefined ? 'window' : this === document ? 'document' : this === document.documentElement ? 'html' : this === document.body ? 'body' : null
    if (where) seen.listeners.push(`${where}:${type}`)
    return add.call(this ?? window, type, ...rest)
  }
}

// 요소마다 실제로 적용된 모양 전부 (변수 자체는 빼고 — 변수가 바꾼 결과는 다른 속성에 나온다). skip 안쪽은 빼고, geometry를 빼면 크기 · 자리 값은 보지 않는다 (내용의 높이가 달라지는 자리)
function snapshot({ skip, geometry, root = 'html', only }) {
  const SIZE = /(^|-)(width|height|inline-size|block-size|origin|top|bottom|left|right|inset-block-start|inset-block-end|inset-inline-start|inset-inline-end|grid-template-rows|grid-template-columns|transform)$/
  const out = {}
  const read = (el, pseudo) => {
    const style = getComputedStyle(el, pseudo)
    const values = []
    for (const name of style) if (!name.startsWith('--') && (geometry || !SIZE.test(name))) values.push(`${name}: ${style.getPropertyValue(name)}`)
    return values.join('\n')
  }
  const walk = (el, path, inside) => {
    if (skip && el.matches(skip)) return
    const here = `${path}>${el.localName}${el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/)[0]}` : ''}`
    const now = inside || !only || el.matches(only)
    if (now) {
      out[here] = read(el)
      for (const p of ['::before', '::after']) {
        if (!['none', 'normal'].includes(getComputedStyle(el, p).content)) out[here + p] = read(el, p)
      }
    }
    if (el.shadowRoot && only) [...el.shadowRoot.children].forEach((c, i) => c.localName !== 'style' && walk(c, `${here}#${i}`, now))
    ;[...el.children].forEach((c, i) => walk(c, `${here}[${i}]`, now))
  }
  document.querySelectorAll(root).forEach((el, i) => walk(el, String(i), false))
  return out
}

function compare(a, b) {
  const out = []
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const short = key.split('>').slice(-2).join('>')
    if (!a[key] || !b[key]) out.push(`${short} ${a[key] ? '없어짐' : '생김'}`)
    else if (a[key] !== b[key]) {
      const [x, y] = [a[key].split('\n'), b[key].split('\n')]
      x.forEach((line, i) => line !== y[i] && out.push(`${short} {${line} → ${y[i].slice(y[i].indexOf(': ') + 2)}}`))
    }
  }
  return out
}

// 문서에 깔린 이름. 우리 경계([data-ui-lib]) 안에 적은 것은 문서 전체가 아니므로 뺀다
function globals() {
  const found = { vars: new Set(), atRules: new Set() }
  const visit = (rules) => {
    for (const rule of rules) {
      if (rule instanceof CSSPropertyRule) found.atRules.add(`@property ${rule.name}`)
      else if (rule instanceof CSSKeyframesRule) found.atRules.add(`@keyframes ${rule.name}`)
      else if (rule instanceof CSSFontFaceRule) found.atRules.add('@font-face')
      if (rule instanceof CSSStyleRule && /(^|[\s,])(html|:root|:host|\*|body)/.test(rule.selectorText)) for (const name of rule.style) if (name.startsWith('--')) found.vars.add(name)
      if (rule.cssRules) visit(rule.cssRules)
    }
  }
  for (const sheet of [...document.styleSheets, ...document.adoptedStyleSheets]) visit(sheet.cssRules)
  return {
    vars: [...found.vars],
    atRules: [...found.atRules],
    window: Object.getOwnPropertyNames(window),
    tags: window.__seen.tags,
    registered: window.__seen.registered,
    listeners: window.__seen.listeners,
  }
}

const rootState = () =>
  ['documentElement', 'body'].flatMap((k) => [...document[k].attributes].filter((a) => a.value).map((a) => `${k}.${a.name}=${a.value}`)).concat(`color-scheme=${getComputedStyle(document.documentElement).colorScheme}`, `scrollbar=${getComputedStyle(document.documentElement).scrollbarColor}`)

const browser = await launch()
async function open(path, options = {}) {
  const ctx = await openContext(browser, ORIGIN, { viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', ...options })
  await ctx.context.route(
    (u) => u.pathname.startsWith('/api/'),
    (r) => {
      const path = new URL(r.request().url()).pathname
      if (path.endsWith('/stream')) return r.fulfill({ status: 200, contentType: 'text/event-stream', body: ': ok\n\n' })
      const body = path === '/api/books' ? BOOKS : path === '/api/books/mock-book/manifest' ? MANIFEST  : path === '/api/pages' ? { pages: [], homes: [HOME], errors: [] } : path === '/api/books/mock-book/edits' ? [] : path === '/api/sets' ? { from: 'file', sets: [], dropped: 0 } : path === '/api/agents/events' ? { events: [] } : path === '/api/portal/personas' || path.startsWith('/api/data/') ? [] : {}
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
    },
  )
  await ctx.context.addInitScript(watch)
  if (options.seed) await ctx.context.addInitScript(([k, v]) => location.protocol === 'http:' && (localStorage.getItem(k) ?? localStorage.setItem(k, v)), [FIRST_USE, twoDaysAgo()])
  const page = await ctx.context.newPage()
  await page.goto(ORIGIN + path)
  await settle(page)
  return { ...ctx, page }
}
const settle = async (page) => {
  await page.locator('#root *').first().waitFor()
  // 작가 상태바의 'writing: 읽는 중'은 지어낸 응답에서는 끝나지 않는다
  await page.waitForFunction(() => !document.body.innerText.replace('writing: 읽는 중', '').includes('읽는 중'))
  await page.waitForTimeout(700)
}
// 앱 안에서 옮겨 간다 (새로 읽지 않으므로 앞에서 등록된 것이 남는다)
const go = async (page, path) => {
  await page.evaluate((p) => {
    history.pushState(null, '', p)
    dispatchEvent(new PopStateEvent('popstate', { state: null }))
  }, path)
  await settle(page)
}
// Vaadin의 펼침 판 · 서랍 · 확인 창을 한 번씩 연다 → 열 때만 생기는 듣기 · 스타일까지 잡는다
async function useVaadin(page) {
  const form = page.locator('[data-lib="vaadin"] .ult-block').first()
  await form.locator('vaadin-select').click()
  await page.getByRole('option', { name: '메모' }).click()
  await form.locator('vaadin-date-picker input').click()
  await page.locator('vaadin-date-picker[opened]').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('vaadin-menu-bar-button').first().click()
  await page.getByRole('menuitemcheckbox').or(page.getByRole('menuitem')).filter({ hasText: '부모' }).last().click()
  await page.getByRole('button', { name: '서랍 열기' }).click()
  await page.getByText('서랍 안에서 펼침 판을').waitFor()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '확인 창 열기' }).click()
  await page.getByText('이 줄을 휴지통으로 보낼까?').waitFor()
  await page.keyboard.press('Escape')
  await page.mouse.move(0, 0) // 누른 자리에 남은 마우스가 이웃 화면의 단추에 올라가 '바뀐 값'으로 잡히지 않게
  await page.waitForTimeout(500)
}

try {
  if (!(await fetch(`${ORIGIN}/@vite/env`).then((r) => r.ok, () => false))) throw new Error('개발 서버 43722가 떠 있지 않다')

  // ── ① 이웃 화면: native 시험 화면을 다녀온 뒤 ↔ Vaadin을 쓰고 다녀온 뒤 ──
  const plain = await open(`${TRIAL}&lib=native`)
  const rootBefore = await plain.page.evaluate(rootState)
  const used = await open(`${TRIAL}&lib=vaadin`, { seed: true })
  await useVaadin(used.page)
  const rootAfter = await used.page.evaluate(rootState)
  ok(rootBefore.join() === rootAfter.join(), '① html · body의 속성 · 밝기 모드 · 스크롤바 색 (펼침 판을 닫은 뒤)', rootAfter.join(' '))

  const probe = await used.page.evaluate(() => {
    const s = getComputedStyle(document.documentElement, '::before')
    return s.content === 'none' ? '없음' : [s.position, s.visibility, s.top, s.left].join(' ')
  })
  ok(['없음', 'absolute hidden -9999px -9999px'].includes(probe), '① html::before는 없거나 안 보이고 자리를 차지하지 않는다', probe)

  // 시험 화면에서 Vaadin 밖의 요소 (내용 높이가 달라지므로 크기 값은 빼고)
  const outside = { skip: `.ult-stage, .ult-controls, #verdicts, ${NOISE}`, geometry: false, root: 'body' }
  const aside = compare(await plain.page.evaluate(snapshot, outside), await used.page.evaluate(snapshot, outside))
  ok(aside.length === 0, '① 시험 화면에서 Vaadin 밖의 요소', `바뀐 값 ${list(aside)}`)

  // 글 화면: 한쪽은 보기만, 한쪽은 고치기로 Vaadin 칸을 쓰고 취소한다
  for (const { page } of [plain, used]) await go(page, POST)
  await used.page.getByRole('button', { name: '고치기' }).click()
  await used.page.locator('.post vaadin-select').first().click()
  await used.page.getByRole('option', { name: '보류' }).click()
  await used.page.getByRole('button', { name: '취소' }).click()
  ok(!(await plain.page.evaluate(() => [...document.querySelectorAll('.post *')].some((e) => e.localName.startsWith('vaadin-')))), '① 글 화면의 보기에는 Vaadin 태그가 없다')
  await used.page.mouse.move(0, 0)

  const neighbours = async (paths) => {
    for (const path of paths) {
      const shots = []
      for (const { page } of [plain, used]) {
        await go(page, path)
        shots.push(await page.evaluate(snapshot, { skip: NOISE, geometry: true }))
      }
      const diff = compare(...shots).filter((d) => !htmlBefore(d))
      ok(Object.keys(shots[0]).length > 20 && diff.length === 0, `① 이웃 ${path}`, `요소 ${Object.keys(shots[0]).length} · 바뀐 값 ${list(diff)}`)
    }
  }
  await neighbours([...REAL, ...NEIGHBOURS])

  // 대조: 일부러 우리 화면을 물들이면 잡히는가
  const clean = await used.page.evaluate(snapshot, { skip: NOISE, geometry: true })
  await used.page.addStyleTag({ content: 'button { letter-spacing: 1px }' })
  const dirty = compare(clean, await used.page.evaluate(snapshot, { skip: NOISE, geometry: true }))
  ok(dirty.length > 0, '① 대조: 전역 button 규칙 하나를 더하면 잡힌다', `바뀐 값 ${dirty.length}`)
  await used.page.evaluate(() => document.head.lastElementChild.remove())

  // ── 문서에 새로 생긴 이름 ──
  // 앞쪽(plain)에는 아직 Vaadin이 없다. 두 쪽 모두 같은 화면들을 다녀온 뒤다 → PrimeUI 부품이 늦게 까는 변수는 양쪽에 있어 빠진다
  await go(plain.page, `${TRIAL}&lib=native`)
  const before = await plain.page.evaluate(globals)
  await go(used.page, `${TRIAL}&lib=vaadin`)
  const after = await used.page.evaluate(globals)
  const grown = {}
  for (const key of Object.keys(after)) grown[key] = [...new Set(after[key].filter((n) => !before[key].includes(n)))].sort()
  if (process.argv.includes('--write')) await writeFile(GLOBALS, `${JSON.stringify(grown, null, 1)}\n`)
  const known = JSON.parse(await readFile(GLOBALS, 'utf8'))
  for (const key of Object.keys(grown)) {
    const extra = grown[key].filter((n) => !known[key].includes(n))
    const gone = known[key].filter((n) => !grown[key].includes(n))
    ok(extra.length === 0, `① 문서의 ${key}: 적어 둔 목록 밖의 것`, `새로 생긴 것 ${grown[key].length} · 목록 밖 ${list(extra)}${gone.length ? ` · 목록에만 있음 ${list(gone)}` : ''}`)
  }
  const bare = [
    ...grown.vars.filter((n) => !PREFIX.test(n) && !NO_PREFIX.vars.test(n)),
    ...grown.registered.filter((n) => !PREFIX.test(n)),
    ...grown.tags.filter((n) => !n.startsWith('vaadin-')),
    ...grown.atRules.filter((n) => !/^@(property --_?vaadin-|keyframes vaadin-)/.test(n)),
    ...grown.window.filter((n) => n !== 'Vaadin' && !NO_PREFIX.window.test(n)),
  ]
  ok(bare.length === 0, '① 앞머리가 없는데 까닭을 적지 않은 이름', list(bare))

  await neighbours(WITH_VAADIN)
  await go(used.page, `${TRIAL}&lib=vaadin`)

  // ── ② 우리 전역 → Vaadin: 같은 화면에서 전역 CSS를 끄고 Vaadin의 안쪽(Shadow DOM)과 슬롯을 견준다 ──
  const scope = { skip: '.sr-only, svg', geometry: false, root: '.ult-stage', only: '[data-ui-lib="vaadin"] :is([class*="vaadin"], *):not(.ult-status)' }
  const withOurs = await used.page.evaluate(snapshot, scope)
  const turnedOff = await used.page.evaluate(() => {
    const off = []
    for (const style of document.querySelectorAll('style')) {
      const id = style.dataset.viteDevId ?? style.dataset.primereactStyleId ?? ''
      const keep = style.id.startsWith('vaadin') || /tokens\.css|ligand\.css|ui-vaadin|ui-library-trial/.test(id) || (!id && !/\.p-|--p-/.test(style.textContent.slice(0, 5000)))
      if (!keep) (style.sheet.disabled = true), off.push(id.split('/').slice(-3).join('/') || '(PrimeUI)')
    }
    return off
  })
  await used.page.waitForTimeout(400)
  const withoutOurs = await used.page.evaluate(snapshot, scope)
  const all = compare(withoutOurs, withOurs)
  const boxed = all.filter((d) => d.includes('{box-sizing: '))
  const leak = all.filter((d) => !boxed.includes(d))
  const kinds = [...new Set(leak.map((d) => d.replace(/^.*>/, '').replace(/#\d+|\[\d+\]/g, '')))]
  const shadow = Object.keys(withOurs).filter((k) => k.includes('#')).length
  ok(turnedOff.some((n) => n.includes('base.css')), '② 전역 CSS를 실제로 껐다', `${turnedOff.length}개 (base.css 포함)`)
  ok(shadow > 100 && kinds.length === 0, '② 우리 전역이 바꾼 Vaadin 안의 값', `본 요소 ${Object.keys(withOurs).length}(Shadow DOM 안 ${shadow}) · 다른 값 ${leak.length} · 갈래 ${list(kinds, 20)} · 상자 크기(* 규칙, 알고 두는 것) ${boxed.length}`)

  // ── 통계 (보안 6절 5): 처음 쓴 날을 이틀 전으로 심고, native 화면의 저장값과 견준다 ──
  await used.page.waitForTimeout(12_000)
  const extraStored = (await stored(used.page)).filter((n) => n !== `local:${FIRST_USE}`)
  const plainStored = await stored(plain.page)
  ok(used.outside.length === 0, '바깥 요청 (43722, 처음 쓴 날 이틀 전)', list(used.outside))
  ok(extraStored.every((n) => plainStored.includes(n)), 'Vaadin 때문에 생긴 저장값', list(extraStored.filter((n) => !plainStored.includes(n))))
  ok(!(await used.page.evaluate(() => 'usageStatsChecker' in window.Vaadin)), 'window.Vaadin.usageStatsChecker 없음')
  ok(used.errors.length === 0, '콘솔 · 페이지 오류 (Vaadin)', list([...new Set(used.errors)]))

  // ── 꺾쇠 글 (보안 6절 7) ──
  const markup = await open(`${TRIAL}&lib=vaadin&markup=1`)
  await markup.page.locator('vaadin-select').first().click()
  const found = await markup.page.evaluate(() => ({
    ran: '__x' in window,
    images: document.querySelectorAll('.ult-stage img').length,
    shown: [...document.querySelectorAll('vaadin-grid-cell-content, vaadin-select-item')].filter((e) => e.textContent.trim().startsWith('<img src=x')).length,
  }))
  ok(!found.ran && found.images === 0 && found.shown >= 4, '꺾쇠 글이 글자 그대로 (셀 둘 · 머리 · 고르기 항목)', JSON.stringify(found))
} finally {
  await browser.close()
}
console.log(result.failed ? `\n실패 ${result.failed}` : '\n모두 통과')
process.exit(result.failed ? 1 : 0)
