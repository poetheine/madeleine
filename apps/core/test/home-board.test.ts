// 홈 격자의 고치기를 화면으로 — 잠금 · 같은 글 · 확인의 지문 · 갈무리 (이슈 #57, docs/security/security-home-cards.md 11절 V1 ~ V5 · E25 ~ E27).
// 돌리는 길은 related.test.ts와 같다. jsdom과 testing-library는 ligand의 것을 빌린다(vitest처럼 — 새 설치 없음).
// 저장은 실제 길(mountHome · mountPages)을 임시 폴더에 붙여 부른다. 사용자의 폴더 · DB에는 닿지 않는다. 배치의 모양 · 끌기는 jsdom이 모른다 — 브라우저로 따로 본다
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { mountHome } from '../../core-api/src/home/route.ts'
import { mountPages } from '../../core-api/src/pages.ts'
import { goOf } from '../../../packages/db/src/home-pure.ts'
import type { HomeView } from '../../../schemas/home-cards.ts'
import { JSDOM } from '../../../packages/ligand/node_modules/jsdom/lib/api.js'
vi.mock('../../../packages/db/src/data.ts', async (real) => (await import('./ceo-home')).withCeoHome(await real()))

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => Promise<void>, timeout?: number) => void
declare const beforeEach: (fn: () => void) => void
declare const afterEach: (fn: () => void) => void
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
declare const expect: ((v: unknown) => Any) & Any

// 시험은 node로 돌리고(파일 길을 쓰는 API 코드가 함께 있다) 화면의 전역만 jsdom에서 빌린다. React가 이것을 보고 켜지므로 먼저 놓고 부른다
const G = globalThis as Any
const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://127.0.0.1:43999/ceo/company', pretendToBeVisual: true })
G.window = dom.window
for (const k of Object.getOwnPropertyNames(dom.window)) if (!(k in globalThis)) Object.defineProperty(G, k, { configurable: true, get: () => (dom.window as Any)[k] })
G.IS_REACT_ACT_ENVIRONMENT = true
const { createElement: h, useState } = await import('../node_modules/react/index.js') as Any
const { MemoryRouter } = await import('react-router') as Any
const { act, cleanup, fireEvent, render, waitFor } = await import('../../../packages/ligand/node_modules/@testing-library/react/dist/index.js') as Any
const { HomeBoard } = await import('../src/widgets/persona-home/ui/HomeBoard') as Any

const ORIGIN = 'http://127.0.0.1:43999'
const LINKS = [{ id: 1, label: '가마', url: 'https://kiln.example/', origin: 'manual', deletedAt: null }]
const KEYWORDS: { id: number; term: string; deletedAt: string | null }[] = [{ id: 12, term: '가마', deletedAt: null }, { id: 13, term: '물레', deletedAt: null }]
const links = (id: string, over: object = {}, source: object = {}) => ({ id, title: `카드 ${id}`, source: { kind: 'table', table: 'portal.links', row: { text: 'label' }, ...source }, ...over })
const NARROW = { filter: [{ field: 'note', is: 'empty' }] }

let dir = ''
let app: Any
let hold: Record<string, Promise<void> | undefined> = {} // 길의 끝 낱말 → 답을 붙드는 약속
let asked: string[] = []
const file = () => JSON.parse(readFileSync(join(dir, 'ceo.json'), 'utf8'))
const write = (v: object) => writeFileSync(join(dir, 'ceo.json'), JSON.stringify({ persona: 'ceo', ...v }))
const latch = () => {
  let open = () => {}
  const until = new Promise<void>((r) => (open = r))
  return { until, open }
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'gliam-board-'))
  hold = {}
  asked = []
  app = new Hono().basePath('/api')
  const readLinks = async (ids: number[]) => LINKS.filter((l) => ids.includes(l.id))
  mountPages(app, () => dir, readLinks as never, (async (ids: number[]) => KEYWORDS.filter((k) => ids.includes(k.id))) as never)
  mountHome(app, { placeOf: () => ({ dir, own: false }), origins: new Set([ORIGIN]), readLinks: readLinks as never, log: () => {} })
  G.fetch = async (url: string, init: Any = {}) => {
    asked.push(url)
    await hold[url.split('/').at(-1)!]
    return app.request(`${ORIGIN}${url}`, { method: init.method, body: init.body, headers: { ...init.headers, 'sec-fetch-site': 'same-origin', origin: ORIGIN } })
  }
  // jsdom에 없는 것: 크기 재기 · dialog · 움직임
  G.ResizeObserver = G.window.ResizeObserver = class { observe() {} disconnect() {} }
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1052 })
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
  Element.prototype.getAnimations = () => []
  Element.prototype.scrollIntoView = () => {}
  G.matchMedia = window.matchMedia = (() => ({ matches: true })) as Any
})
afterEach(() => {
  cleanup()
  rmSync(dir, { recursive: true, force: true })
})

