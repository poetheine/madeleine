#!/usr/bin/env node
// 공통 버튼이 Vaadin으로 그려도 브라우저 버튼으로 그려도 같게 움직이나 (docs/spec/spec-button.md · docs/security/security-ui-vaadin.md VA20 · VA22 ~ VA26, 이슈 #172).
// 버튼 · 어댑터를 고치거나 Vaadin의 판을 올린 뒤 돌린다. 쓰는 법 (저장소 맨 위에서): pnpm --filter @madeleine/ui-vaadin check:button
// 임시 폴더에 짓고 자기 임시 서버(빈 번호)로 연다. 떠 있는 개발 서버는 건드리지 않는다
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
const tmp = await mkdtemp(join(tmpdir(), 'ui-vaadin-button-'))
const servers = []

// off = 끄는 줄을 뺀 대조
async function serve(name, off) {
  const outDir = join(tmp, name)
  const drop = { name: 'no-off', enforce: 'pre', transform: (_, id) => (id.endsWith('/ui-vaadin/src/statistics-off.ts') ? 'export {}' : null) }
  await vite.build({ configFile: false, envFile: false, root: FIXTURE, cacheDir: join(tmp, `${name}-cache`), logLevel: 'error', plugins: off ? [drop] : [], resolve: { alias: [STATISTICS_ALIAS] }, build: { outDir, emptyOutDir: true, rolldownOptions: { input: join(FIXTURE, 'button.html') } } })
  const port = await freePort()
  servers.push(await vite.preview({ configFile: false, envFile: false, root: FIXTURE, logLevel: 'error', build: { outDir }, preview: { host: '127.0.0.1', port, strictPort: true } }))
  return `http://127.0.0.1:${port}`
}

async function open(origin, query = '') {
  const { context, outside, errors } = await openContext(browser, origin)
  await context.addInitScript(([k, v, mark]) => {
    if (location.protocol !== 'http:') return
    localStorage.setItem(k, v)
    window.Vaadin = { developmentMode: mark, featureFlags: { mine: 1 } }
    const define = customElements.define.bind(customElements)
    customElements.define = (name, ...rest) => {
      if (name === 'vaadin-button') window.__at = window.Vaadin?.developmentMode
      define(name, ...rest)
    }
  }, [FIRST_USE, twoDaysAgo(), MARK])
  const page = await context.newPage()
  await page.goto(`${origin}/button.html${query}`)
  await page.locator('[data-t=one]').waitFor()
  return { page, context, outside, errors }
}

