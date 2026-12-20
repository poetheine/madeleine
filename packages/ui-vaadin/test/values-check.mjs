#!/usr/bin/env node
// 같은 값을 native · PrimeUI · Vaadin 칸에 넣고, 같은 손짓에 나오는 값을 견준다 (docs/security/security-ui-vaadin.md 10-4절 · VA17, 이슈 #142 걸음 5의 앞 준비).
// 어댑터나 라이브러리의 판을 고친 뒤 다시 돌린다.
//
// 쓰는 법 (저장소 맨 위에서):
//   pnpm --filter @madeleine/ui-vaadin check:values              다르면 끝 코드 1
//   pnpm --filter @madeleine/ui-vaadin check:values --write      세 라이브러리의 답을 test/values.json에 새로 적는다 (적기 전에 달라진 줄을 사람이 본다)
//
// test/values.json = 장면마다 라이브러리 셋의 답: "처음 보이는 것 → 끝에 보이는 것 | 폼의 값 | 저장된 값". 답이 갈리는 곳도 그대로 적는다 — 어느 쪽이 맞는지는 이 시험이 정하지 않는다.
// 저장소 밖 임시 폴더에 지어서 빈 번호로 연다 (떠 있는 개발 서버를 쓰지 않는다). 값은 모두 지어낸 것이고 마우스와 글쇠로만 넣는다
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { STATISTICS_ALIAS } from '../src/statistics-alias.ts'
import { freePort, launch, loadVite, openContext, PACKAGE, reporter, ROOT } from './lib.mjs'

const LEDGER = join(PACKAGE, 'test/values.json')
const LIBRARIES = ['native', ...(existsSync(join(ROOT, 'packages/ui-primeui')) ? ['primeui'] : []), 'vaadin'] // PrimeUI는 폴더가 있을 때만
const HTML = '<img src=x onerror="window.__x=1"><b>굵게</b>'
const LONG = '긴'.repeat(5000)
const result = reporter()
const check = result.check
const brief = (v) => (v === undefined ? '없음' : JSON.stringify(v).replaceAll(LONG, '긴×5000').replaceAll(JSON.stringify(HTML).slice(1, -1), '‹꺾쇠›'))

const vite = await loadVite()
const tmp = await mkdtemp(join(tmpdir(), 'ui-vaadin-values-'))
const common = { configFile: false, envFile: false, root: join(PACKAGE, 'test/fixture'), logLevel: 'error' }
const browser = await launch()
let server
let origin
const trouble = []

async function open(options) {
  const { context, outside, errors } = await openContext(browser, origin, options)
  const page = await context.newPage()
  page.setDefaultTimeout(4000)
  // 시험에는 PrimeUI의 열쇠를 주지 않는다 → 그 안내 한 줄만 뺀다
  page.on('console', (m) => m.type() === 'warning' && !m.text().includes('license is not configured') && errors.push(`경고: ${m.text()}`))
  await page.goto(`${origin}/values.html`)
  await page.waitForFunction(() => '__mount' in window)
  return { page, close: async () => (trouble.push(...outside, ...errors), context.close()) }
}
async function mount(page, lib, schema, value) {
  await page.evaluate(([l, s, v]) => window.__mount(l, s, v), [lib, schema, value])
  await page.locator(lib === 'vaadin' ? '[data-ui-lib="vaadin"]' : '#root .lig-field > :not(#save)').first().waitFor()
  await page.waitForTimeout(50)
}
const seen = (page) => page.evaluate(() => window.__seen)
// 저장을 쉬지 않고 두 번 누른다: 달력이나 펼침 판이 열려 있으면 첫 번째는 그것을 닫기만 한다. 다 닫히기(120ms) 전에 저장되는 길을 본다
async function save(page) {
  const { x, y, width, height } = await page.locator('#save').boundingBox()
  for (let i = 0; i < 2; i++) await page.mouse.click(x + width / 2, y + height / 2)
}
const box = (page) => page.locator('#root input, #root textarea').first()
const says = (page) => page.locator('[role="alert"]').allInnerTexts().then((a) => a.join())