const pagesNow = async () => (await app.request('/api/pages?persona=ceo')).json()
async function open(persona = 'ceo', over: object = {}) {
  const first = await pagesNow()
  const put: { covered?: (v: boolean) => void } = {}
  const read: string[] = [] // 줄을 읽으려 한 자료 (카드의 거름까지)
  function Screen() {
    const [view, setView] = useState(first.homes[0] as HomeView)
    const [covered, setCovered] = useState(false)
    put.covered = setCovered
    return h(HomeBoard, {
      persona, personaName: '작가', view, sections: view.sections, sectionsOf: (v: HomeView) => v.sections, pages: first.pages, screens: [], memo: h('p', null, '메모'), focus: false, covered,
      hrefOf: (a: string) => `/ceo/${a}`,
      renderRows: (s: Any, _fit: number, show: Any) => (read.push(`${s.id} ${JSON.stringify(s.source.filter ?? '모두')}`), show({ status: 'ready', rows: [], count: 0, at: new Date(0) })),
      getLinks: async () => (await hold.links, LINKS.map((l) => ({ id: l.id, name: l.label, place: 'kiln.example', received: false, go: goOf(l) }))),
      getKeywords: async () => KEYWORDS,
      reload: async () => { const next = (await pagesNow()).homes[0]; setView(next); return next },
      onDirty: () => {}, discards: 0, asked: null, ready: true, ...over,
    } as Any)
  }
  const ui = render(h(MemoryRouter, null, h(Screen)))
  const $ = (s: string) => ui.container.querySelector(s) as HTMLElement
  return { $, ui, read, put, click: async (s: string) => { if (!$(s)) throw new Error(`없음: ${s}`); await act(async () => void fireEvent.click($(s))) }, text: () => ui.container.textContent as string, pick: async (id: string) => { await act(async () => void (fireEvent.keyDown($(`[data-handle="${id}"]`), { key: 'Enter' }), 0)); await act(async () => void fireEvent.keyDown($(`[data-handle="${id}"]`), { key: 'Enter' })) } }
}
const begin = async (t: Any) => { await t.click('[data-begin]'); await waitFor(() => expect(!!t.$('[data-finish]')).toBe(true)) }
const at = (t: Any, id: string) => `${t.$(`[data-card="${id}"]`).style.gridColumn} | ${t.$(`[data-card="${id}"]`).style.gridRow}`
const finish = async (t: Any) => { await t.click('[data-finish]'); await waitFor(() => expect(!!t.$('[data-begin]')).toBe(true)) }

describe('답을 기다리는 동안은 잠근다', () => {
  it('저장하는 사이 누른 것은 듣지 않는다 — 화면에 보인 것과 저장된 것이 같다', async () => {
    const t = await open()
    await begin(t)
    await t.pick('team')
    await t.click('[data-tool="좁게"]')
    const gate = latch()
    hold.save = gate.until
    await t.click('[data-finish]')
    const before = at(t, 'keywords')
    await t.pick('keywords')
    await t.click('[data-tool="좁게"]')
    await t.click('[data-remove]')
    await t.click('[data-add]')
    expect([at(t, 'keywords'), !!t.$('dialog[open]'), t.$('[data-tool="좁게"]').getAttribute('aria-disabled')]).toEqual([before, false, 'true'])
    gate.open()
    await waitFor(() => expect(!!t.$('[data-begin]')).toBe(true))
    expect([file().layout.team[2], file().layout.keywords[2]]).toEqual([5, 6])
  })
  it('고치기를 두 번 눌러도 한 번만 시작한다', async () => {
    const t = await open()
    const gate = latch()
    hold.links = gate.until
    await t.click('[data-begin]')
    await t.click('[data-begin]')
    gate.open()
    await waitFor(() => expect(!!t.$('[data-finish]')).toBe(true))
    expect(asked.filter((u) => u.endsWith('/read')).length).toBe(1)
  })
})

describe('24칸의 파일', () => {
  it('한 걸음은 24칸의 한 칸이고, 저장하면 24칸의 수로. 감춘 카드 · 이 판에 없는 카드의 줄과 grid는 그대로', async () => {
    const kept = { costs: [0, 60, 12, 4], 'gone-k7w3ta': [3, 50, 7, 5] }
    const grid = { cols: 24, row: 'fit', later: [1] }
    write({ grid, hidden: ['costs', 'gone-x3g9bz'], layout: { ...kept, team: [12, 0, 12, 4] } })
    const t = await open()
    expect([t.$('.home__grid').style.getPropertyValue('--home-cols'), at(t, 'team')]).toEqual(['24', '13 / span 12 | 1 / span 4'])
    await begin(t)
    await t.pick('team')
    await t.click('[data-tool="좁게"]')
    await finish(t)
    expect([file().grid, file().hidden, file().layout.team, file().layout.costs, file().layout['gone-k7w3ta']]).toEqual([grid, ['costs', 'gone-x3g9bz'], [12, 0, 11, 4], kept.costs, kept['gone-k7w3ta']])
  })
  it('이 판이 모르는 격자면 고치기를 열지 않고 까닭을 말한다', async () => {
    write({ grid: { cols: 36 }, layout: { team: [18, 0, 18, 6] } })
    const t = await open()
    expect(at(t, 'team')).toBe('13 / span 12 | 1 / span 4')
    await t.click('[data-begin]')
    await waitFor(() => expect(t.text()).toContain('이 판이 모르는 격자라 화면에서 고칠 수 없다'))
    expect([!!t.$('[data-finish]'), file().layout]).toEqual([false, { team: [18, 0, 18, 6] }])
  })
})