// 두 벌이 같은 답을 내야 하는 시험
async function behaves(origin, who) {
  const s = await open(origin, who === '브라우저' ? '?native' : '')
  const { page } = s
  const at = (t) => page.locator(`[data-t="${t}"]`)
  const took = async (fn) => {
    await page.evaluate(() => void (window.__log.length = 0))
    await fn()
    return (await page.evaluate(() => window.__log)).join()
  }
  const check = (name, got, want) => ok(got === want, `${who} · ${name}`, got === want ? '' : `${JSON.stringify(got)} (바란 것 ${JSON.stringify(want)})`)
  const key = (t, k) => took(async () => (await at(t).focus(), page.keyboard.press(k)))
  const held = (t, k) => took(async () => {
    await at(t).focus()
    for (let i = 0; i < 4; i++) await page.keyboard.down(k) // 첫 누름 뒤의 셋은 되풀이(repeat)
    await page.keyboard.up(k)
  })

  ok((await at('one').evaluate((e) => e.localName)) === (who === '브라우저' ? 'button' : 'vaadin-button'), `${who} · 그린 요소`)
  check('마우스 · Enter · Space에 한 번씩', [await took(() => at('one').click()), await key('one', 'Enter'), await key('one', 'Space')].join(' '), '하나 하나 하나')
  check('이름 · 상태 · data-* · id가 초점을 받는 요소에', JSON.stringify(await at('one').evaluate((e) => [e.id, e.dataset.off, e.getAttribute('aria-pressed'), document.activeElement === e])), '["one","false","true",true]')
  check('막힘: 마우스 · Enter · Space에 0', [await took(() => at('off').click({ force: true })), await key('off', 'Enter'), await key('off', 'Space')].join(''), '')
  check('막힘: 초점 · aria-disabled', JSON.stringify(await at('off').evaluate((e) => [document.activeElement === e, e.getAttribute('aria-disabled')])), '[true,"true"]')
  check('그린 뒤에 막혀도 같다', `${await at('busy').getAttribute('aria-disabled')} ${await took(() => at('busy').click({ force: true }))}`, 'true ')
  // 스페이스는 화면을 굴리는 글쇠이기도 하다
  await page.setViewportSize({ width: 600, height: 200 })
  const rolled = async (t) => {
    await at(t).focus()
    const from = await page.evaluate(() => scrollY)
    await page.keyboard.press('Space')
    return (await page.evaluate(async () => { for (let i = 0; i < 20; i++) await new Promise(requestAnimationFrame); return scrollY })) - from
  }
  check('스페이스에 화면이 구르지 않는다 (열린 것 · 막힌 것)', `${await rolled('one')} ${await rolled('off')}`, '0 0')
  await page.setViewportSize({ width: 1280, height: 720 })
  // VA25
  check('누르고 있는 Enter · Space는 한 번', [await held('one', 'Enter'), await held('one', 'Space')].join(' '), '하나 하나')
  for (const k of ['Enter', 'Space']) {
    const got = await held('open', k)
    check(`창을 연 ${k}를 누르고 있어도 창의 버튼은 0`, got, '열기')
  }
  // 초점 테두리: 글쇠로 온 것에만. 마우스로 누른 뒤 코드가 옮긴 초점에는 없다
  const ring = () => page.evaluate(() => { const c = getComputedStyle(document.activeElement); return [document.activeElement.dataset.t, c.outlineStyle, ...(c.outlineStyle === 'none' ? [] : [c.outlineWidth, c.outlineOffset])].join(' ') })
  await at('open').click()
  const byMouse = await ring()
  await page.keyboard.press('Shift+Tab')
  check('초점 테두리', `${byMouse} · ${await ring()}`, 'sure none · open solid 2px 1px')
  // VA26
  const url = page.url()
  const field = (name) => took(async () => (await page.getByLabel(`${name} 칸`).focus(), page.keyboard.press('Enter')))
  check('제출: 클릭 · Enter · Space', [await took(() => at('열린').click()), await key('열린', 'Enter'), await key('열린', 'Space')].join(' '), '열린 누름,열린 제출 열린 누름,열린 제출 열린 누름,열린 제출')
  check('제출: 칸에서 친 Enter에 한 번', (await field('열린')).split(',').filter((x) => x === '열린 제출').length, 1)
  check('막힌 제출: 클릭 · Enter · Space · 칸의 Enter에 0', [await took(() => at('막힌').click({ force: true })), await key('막힌', 'Enter'), await key('막힌', 'Space'), await field('막힌')].join(''), '')
  check('onClick이 막으면 제출하지 않는다', await took(() => at('멈춘').click()), '멈춘 누름')
  check('제출이 아닌 버튼은 제출하지 않는다', await took(() => page.locator('[data-form="열린"] .btn').first().click()), '열린 그냥')
  check('주소 그대로', page.url(), url)
  // VA24
  const text = await page.evaluate(() => ({ ran: '__x' in window, made: document.querySelectorAll('#root :is(img, b)').length, label: document.querySelector('[data-t=hostile]').textContent, name: document.querySelector('[data-t=named]').getAttribute('aria-label'), forged: document.querySelector('[data-t=forged]').textContent, tips: document.querySelectorAll('vaadin-tooltip, [slot=tooltip]').length }))
  check('남의 글 · 속인 innerHTML이 글자 그대로', JSON.stringify([text.ran, text.made, text.label.includes('<img src=x'), text.name.includes('<img src=x'), text.forged, text.tips]), '[false,0,true,true,"속임",0]')
  // 모양: 두 벌을 견준다
  const shape = await page.evaluate(() => [...document.querySelectorAll('[data-sizes] .btn')].map((e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return [r.width, r.height, c.fontSize, c.fontWeight, c.lineHeight, c.color, c.backgroundColor, c.borderTopColor, c.borderTopWidth, c.opacity, c.boxShadow, c.cursor, ...[...e.querySelectorAll('svg')].map((i) => { const b = i.getBoundingClientRect(); return `${b.x - r.x},${b.y - r.y},${b.width}` })].join(' ') }))
  const unknown = s.errors.filter((e) => !/React does not recognize|innerHTML|outerHTML/.test(e)) // 속인 시험의 경고
  ok(unknown.length === 0, `${who} · 오류 0`, list(unknown))
  return { ...s, shape }
}

const browser = await launch()
try {
  const on = await serve('on', false)
  const bare = await serve('bare', true)
  const native = await behaves(on, '브라우저')
  const vaadin = await behaves(on, 'Vaadin')
  const differ = vaadin.shape.filter((v, i) => v !== native.shape[i])
  ok(vaadin.shape.length === 30 && differ.length === 0, '모양: 크기 셋 × 열의 폭 · 높이 · 글자 · 색 · 테두리 · 아이콘 자리가 같다', differ.length ? `${differ.length}개 ${differ[0]}` : `${vaadin.shape.length}개`)

  // VA20 · VA22
  const a = await vaadin.page.evaluate(() => [window.__at, window.Vaadin.featureFlags.mine, Object.keys(window.Vaadin.featureFlags).filter((k) => window.Vaadin.featureFlags[k] === true)])
  ok(a[0] === false, 'VA22 버튼이 등록되는 순간 개발 모드가 꺼져 있다 (심은 표식이 바뀌었다)', JSON.stringify(a[0]))
  ok(a[1] === 1 && a[2].join() === 'accessibleDisabledButtons', 'VA23 켠 깃발은 하나, 있던 깃발은 남는다', JSON.stringify(a))
  const c = await open(bare)
  const left = await c.page.evaluate(() => window.__at)
  ok(left === MARK, 'VA22 대조: 끄는 줄을 뺀 빌드는 표식이 남는다', JSON.stringify(left))
  await vaadin.page.waitForTimeout(15_000) // 통계는 처음 쓴 날이 하루를 넘으면 10초 안에 보낸다
  const names = await stored(vaadin.page)
  ok(vaadin.outside.length === 0 && names.join() === `local:${FIRST_USE}`, 'VA22 이틀 전으로 심고 15초', `바깥 요청 ${list(vaadin.outside)} · 저장값(심은 것 포함) ${list(names)}`)
} finally {
  await browser.close()
  for (const s of servers) await s.close()
  await rm(tmp, { recursive: true, force: true })
}
console.log(result.failed ? `\n실패 ${result.failed}` : '\n모두 통과')
process.exit(result.failed ? 1 : 0)