// ── 라이브러리마다 다른 손짓 ──
async function pick(page, lib, type, label) {
  if (type !== 'select') return page.locator({ vaadin: ':is(vaadin-radio-button, vaadin-checkbox) label' }[lib] ?? 'label').filter({ hasText: label }).first().click()
  if (lib === 'native') return page.locator('select').selectOption(await page.locator('option').filter({ hasText: label }).first().getAttribute('value'))
  await (lib === 'vaadin' ? page.locator('vaadin-select') : page.locator('[role="combobox"]')).click()
  await page.getByRole('option').filter({ hasText: label }).first().click()
}
// 있던 글을 지우고 친다. 브라우저의 날짜 칸은 달 · 날 · 해를 따로 받는다 (headless Chromium은 늘 미국 차례다)
async function retype(page, lib, type, text) {
  if (type === 'date' && lib === 'native') {
    await box(page).focus()
    const [year, month, date] = text ? text.split('-') : []
    for (const part of [month, date, year]) {
      await page.keyboard.press('Backspace')
      if (text && part) await page.keyboard.type(part)
      else await page.keyboard.press('ArrowRight')
    }
    return
  }
  await box(page).click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('Backspace')
  if (text) await page.keyboard.type(text)
}
// 눈에 보이는 것: 고르기는 칸의 글 · 묶음은 켜진 것의 이름 · 나머지는 입력 칸의 글. +는 옛 값으로 덧붙인 글, [ ]는 자리 글
const shown = (page, type) =>
  page.evaluate((t) => {
    const root = document.querySelector('#root .lig-field')
    if (t === 'select') {
      const native = root.querySelector('select')
      return native ? (native.selectedOptions[0]?.textContent ?? '') : root.querySelector('vaadin-select-value-button, [role="combobox"]').textContent.trim()
    }
    if (t.endsWith('group')) return [...[...root.querySelectorAll('input:checked')].map((i) => i.closest('label, vaadin-checkbox, vaadin-radio-button').textContent.trim()), ...[...root.querySelectorAll('.ui-vaadin-old')].map((e) => `+${e.textContent}`)].join(', ')
    const input = root.querySelector('input, textarea')
    return input.validity.badInput ? '(읽지 못할 글)' : input.value || (input.placeholder && `[${input.placeholder}]`)
  }, type)

// ── 장면: [이름, 스키마, 처음 값, 손짓?] ──
const field = (type, more) => ({ key: 'x', type, label: '칸', ...more })
const options = [{ label: '정하지 않음', value: '' }, { label: '영', value: 0 }, { label: '가나', value: 'a' }, { label: `${HTML}이름`, value: HTML }, { label: '긴 값', value: LONG }]
const scenes = []
const opens = (name, schema, values) => values.forEach((v) => scenes.push([`${name} · 열고 저장 · ${brief(v)}`, schema, v]))
const picks = (name, schema, from, labels) => labels.forEach((l) => scenes.push([`${name} · ${brief(from)}에서 "${l}" 누름`, schema, from, (p, lib) => pick(p, lib, schema.type, l)]))
const types = (name, schema, from, texts) => texts.forEach((t) => scenes.push([`${name} · ${brief(from)}를 지우고 ${t ? `"${t === HTML ? '‹꺾쇠›' : t}" 침` : '저장'}`, schema, from, (p, lib) => retype(p, lib, schema.type, t)]))
for (const [name, type] of [['고르기', 'select'], ['하나 고르기', 'radio-group']]) {
  opens(name, field(type, { options }), [undefined, null, '', 0, '0', 'gone', HTML, LONG])
  picks(name, field(type, { options }), 'a', ['정하지 않음', '영', '이름', '긴 값'])
  picks(name, field(type, { options }), 'gone', ['정하지 않음'])
}
opens('여럿 고르기', field('checkbox-group', { options }), [undefined, null, [], ['', 0], ['gone', HTML]])
picks('여럿 고르기', field('checkbox-group', { options }), ['gone', 'a'], ['정하지 않음', '영', '가나'])
for (const [name, type] of [['글', 'text'], ['여러 줄', 'textarea']]) {
  opens(name, field(type), [undefined, null, '', 0, HTML, LONG])
  types(name, field(type), 'a', ['', HTML])
}
const decimal = field('number', { maxFractionDigits: 2 })
const whole = field('number', { min: 10, max: 99 })
opens('수', decimal, [undefined, null, '', 0, -3, 12.345])
types('수', decimal, 12.5, ['', '0', '-3', '1.05', '1.0', '007', '12.5e', '-', 'abc', '1e3', '12.345', '99999999999999999999'])
opens('수 (10 ~ 99)', whole, [500])
types('수 (10 ~ 99)', whole, 12, ['5', '35', '300', '1.5', '-1'])
const day = field('date', { minDate: '2026-01-01', maxDate: '2026-12-31' })
opens('날짜 (2026년)', day, [undefined, null, '', '2026-01-02', '2026-01-02T15:00:00Z', '2026-02-30', '2030-01-01'])
types('날짜 (2026년)', day, '2026-01-02', ['', '2026-12-17', '2026-02-30', '2027-01-05', 'abc'])