describe('머리 (plan-persona-home-next.md 새 9-18 · 새 9-20)', () => {
  const header = () => h('h2', null, '오늘')
  const steps = async (t: Any) => {
    const status = t.$('.home-say')
    expect([status.getAttribute('role'), status.textContent]).toEqual(['status', ''])
    await begin(t)
    expect(document.activeElement === t.$('[data-finish]')).toBe(true)
    const head = t.$('header')
    expect([t.$('[data-edit]').className, t.ui.container.querySelectorAll('[data-finish]').length, t.ui.container.querySelectorAll('[role="status"].home-say').length]).toEqual([head ? 'page__head' : 'home-bar', 1, 1])
    if (head) expect([...head.children].map((e: Any) => e.className || e.tagName)).toEqual(['H2', 'home-bar', 'page__actions home-tools', 'home-outside']) // 마지막은 밖에서 홈이 바뀌었을 때의 자리 — 비어 있으면 자리를 차지하지 않는다
    // 알리는 글이 생기면 도움말 대신 선다 (머리가 있을 때)
    expect(!!t.$('.home-bar small')).toBe(true)
    await t.pick('team')
    await t.click('[data-tool="왼쪽으로"]')
    expect([status.textContent !== '', !!t.$('.home-bar small')]).toEqual([true, !head])
    await t.click('[data-cancel]')
    if (t.$('[data-cancel-sure]')) await t.click('[data-cancel-sure]')
    await begin(t)
    await finish(t)
    expect(document.activeElement === t.$('[data-begin]')).toBe(true)
    expect([t.$('.home-say') === status, status.textContent]).toEqual([true, '바뀐 것이 없어 저장하지 않았다'])
    await begin(t)
    await t.click('[data-cancel]')
    expect([document.activeElement === t.$('[data-begin]'), t.$('.home-say') === status, status.textContent]).toEqual([true, true, '그만두었다 — 저장하지 않았다'])
  }
  it('넘기면 볼 때의 단추가 머리 오른쪽에 한 벌. 고칠 때의 단추도 그 자리에. 알리는 글의 자리와 초점이 이어진다', async () => {
    const t = await open('ceo', { header: header(), children: h('p', { id: 'between' }, '안내') })
    expect([!!t.$('header .page__actions [data-begin]'), !!t.$('.home-bar [data-begin]'), t.ui.container.querySelectorAll('[data-begin]').length]).toEqual([true, false, 1])
    expect([...t.$('.home-board').children].slice(0, 3).map((e: Any) => e.id || e.className)).toEqual(['page__head', 'between', 'home__grid'])
    await steps(t)
    expect(t.$('header h2').textContent).toBe('오늘')
  })
  it('넘기지 않으면 머리가 없고 단추 줄에 고치기가 있다', async () => {
    const t = await open()
    expect([!!t.$('header'), !!t.$('.home-bar [data-begin]')]).toEqual([false, true])
    await steps(t)
  })
  it('테두리는 머리와 따로 켠다 (기본은 꺼짐)', async () => {
    const framed = async (over: object) => {
      const t = await open('ceo', over)
      const got = [!!t.$('header'), t.$('.home-board').hasAttribute('data-framed')]
      cleanup()
      return got
    }
    expect([await framed({}), await framed({ header: header() }), await framed({ framed: true }), await framed({ header: header(), framed: true })]).toEqual([[false, false], [true, false], [false, true], [true, true]])
  })
})

describe('끌기', () => {
  it('판 밖까지 끌어도 카드는 판의 끝에서 멈춘다. 놓일 칸의 계산은 그대로다', async () => {
    const t = await open()
    await begin(t)
    const rect = (left: number, top: number, width: number, height: number) => () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top })
    const el = t.$('[data-card="team"]')
    const handle = t.$('[data-handle="team"]')
    t.$('.home__grid').getBoundingClientRect = rect(0, 0, 1052, 900)
    Object.assign(t.$('.home__grid').style, { columnGap: '12px', gridAutoRows: '56px' }) // jsdom은 화면의 모양 파일을 읽지 않는다
    el.getBoundingClientRect = rect(526, 204, 526, 260)
    handle.setPointerCapture = () => {}
    const send = async (type: string, x: number, y: number) => act(async () => void fireEvent(handle, new (dom.window as Any).MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y })))
    await send('pointerdown', 600, 220)
    const seen: string[] = []
    for (const [x, y] of [[2600, 220], [-2600, 220], [600, -2600], [600, 2600]]) {
      await send('pointermove', x, y)
      seen.push(el.style.transform)
    }
    expect(seen).toEqual(['translate(0px, 0px)', 'translate(-526px, 0px)', 'translate(0px, -204px)', 'translate(0px, 2380px)'])
    await send('pointerup', 600, 220)
    expect(el.style.transform).toBe('')
  })
})

describe('처음과 같으면 손댄 것이 아니다', () => {
  it('기본 카드의 고치기 창을 그대로 마치면 내 카드가 생기지 않는다', async () => {
    const t = await open()
    await begin(t)
    await t.pick('keywords')
    await t.click('[data-fix]')
    await act(async () => void fireEvent.submit(t.$('dialog form')))
    await finish(t)
    expect(t.text()).toContain('저장하지 않았다')
    expect(asked.some((u) => u.endsWith('/save'))).toBe(false)
  })
  it('누르고 있는 Enter는 막 열린 창을 마치지 않고, 손잡이를 들었다 놓지도 않는다', async () => {
    const t = await open()
    await begin(t)
    await t.pick('keywords')
    await t.click('[data-fix]')
    const input = t.$('dialog input')
    expect([fireEvent.keyDown(input, { key: 'Enter', repeat: true }), fireEvent.keyDown(input, { key: 'Enter' })]).toEqual([false, true])
    await t.click('dialog .home-dialog__acts button:not([type=submit])')
    await act(async () => void fireEvent.keyDown(t.$('[data-handle="team"]'), { key: 'Enter', repeat: true }))
    expect(t.$('[data-handle="team"]').getAttribute('aria-pressed')).toBe('false')
  })
})

describe('카드 곁의 메뉴와 감춘 카드 (새 9-19)', () => {
  const focus = async (t: Any, id: string) => { await act(async () => t.$(`[data-handle="${id}"]`).focus()) }
  const tools = (t: Any) => [...t.ui.container.querySelectorAll('[data-menu] button')].map((b: Any) => b.dataset.tool ?? Object.keys(b.dataset)[0])
  const esc = async (el: Any) => { await act(async () => void fireEvent.keyDown(el, { key: 'Escape' })) }
  const on = (sel: string, t: Any) => document.activeElement === t.$(sel)
  it('고르면 카드 바로 뒤에 뜨고, Esc나 카드 밖을 누르면 사라진다', async () => {
    const t = await open()
    await begin(t)
    expect(tools(t)).toEqual([])
    await focus(t, 'team')
    expect([t.$('[data-card="team"]').nextElementSibling === t.$('[data-menu]'), tools(t).length, t.$('[data-remove]').getAttribute('aria-label').endsWith('감추기')]).toEqual([true, 10, true])
    await esc(t.$('[data-handle="team"]'))
    expect([!!t.$('[data-menu]'), on('[data-handle="team"]', t)]).toEqual([false, true])
    await focus(t, 'keywords')
    await act(async () => t.$('[data-fix]').focus())
    await esc(t.$('[data-fix]')) // 메뉴 안에서 풀어도 초점은 카드로, 다시 골라지지 않는다
    expect([!!t.$('[data-menu]'), on('[data-handle="keywords"]', t)]).toEqual([false, true])
    await focus(t, 'team')
    await act(async () => void fireEvent.pointerDown(t.$('[data-tool="오른쪽으로"]')))
    expect(!!t.$('[data-menu]')).toBe(true)
    await act(async () => void fireEvent.pointerDown(document.body))
    expect(!!t.$('[data-menu]')).toBe(false)
  })
  it('메모는 크기 넷만', async () => {
    const t = await open()
    await begin(t)
    await focus(t, 'memo')
    expect(tools(t)).toEqual(['좁게', '넓게', '낮게', '높게'])
  })
  it('드는 동안 숨는다. 든 채의 Esc는 그만두기이고 고름은 남는다', async () => {
    const t = await open()
    await begin(t)
    await focus(t, 'team')
    const handle = () => t.$('[data-handle="team"]')
    await act(async () => void fireEvent.keyDown(handle(), { key: 'Enter' }))
    expect([handle().getAttribute('aria-pressed'), !!t.$('[data-menu]')]).toEqual(['true', false])
    await esc(handle())
    expect([handle().getAttribute('aria-pressed'), !!t.$('[data-menu]')]).toEqual(['false', true])
  })
  it('단추를 눌러도 초점이 남고, 못 움직이면 까닭을 말한다', async () => {
    const t = await open()
    await begin(t)
    await focus(t, 'team')
    await act(async () => t.$('[data-tool="좁게"]').focus())
    for (let i = 0; i < 12; i++) await t.click('[data-tool="좁게"]')
    expect([on('[data-tool="좁게"]', t), t.$('.home-say').textContent.includes('더 작아지지 않는다')]).toEqual([true, true])
  })
  it('카드 고치기를 닫으면 메뉴의 그 단추로. 고치기 창에는 감춘 카드가 없다', async () => {
    write({ cards: [links('a')], hidden: ['a'] })
    const t = await open()
    await begin(t)
    await focus(t, 'team')
    await t.click('[data-fix]')
    expect([!!t.$('dialog[open]'), !!t.$('[data-hidden-bar]')]).toEqual([true, false])
    await act(async () => void fireEvent.pointerDown(t.$('dialog h3'))) // 창 안을 눌러도 고름은 남는다
    await t.click('dialog .home-dialog__acts button:not([type=submit])')
    expect([!!t.$('dialog[open]'), on('[data-fix]', t)]).toEqual([false, true])
  })
  it('감추거나 지우면 초점은 한 걸음 되돌리기로, 감춘 것은 카드 더하기에서 돌아온다. 없으면 묶음도 없다', async () => {
    write({ cards: [links('a')] })
    const t = await open()
    await begin(t)
    await t.click('[data-add]')
    expect(!!t.$('[data-hidden-bar]')).toBe(false)
    await t.click('dialog .home-dialog__acts button:not([type=submit])')
    await focus(t, 'a')
    expect(t.$('[data-remove]').textContent).toBe('지우기')
    await t.click('[data-remove]')
    expect([!!t.$('[data-card="a"]'), !!t.$('[data-menu]'), on('[data-step-back]', t)]).toEqual([false, false, true])
    await focus(t, 'team')
    await t.click('[data-remove]')
    expect([on('[data-step-back]', t), t.$('.home-say').textContent.endsWith('한 걸음 되돌리기나 "카드 더하기"로 돌아온다'), !!t.$('[data-unhide]'), !!t.$('[data-foot]')]).toEqual([true, true, false, false])
    await t.click('[data-add]')
    expect([...t.ui.container.querySelectorAll('[data-unhide]')].map((b: Any) => b.dataset.unhide)).toEqual(['team'])
    await t.click('[data-unhide="team"]')
    expect([!!t.$('dialog[open]'), !!t.$('[data-card="team"]'), on('[data-handle="team"]', t), !!t.$('[data-menu]')]).toEqual([false, true, true, true])
  })
  it('빈 칸의 [+]로 열었으면 그 칸에 놓이고, 쓰다 만 새 카드는 남는다', async () => {
    write({ cards: [links('b')], hidden: ['b'] })
    const t = await open()
    await begin(t)
    await t.click('[data-add]')
    await act(async () => void fireEvent.click(t.$('dialog input[value="heading"]')))
    await act(async () => void fireEvent.change(t.$('dialog input[aria-label="카드 이름"]'), { target: { value: '쓰다 만 것' } }))
    await t.click('dialog .home-dialog__acts > button:not([type=submit])')
    const grid = t.$('.home__grid')
    const low = Number(t.$('.home-cells').dataset.rows) - 1 // 맨 아래의 빈 줄
    const css = window.getComputedStyle
    window.getComputedStyle = ((el: Any) => (el === grid ? { columnGap: '12px', gridAutoRows: '56px' } : css.call(window, el))) as Any
    try {
      await act(async () => void fireEvent.pointerMove(grid, { clientX: 2 * (1064 / 12) + 5, clientY: low * 68 + 5 }))
      await t.click(`[data-plus="2,${low}"]`)
      await t.click('[data-unhide="b"]')
    } finally {
      window.getComputedStyle = css
    }
    expect(t.$('[data-card="b"]').style.gridColumn).toBe('3 / span 6')
    await t.click('[data-add]')
    expect([t.$('dialog input[aria-label="카드 이름"]').value, !!t.$('[data-hidden-bar]')]).toEqual(['쓰다 만 것', false])
  })
  it('바닥 줄은 넘긴 것이 있을 때만', async () => {
    const t = await open('ceo', { footer: h('small', null, '상태') })
    expect(t.$('[data-foot]').textContent).toBe('상태')
  })
})