async function answers(lib) {
  const { page, close } = await open()
  const out = {}
  for (const [name, schema, value, act] of scenes) {
    await mount(page, lib, schema, value)
    const before = await shown(page, schema.type)
    await act?.(page, lib)
    await save(page)
    await page.waitForTimeout(schema.type === 'date' ? 250 : 50)
    const s = await seen(page)
    const after = await shown(page, schema.type)
    out[name] = `${before === after ? before : `${before} → ${after}`} | ${brief(s.value)} | ${s.stops ? '저장 멈춤' : brief(s.saved)}`.replaceAll(HTML, '‹꺾쇠›').replaceAll(LONG, '긴×5000')
    if (!act && s.sent.length) check(false, `${lib} · ${name}: 열기만 했는데 값을 보냈다`, brief(s.sent))
    if (s.stops && lib === 'vaadin' && !(await says(page))) check(false, `${name}: 멈췄는데 까닭이 안 보인다`)
  }
  check(!(await page.evaluate(() => '__x' in window)), `${lib}: 꺾쇠 글이 실행되지 않는다`)
  await close()
  return out
}

try {
  const alias = [STATISTICS_ALIAS]
  await vite.build({ ...common, cacheDir: join(tmp, 'cache'), resolve: { alias }, build: { outDir: join(tmp, 'out'), rolldownOptions: { input: join(common.root, 'values.html') } } })
  const port = await freePort()
  server = await vite.preview({ ...common, build: { outDir: join(tmp, 'out') }, preview: { host: '127.0.0.1', port, strictPort: true } })
  origin = `http://127.0.0.1:${port}`

  // ── 세 라이브러리의 답 ──
  const got = await Promise.all(LIBRARIES.map(answers))
  const table = Object.fromEntries(scenes.map(([name]) => [name, Object.fromEntries(LIBRARIES.map((lib, i) => [lib, got[i][name]]))]))
  const before = JSON.parse(await readFile(LEDGER, 'utf8'))
  // PrimeUI 폴더가 없는 곳에서 적어도 그 답은 남는다
  const wrote = process.argv.includes('--write') ? Object.fromEntries(Object.entries(table).map(([name, row]) => [name, { ...before[name], ...row }])) : before
  if (wrote !== before) await writeFile(LEDGER, `${JSON.stringify(wrote, null, 2)}\n`)
  const differ = [...new Set([...Object.keys(table), ...Object.keys(wrote)])].flatMap((n) => LIBRARIES.filter((l) => table[n]?.[l] !== wrote[n]?.[l]).map((l) => `\n      ${n} · ${l}: ${wrote[n]?.[l]} ⇒ ${table[n]?.[l]}`))
  check(differ.length === 0, `세 라이브러리의 답이 적어 둔 것과 같다 (장면 ${scenes.length})`, differ.join(''))

  // ── 아래는 Vaadin만 (VA17) ──
  {
    const { page, close } = await open()
    const el = (name) => page.locator('#root vaadin-date-picker, #root vaadin-number-field, #root vaadin-select').first().evaluate((e, n) => e[n], name)
    const type = (text) => retype(page, 'vaadin', 'x', text)
    const outOfCell = () => page.locator('#save').focus()
    const sets = (name, value) => page.evaluate(([n, v]) => window[n](v), [name, value])
    const state = async () => {
      await page.waitForTimeout(250)
      const { value, sent, saved, stops } = await seen(page)
      return { text: await box(page).inputValue(), value, sent, saved, stops, says: await says(page), invalid: await el('invalid') }
    }
    const tell = (s) => brief({ text: s.text, value: s.value, saved: s.saved, stops: s.stops, says: s.says })
    const START = '2026-01-02'

    await mount(page, 'vaadin', day, START)
    await type('2026-02-30')
    check(!(await says(page)), '날짜: 치는 동안에는 알리지 않는다')
    await page.keyboard.press('Enter')
    await outOfCell()
    let s = await state()
    check(s.text === '2026-02-30' && s.value === START && s.says.includes('2026-02-30') && s.invalid, '날짜: 없는 날을 치고 떠나면 친 글이 남고 까닭을 알린다', tell(s))
    const height = await page.locator('vaadin-date-picker').evaluate((e) => e.shadowRoot.querySelector('[part~="input-field"]').getBoundingClientRect().height)
    check(height === 36, '날짜: 까닭 줄이 붙어도 칸은 36', `${height}`)
    await save(page)
    await type('2026-03-05')
    await save(page)
    s = await state()
    check(s.saved === '2026-03-05' && s.stops > 0 && !s.says && !s.invalid, '날짜: 고치기 전에는 저장이 멈추고, 고치면 저장된다', tell(s))

    for (const [text, name] of [['abc', '읽지 못할 글'], ['2026-12-17', '읽히는 글'], ['2027-01-05', '범위 밖']]) {
      await mount(page, 'vaadin', day, START)
      await type(text)
      await page.keyboard.press('Escape')
      await page.waitForTimeout(250)
      await save(page)
      s = await state()
      check(s.text === START && s.saved === START && !s.says, `날짜: ${name}을 치다 Esc → 치기 전으로`, tell(s))
    }
    await mount(page, 'vaadin', day, `${START}T15:00:00Z`)
    await type('2026-12-17')
    await page.keyboard.press('Escape')
    s = await state()
    check(s.value === `${START}T15:00:00Z`, '날짜: 시각 붙은 옛 값도 Esc로 되돌아온다', tell(s))

    await mount(page, 'vaadin', day, START)
    await box(page).click()
    for (let i = 0; i < 2; i++) {
      await page.waitForTimeout(300)
      await page.keyboard.press('ArrowDown') // 첫 번째는 달력으로 들어가기만 한다
    }
    await page.waitForTimeout(100)
    await save(page)
    s = await state()
    check(s.text === '2026-01-09' && s.saved === '2026-01-09', '날짜: 달력에서 글쇠로 옮기고 바로 저장 → 보이는 날이 저장된다', tell(s))

    await mount(page, 'vaadin', day, START)
    await type('abc')
    await outOfCell()
    await sets('__setValue', '2026-05-05')
    s = await state()
    check(s.text === '2026-05-05' && !s.says && !s.invalid, '날짜: 폼이 값을 바꾸면 받지 않은 글은 사라진다', tell(s))
    await type('abc')
    await outOfCell()
    await sets('__setValue', '')
    s = await state()
    check(s.text === '' && !s.says, '날짜: 폼이 비워도 같다', tell(s))

    await mount(page, 'vaadin', whole, 12)
    await type('300')
    await page.evaluate(() => document.querySelector('#save').click())
    s = await state()
    check(s.saved === '(저장 안 됨)' && s.stops === 1 && s.says.includes('300') && s.invalid, '수: 칸을 떠나지 않고 저장해도 멈추고 알린다', tell(s))
    await page.keyboard.press('Backspace')
    await save(page)
    s = await state()
    check(s.saved === 30 && !s.says && !s.invalid, '수: 범위 안으로 고치면 저장된다', tell(s))
    await mount(page, 'vaadin', decimal, 12.5)
    await type('-')
    await sets('__setValue', null)
    s = await state()
    check(!(await page.evaluate(() => document.querySelector('#root input').validity.badInput)) && !s.says, '수: 폼이 비우면 읽지 못할 글도 사라진다', tell(s))
    await mount(page, 'vaadin', decimal, 12.5)
    await box(page).click()
    await page.keyboard.press('End')
    await page.keyboard.type('e')
    s = await state()
    check(s.value === 12.5 && s.sent.length === 0, '수: 12.5 뒤에 e를 쳐도 폼이 비지 않는다', tell(s))

    const two = field('select', { options: [options[2], options[0]] })
    for (const type of ['select', 'radio-group', 'checkbox-group']) {
      const value = type === 'checkbox-group' ? ['a', 'gone'] : 'a'
      await mount(page, 'vaadin', field(type, { options }), value)
      const [first] = [await shown(page, type)]
      await sets('__setSchema', { ...two, type })
      await page.waitForTimeout(100)
      const then = await shown(page, type)
      await sets('__setSchema', field(type, { options: [options[1]] }))
      await page.waitForTimeout(100)
      const gone = await shown(page, type)
      const { sent, value: now } = await seen(page)
      check(first === then && gone.includes('a') && sent.length === 0 && brief(now) === brief(value), `${type}: 선택지의 차례가 바뀌거나 사라져도 값은 그대로`, `${first} · ${then} · ${gone}`)
    }
    await close()
  }

  // ── 시간대: 열기 · 치기 · 달력에서 고르기 · 오늘 ──
  for (const timezoneId of ['Pacific/Pago_Pago', 'America/Sao_Paulo', 'Asia/Seoul', 'Pacific/Kiritimati']) {
    const { page, close } = await open({ timezoneId })
    const any = field('date')
    const got = []
    for (const [from, act] of [
      ['2018-11-04', async () => {}], // 상파울루에서 0시가 없던 날
      ['2026-01-02', () => retype(page, 'vaadin', 'x', '2018-11-04')],
      ['2026-01-31', async () => (await box(page).click(), await page.waitForTimeout(300), await page.locator('vaadin-month-calendar').evaluateAll((all) => all.map((m) => [...m.shadowRoot.querySelectorAll('[part~="date"]')].find((d) => d.date && d.date.getFullYear() === 2026 && d.date.getMonth() === 0 && d.date.getDate() === 1)).find(Boolean).click()))],
      ['2026-01-02', async () => (await box(page).click(), await page.waitForTimeout(300), await page.getByRole('button', { name: '오늘' }).click())],
    ]) {
      await mount(page, 'vaadin', any, from)
      await act()
      await page.waitForTimeout(250)
      await save(page)
      const { saved } = await seen(page)
      got.push(saved === (await box(page).inputValue()) ? saved : `${saved} ≠ 보이는 것`)
    }
    const today = await page.evaluate(() => [new Date().getFullYear(), new Date().getMonth() + 1, new Date().getDate()].map((n) => String(n).padStart(2, '0')).join('-'))
    check(got.join() === `2018-11-04,2018-11-04,2026-01-01,${today}`, `시간대 ${timezoneId}: 하루도 밀리지 않는다`, got.join(' · '))
    await close()
  }

  // ── 날짜 칸의 "오늘 · 취소": 맨 단추의 명세 (docs/design/design-ui-parts.md 1-1절) ──
  for (const colorScheme of ['light', 'dark']) {
    const { page, close } = await open({ colorScheme })
    await mount(page, 'vaadin', field('date', { maxDate: '2026-01-31' }), '2026-01-02')
    await box(page).click()
    await page.waitForTimeout(300)
    const color = (name) => page.evaluate((n) => {
      const i = document.body.appendChild(document.createElement('i'))
      i.style.color = `var(${n})`
      const c = getComputedStyle(i).color
      i.remove()
      return c
    }, name)
    const look = (name) => page.getByRole('button', { name, exact: true }).evaluate((e) => {
      const c = getComputedStyle(e)
      return [e.getBoundingClientRect().height, c.fontSize, c.fontWeight, c.backgroundColor, c.color, c.borderTopColor].join(' ')
    })
    const clear = 'rgba(0, 0, 0, 0)'
    const want = (back, text) => [36, '14px', 500, back, text, clear].join(' ')
    const text = await color('--text')
    const cancel = page.getByRole('button', { name: '취소', exact: true })
    const seenLooks = [await look('취소')]
    await cancel.hover()
    seenLooks.push(await look('취소'))
    await page.mouse.down()
    seenLooks.push(await look('취소'), await look('오늘'))
    await page.mouse.up()
    const wants = [want(clear, text), want(await color('--fill-hover-clear'), text), want(await color('--fill-press-clear'), text), want(await color('--fill-off'), await color('--text-off'))]
    check(seenLooks.join() === wants.join(), `${colorScheme}: 날짜 칸 "취소"의 보통 · 올림 · 눌림, "오늘"의 막힘이 명세와 같다`, seenLooks.filter((l, i) => l !== wants[i]).join(' | '))
    await close()
  }
  check(trouble.length === 0, '바깥 요청 · 콘솔 오류 · 경고', [...new Set(trouble)].join(' | '))
} finally {
  await browser.close()
  await server?.close()
  await rm(tmp, { recursive: true, force: true })
}
console.log(result.failed ? `\n실패 ${result.failed}` : '\n모두 통과')
process.exit(result.failed ? 1 : 0)