describe('빠져나올 길', () => {
  it('감춘 내 카드를 다시 놓고 지워도 끝낼 수 있다', async () => {
    write({ cards: [links('a')], hidden: ['a'] })
    const t = await open()
    await begin(t)
    await t.click('[data-add]')
    await t.click('[data-unhide="a"]')
    await t.pick('a')
    await t.click('[data-remove]')
    await finish(t)
    expect([file().cards, file().hidden]).toEqual([[], []])
  })
  it('다시 읽은 뒤에도 한 걸음 되돌리기가 남는다', async () => {
    const t = await open()
    await begin(t)
    await t.pick('team')
    await t.click('[data-tool="좁게"]')
    write({ cards: [links('late')] })
    await t.click('[data-finish]')
    await waitFor(() => expect(!!t.$('[data-read-again]')).toBe(true))
    await t.click('[data-read-again]')
    await waitFor(() => expect(!!t.$('[data-card="late"]')).toBe(true))
    expect([at(t, 'team').endsWith('span 5') || at(t, 'team').includes('span 5'), t.$('[data-step-back]').getAttribute('aria-disabled')]).toEqual([true, 'false'])
    await t.click('[data-step-back]')
    await finish(t)
    expect(t.text()).toContain('저장하지 않았다')
  })
})

describe('확인 창 (V1 · E25)', () => {
  it('열린 사이 파일이 또 바뀌면: 둘째 누름도 새 글을 보이기 전에는 받아들이지 않는다', async () => {
    write({ cards: [links('a', {}, NARROW)] })
    const t = await open()
    await t.click('[data-check="a"]')
    await t.click('[data-answer="seen"]')
    await waitFor(() => expect(!!t.$('[data-check="a"]')).toBe(false))
    write({ cards: [links('a')] }) // 넓어짐 하나
    cleanup()
    const u = await open()
    await u.click('[data-check="a"]')
    expect(u.$('dialog[open]').textContent).not.toContain('메모 칸이 더 보임')
    write({ cards: [links('a', {}, { row: { text: 'label', meta: ['note'] } })] }) // 그사이 더 넓어짐
    await u.click('[data-answer="accept"]')
    await waitFor(() => expect(u.$('dialog[open]').textContent).toContain('내용이 바뀌었다'))
    expect(u.$('dialog[open]').textContent).toContain('메모 칸이 더 보임')
    expect(JSON.parse(readFileSync(join(dir, '.confirmed', 'ceo.json'), 'utf8')).cards.a.card.source.row.meta).toBe(undefined)
    await u.click('[data-answer="accept"]') // 새 글을 보고 다시
    await waitFor(() => expect(!!u.$('[data-check="a"]')).toBe(false))
    expect(JSON.parse(readFileSync(join(dir, '.confirmed', 'ceo.json'), 'utf8')).cards.a.card.source.row.meta).toEqual(['note'])
  })
  it('그사이 확인할 것이 없어졌으면 닫고 말한다', async () => {
    write({ cards: [links('a')] })
    const t = await open()
    await t.click('[data-check="a"]')
    write({ cards: [] })
    await t.click('[data-answer="seen"]')
    await waitFor(() => expect(!!t.$('dialog[open]')).toBe(false))
    expect(t.text()).toContain('확인할 것이 없')
  })
})

describe('새 종류 — 모달에서 놓고 저장한다 (새 9-10)', () => {
  const choose = async (t: Any, value: string) => { await act(async () => void fireEvent.click(t.$(`dialog input[value="${value}"]`))) }
  const type = async (t: Any, text: string) => { await act(async () => void fireEvent.change(t.$('dialog input[aria-label="카드 이름"]'), { target: { value: text } })) }
  const submit = async (t: Any) => { await act(async () => void fireEvent.submit(t.$('dialog form'))) }
  const tagOf = (t: Any, id: string) => t.$(`[data-card="${id}"] .home-card__h`)?.tagName
  it('구분 제목: 이름이 없으면 놓이지 않고, 놓으면 누르는 자리가 아닌 제목. 그 뒤의 카드는 한 단계 아래', async () => {
    const t = await open()
    await begin(t)
    await t.click('[data-add]')
    await choose(t, 'heading')
    await submit(t)
    expect(!!t.$('dialog[open]')).toBe(true)
    await type(t, '이번 달')
    await submit(t)
    await finish(t)
    const { id } = file().cards[0]
    expect([file().cards, file().layout[id].slice(2), /^heading-[a-z0-9]{6}$/.test(id)]).toEqual([[{ id, title: '이번 달', source: { kind: 'heading' } }], [12, 1], true])
    expect([tagOf(t, id), !!t.$(`[data-card="${id}"] a, [data-card="${id}"] button`), tagOf(t, 'decisions'), t.ui.getByRole('heading', { name: '이번 달' }).tagName]).toEqual(['H3', false, 'H3', 'H3'])
    cleanup()
    write({ ...file(), layout: { [id]: [6, 0, 6, 1] } })
    const u = await open()
    expect([tagOf(u, id), tagOf(u, 'decisions'), tagOf(u, 'costs')]).toEqual(['H3', 'H4', 'H4'])
    await begin(u)
    expect([u.$(`[data-card="${id}"] h3 [data-handle]`).getAttribute('aria-label'), u.text().includes('링크를 읽')]).toEqual(['이번 달 옮기기', false])
  })
  it('키워드 하나와 그 링크: 고른 키워드의 이름이 카드 이름으로, 바꾸면 따라온다. 손으로 적은 이름은 남는다', async () => {
    const t = await open()
    await begin(t)
    await t.click('[data-add]')
    await choose(t, 'keyword')
    const name = () => t.$('dialog input[aria-label="카드 이름"]').value
    expect(name()).toBe('가마')
    await choose(t, 'keyword:13')
    expect(name()).toBe('물레')
    await submit(t)
    await finish(t)
    const [made] = file().cards
    expect([made.title, made.source.filter, t.read.some((r: string) => r.includes('keyword:13'))]).toEqual(['물레', [{ field: 'id', is: 'keyword', value: 'keyword:13' }], true])
    // 있는 카드 고치기 — 채워진 채 열리고 키워드를 바꿀 수 있다
    await begin(t)
    await t.pick(made.id)
    await t.click('[data-fix]')
    expect([t.$('dialog input[value="keyword"]').checked, t.$('dialog input[value="keyword:13"]').checked, !!t.$('[data-kept]')]).toEqual([true, true, false])
    await type(t, '내 이름')
    await choose(t, 'keyword:12')
    expect(name()).toBe('내 이름')
    await submit(t)
    expect(t.$(`[data-card="${made.id}"] [data-keyword]`).textContent).toBe('키워드 가마')
    await finish(t)
    expect([file().cards[0].title, file().cards[0].source.filter[0].value, t.$(`[data-card="${made.id}"] [data-keyword]`).textContent]).toEqual(['내 이름', 'keyword:12', '키워드 가마'])
    await act(async () => t.put.covered!(true))
    expect(/가마|내 이름/.test(t.text())).toBe(false)
  })
  it('휴지통의 키워드를 가리키는 카드: 까닭은 휴지통, 이름은 바꿀 수 있다', async () => {
    write({ cards: [links('a', {}, { filter: [{ field: 'id', is: 'keyword', value: 'keyword:77' }] })] })
    KEYWORDS.push({ id: 77, term: '버린 것', deletedAt: '2026-12-01' })
    const t = await open().finally(() => void KEYWORDS.pop()) // 서버는 휴지통의 줄을 보고, 고르는 목록에는 없다
    await begin(t)
    await t.pick('a')
    await t.click('[data-fix]')
    expect([t.$('dialog[open]').textContent!.includes('휴지통에 있다'), t.$('dialog [type=submit]').getAttribute('aria-disabled')]).toEqual([true, 'false'])
    await type(t, '새 이름')
    await submit(t)
    await finish(t)
    expect([file().cards[0].title, file().cards[0].source.filter[0].value]).toEqual(['새 이름', 'keyword:77'])
  })
  it('렌즈를 따르는 홈에서만 "작가에게 보이는 것만"이 카드의 글로 — 줄과 세기 모두', async () => {
    write({ cards: [links('a'), { id: 'n', title: '수', source: { kind: 'table', table: 'portal.links', show: 'count' } }] })
    const t = await open('writer')
    expect(['a', 'n', 'team'].map((id) => t.$(`[data-card="${id}"] [data-lens]`)?.textContent)).toEqual(['작가에게 보이는 것만', '작가에게 보이는 것만', undefined])
    cleanup()
    expect(!!(await open()).$('[data-lens]')).toBe(false)
  })
  it('확인 창: 화면 밖에서 키워드가 바뀌면 앞의 이름과 새 이름을 함께 보인다', async () => {
    const on = (value: string) => ({ filter: [{ field: 'id', is: 'keyword', value }] })
    write({ cards: [links('a', {}, on('keyword:12'))] })
    const t = await open()
    await t.click('[data-check="a"]')
    expect(t.$('dialog[open]').textContent).toContain('키워드: 가마')
    await t.click('[data-answer="seen"]')
    await waitFor(() => expect(!!t.$('[data-check="a"]')).toBe(false))
    cleanup()
    write({ cards: [links('a', {}, on('keyword:13'))] })
    const u = await open()
    await u.click('[data-check="a"]')
    for (const word of ['앞의 키워드: 가마', '새 키워드: 물레']) expect(u.$('dialog[open]').textContent).toContain(word)
  })
})

describe('이름이 새지 않는다', () => {
  it('V2 · E26 카드를 놓거나 확인한 뒤 갈무리 보기를 켜면 상태 글이 없다. 꺼도 돌아오지 않는다', async () => {
    write({ cards: [links('a', { title: '비밀 이름' })] })
    const t = await open()
    await t.click('[data-check="a"]')
    await t.click('[data-answer="seen"]')
    await waitFor(() => expect(t.text()).toContain('비밀 이름: 봤다'))
    await act(async () => t.put.covered!(true))
    expect(t.text()).not.toContain('비밀 이름')
    await act(async () => t.put.covered!(false))
    expect(t.text()).not.toContain('봤다')
  })
  it('V3 · E27 감춘 카드의 이름이 글자가 아니거나 감춘 사이 넓어졌어도 고치기가 열리고, 넓어진 자료는 읽지 않는다', async () => {
    write({ cards: [links('a', {}, NARROW)] })
    const first = await open()
    await first.click('[data-check="a"]')
    await first.click('[data-answer="seen"]')
    await waitFor(() => expect(!!first.$('[data-check="a"]')).toBe(false))
    cleanup()
    write({ cards: [links('a'), { id: 'bad', title: { x: 1 }, source: { kind: 'table', table: 'portal.links', row: { text: 'label' } } }, links('rtl', { title: '가\u202e나' })], hidden: ['a', 'bad', 'rtl'] })
    const t = await open()
    await begin(t)
    for (const id of ['a', 'bad', 'rtl']) {
      await t.click('[data-add]')
      expect(t.$('dialog[open] [data-hidden-bar]').textContent).not.toContain('\u202e')
      await t.click(`[data-unhide="${id}"]`)
    }
    expect([t.$('[data-card="a"]').textContent!.includes('기다'), !!t.$('[data-card="bad"] [data-problems]'), t.read.filter((r) => r.startsWith('a '))]).toEqual([true, true, []])
    await finish(t)
    expect(file().hidden).toEqual([])
  })
  it('페르소나의 홈에 적은 상황 거름: 까닭만 보이고 자료 요청이 없다 (security-situations.md SI3)', async () => {
    write({ cards: [links('a', {}, { filter: [{ field: 'situationIds', is: 'situation' }] }), links('b')] })
    const t = await open()
    expect([t.$('[data-card="a"] [data-problems]').textContent!.includes('상황의 홈에서만'), t.read.filter((r) => r.startsWith('a ')), t.read.some((r) => r.startsWith('b '))]).toEqual([true, [], true])
    expect(asked.filter((u) => u.includes('/api/data/'))).toEqual([])
  })
})

describe('꾸밈 창 (이슈 #264 단위 4)', () => {
  const looked = async (over: object = {}) => {
    write({ cards: [links('a', over)] })
    const first = await open()
    await first.click('[data-check="a"]')
    await first.click('[data-answer="seen"]')
    await waitFor(() => expect(!!first.$('[data-check="a"]')).toBe(false))
    cleanup()
    const t = await open()
    await begin(t)
    await act(async () => t.$('[data-handle="a"]').focus())
    await t.click('[data-fix]')
    const folded = [!!t.$('.look-edit'), !!t.$('[data-look-sides]')]
    await act(async () => {
      const box = t.$('[data-look-edit]') as HTMLDetailsElement
      box.open = true
      fireEvent(box, new window.Event('toggle'))
    })
    return { t, folded }
  }
  const text = (t: Any) => t.$('dialog[open]').textContent as string
  const place = async (t: Any) => act(async () => void fireEvent.submit(t.$('dialog[open] form')))
  it('접힌 채 열린다. 벌을 고르면 두 화면과 대비가 따라오고, 끝낼 때까지 파일은 그대로다. 저장하면 기다리지 않는다. 꾸미지 않음은 꾸밈을 비운다. 손으로 적은 스타일이 없으면 모두 초기화도 없다', async () => {
    const { t, folded } = await looked()
    expect(folded).toEqual([false, false])
    const before = JSON.stringify(file())
    await t.click('[data-look-set="tint"]')
    expect([...t.ui.container.querySelectorAll('[data-reads]')].map((e: Any) => /^대비: 제목 \d+\.\d · 본문 \d+\.\d$/.test(e.textContent))).toEqual([true, true])
    await place(t)
    expect([!!t.$('dialog[open]'), JSON.stringify(file()) === before]).toEqual([false, true])
    await finish(t)
    expect([file().cards[0].look.background, (await pagesNow()).homes[0].sections.find((s: Any) => s.id === 'a').check]).toEqual(['#e2f3e4', undefined])
    await begin(t)
    await act(async () => t.$('[data-handle="a"]').focus())
    await t.click('[data-fix]')
    await act(async () => {
      const box = t.$('[data-look-edit]') as HTMLDetailsElement
      box.open = true
      fireEvent(box, new window.Event('toggle'))
    })
    expect([!!t.$('[data-look-reset]'), text(t).includes('모두 초기화')]).toEqual([false, false])
    await t.click('[data-look-set="none"]')
    expect(text(t)).toContain('지금의 색 그대로다')
    await place(t)
    await finish(t)
    expect('look' in file().cards[0]).toBe(false)
  })
  it('그려 보이지 못한 그림은 놓지 못하고 까닭을 말한다. 갈무리 보기를 켜면 창이 없고 그림 목록도 읽지 않는다', async () => {
    G.matchMedia = window.matchMedia = ((q: string) => ({ matches: !q.includes('forced-colors'), addEventListener() {}, removeEventListener() {} })) as Any
    const { t } = await looked() // jsdom은 그림을 그리지 못한다
    await t.click('[data-look-set="paper"]')
    await waitFor(() => expect(text(t)).toMatch(/그리지 못해 저장하지 않는다|1초 안에 그리지 못했다/), { timeout: 3000 })
    await place(t)
    expect([!!t.$('dialog[open]'), asked.some((u) => u.startsWith('/api/card-images'))]).toEqual([true, false])
    await act(async () => t.put.covered!(true))
    expect([!!t.$('dialog[open]'), t.ui.container.innerHTML.includes('data:image/svg+xml'), asked.some((u) => u.startsWith('/api/card-images'))]).toEqual([false, false, false])
  })
  const unfold = async (t: Any) => act(async () => {
    const box = t.$('[data-look-edit]') as HTMLDetailsElement
    box.open = true
    fireEvent(box, new window.Event('toggle'))
  })
  const press = async (t: Any, label: string) => act(async () => void fireEvent.click([...t.ui.container.querySelectorAll('dialog[open] button')].find((b: Any) => b.textContent === label)))
  const range = (t: Any) => t.$('.look-edit__range input') as HTMLInputElement
  it('손으로 적은 스타일이 있으면 모두 초기화가 보인다. 누르면 둘 다 비고 초점은 꾸미지 않음으로, 파일은 끝낼 때까지 그대로다', async () => {
    const { t } = await looked({ look: { background: '#112233' }, css: { position: 'fixed' } }) // 받지 않는 줄뿐이면 기다리지 않아 창이 열린다
    const before = JSON.stringify(file())
    const button = t.$('[data-look-reset]')
    expect([button.textContent, t.ui.container.querySelector(`[id="${button.getAttribute('aria-describedby')}"]`).textContent]).toEqual(['모두 초기화', expect.stringMatching(/^손으로 적은 스타일 1줄.*함께 비운다$/)])
    await t.click('[data-look-reset]')
    expect([!!t.$('[data-look-reset]'), !!t.$('[data-css-count]'), document.activeElement === t.$('[data-look-set="none"]'), JSON.stringify(file()) === before]).toEqual([false, false, true, true])
    await place(t)
    await finish(t)
    expect(['look', 'css'].map((k) => k in file().cards[0])).toEqual([false, false])
  })
  it('받는 줄이 든 css는 카드가 기다려 고치기 창이 열리지 않는다', async () => {
    write({ cards: [links('a', { css: { 'text-transform': 'uppercase' } })] })
    const t = await open()
    await begin(t)
    await act(async () => t.$('[data-handle="a"]').focus())
    await t.click('[data-fix]')
    expect([!!t.$('dialog[open]'), t.$('.home-say').textContent]).toEqual([false, expect.stringContaining('확인을 기다리는 카드다')])
  })
  it('투명은 저절로 옆에 이름이 보이는 하나다. 적는 칸에 옮기지 않고, 색을 고르면 다시 찬다. 막대로는 5까지', async () => {
    const { t } = await looked({ look: { background: '#112233' } })
    const named = [...t.ui.container.querySelectorAll('.look-edit fieldset:nth-of-type(2) .cpick__one')].map((e: Any) => e.textContent).filter(Boolean)
    expect([named, text(t).split('투명').length - 1, range(t).min]).toEqual([['저절로', '투명'], 1, '5'])
    await act(async () => void fireEvent.change(range(t), { target: { value: '0' } }))
    expect(range(t).value).toBe('5')
    await t.click('.look-edit [aria-label="투명"]')
    expect([(t.$('.look-edit .cpick [type=text]') as HTMLInputElement).value, range(t).disabled]).toEqual(['', true])
    await t.click('.look-edit [aria-label="흰색"]')
    await place(t)
    await finish(t)
    expect(file().cards[0].look).toEqual({ background: '#ffffff' })
  })
  it('파일에 적힌 5보다 작은 진하기는 그대로 보이고, 창을 열고 이름만 바꿔도 바뀌지 않는다. 뺀 값이 있어도 저장된다', async () => {
    const look = { background: '#112233', opacity: 3, later: 1 }
    const { t } = await looked({ look })
    expect([range(t).value, range(t).min]).toEqual(['3', '3'])
    await act(async () => void fireEvent.change(t.$('[aria-label="카드 이름"]'), { target: { value: '여름 화단' } }))
    await place(t)
    await finish(t)
    expect([file().cards[0].title, file().cards[0].look]).toEqual(['여름 화단', look])
  })
  it('고른 벌의 견본은 고른 색을 따라가고, 직접 고친 뒤에는 마지막에 고른 색이다', async () => {
    const { t } = await looked()
    const thumb = () => (t.$('[data-look-set="tint"]').parentElement!.querySelector('.look-sets__thumb') as HTMLElement).style.backgroundColor
    await t.click('[data-look-set="tint"]')
    const first = thumb()
    await act(async () => void fireEvent.click(t.ui.container.querySelectorAll('[data-look-tones] button')[2]))
    const third = thumb()
    await act(async () => void fireEvent.change(range(t), { target: { value: '60' } }))
    expect([first !== third, thumb()]).toEqual([true, third])
  })
  it('더하기 창을 닫았다 다시 열면 꾸밈이 접혀 있고, 다시 펴면 그림 목록을 새로 읽는다. 닫힌 동안에는 읽지 않는다', async () => {
    const t = await open()
    await begin(t)
    const lists = () => asked.filter((u) => u.startsWith('/api/card-images')).length
    await t.click('[data-add]')
    await t.click('dialog[open] input[value="heading"]')
    await unfold(t)
    await t.click('.look-edit input[value="file"]')
    const one = lists()
    await press(t, '닫기')
    expect([!!t.$('dialog[open]'), lists()]).toEqual([false, one])
    await t.click('[data-add]')
    expect([(t.$('[data-look-edit]') as HTMLDetailsElement).open, !!t.$('.look-edit'), lists()]).toEqual([false, false, one])
    await unfold(t)
    expect([one, lists()]).toEqual([1, 2])
  })
  it('카드의 도구가 사라진 뒤에 크기 재기가 한 번 더 불려도 오류가 없다', async () => {
    const calls: (() => void)[] = []
    G.ResizeObserver = G.window.ResizeObserver = class { constructor(f: () => void) { calls.push(f) } observe() {} disconnect() {} }
    const t = await open()
    await begin(t)
    const from = calls.length
    await t.pick('team')
    expect(!!t.$('[data-menu]')).toBe(true)
    await t.click('[data-cancel]')
    expect([!!t.$('[data-menu]'), calls.length > from]).toEqual([false, true])
    await act(async () => calls.slice(from).forEach((f) => f()))
  })
})
