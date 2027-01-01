// 자유 페이지를 화면에서 고친다 (이슈 #240 단위 3 · 4, docs/plan/plan-free-pages.md 6절, docs/security/security-free-pages.md FP10 · FP12 · FP13 · FP15 ~ FP18).
// 앱을 통째로 그리고, 페이지와 홈의 길은 진짜 것을 임시 폴더에 붙여 답한다. 알림만 가짜 EventSource가 보낸다. 이름은 지어낸 것이고 사용자의 폴더 · DB에는 닿지 않는다
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { freePageStoreOf } from '../../core-api/src/free-page-store'
import { mountFreePages } from '../../core-api/src/free-pages'
import { originsOf, SITES } from '../../core-api/src/site'
import { readFreePages } from '../../../packages/db/src/free-page-file'
import { CAPTURE_KEY } from '../../../packages/foundry/src/shared/lib/capture'
import { EDITION } from '../src/app/edition'
import { has } from './assembly/parts-out'
import { JSDOM } from '../../../packages/ligand/node_modules/jsdom/lib/api.js'

// 서버의 코드는 node의 URL로 파일을 읽는다 → jsdom을 환경으로 쓰지 않고, 없는 이름만 빌린다. 화면은 그 뒤에 부른다
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const G = globalThis as any
const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://127.0.0.1:43999/', pretendToBeVisual: true })
G.window = dom.window
for (const k of Object.getOwnPropertyNames(dom.window)) if (!(k in globalThis)) Object.defineProperty(G, k, { configurable: true, writable: true, value: dom.window[k] })
for (const k of ['Event', 'CustomEvent', 'EventTarget']) G[k] = dom.window[k]
const { createElement: h } = await import('react')
const { createRoot } = await import('react-dom/client')
const { App } = await import('../src/app/App')

const MARK = '표식이름'
const [A, B, C] = ['b-aaaaaaaa', 'b-bbbbbbbb', 'b-cccccccc']
const ORIGIN = [...originsOf(SITES.team)][0]
const TMP = mkdtempSync(join(tmpdir(), 'free-pages-edit-'))
let n = 0
let dir: string
let api: { request: (path: string, init?: object) => Promise<Response> | Response }
let asked: string[] = []
let streams: { on: Record<string, (e: object) => void> }[] = []
let wide = true
let box: HTMLElement
let root: import('react-dom/client').Root

const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })
const nap = (ms: number) => new Promise((r) => setTimeout(r, ms))
const until = async (ok: () => boolean, what: string) => {
  for (let i = 0; i < 800 && !ok(); i++) await nap(5)
  if (!ok()) console.log('막힌 자리', what, window.location.href, asked.slice(-12), document.body.outerHTML.replace(/<svg.*?<\/svg>/g, '').slice(-2500))
  expect([what, ok()]).toEqual([what, true])
}
const put = (id: string, order: number, over: object = {}) => writeFileSync(join(dir, `${id}.json`), JSON.stringify({ id, owner: 'ceo', label: `${MARK} ${id.slice(2, 4)}`, order, ...over }))
const heading = (id: string) => ({ id, title: `제목 ${id}`, source: { kind: 'heading' } })
const putCards = (id: string, ...cards: string[]) => {
  mkdirSync(join(dir, id), { recursive: true, mode: 0o700 })
  writeFileSync(join(dir, id, 'ceo.json'), JSON.stringify({ persona: 'ceo', cards: cards.map(heading) }))
}
const cardsOf = (id: string) => (JSON.parse(readFileSync(join(dir, id, 'ceo.json'), 'utf8')).cards ?? []).map((c: { title: string }) => c.title)
const live = () => readFreePages(dir).pages.filter((p) => !p.deleted)
const tell = () => streams.forEach((s) => s.on.home?.({ data: '{}' }))

const $ = <E extends HTMLElement>(sel: string) => box.querySelector<E>(sel)
const text = () => $('main')?.textContent ?? ''
const shown = () => [...box.querySelectorAll('[data-card]')].map((c) => c.getAttribute('aria-label'))
const buttons = (name: string, within = 'body') => [...document.querySelectorAll<HTMLElement>(`${within} button, ${within} vaadin-button`)].filter((b) => (b.getAttribute('aria-label') ?? b.textContent)!.trim() === name)
const press = async (name: string, within?: string) => {
  await until(() => buttons(name, within).some((b) => b.getAttribute('aria-disabled') !== 'true'), `단추 ${name}`)
  buttons(name, within)[0].click()
}
const type = (el: HTMLInputElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}
const dialog = () => $<HTMLDialogElement>('dialog[open]')
const focused = () => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent
const open = (to: string) => {
  window.history.pushState(null, '', to)
  window.dispatchEvent(new PopStateEvent('popstate', { state: null }))
  root = createRoot(box)
  root.render(h(App))
}
const capture = (on: boolean) => {
  if (on) window.localStorage.setItem(CAPTURE_KEY, '{"v":1,"seed":7}')
  else window.localStorage.removeItem(CAPTURE_KEY)
  window.dispatchEvent(new Event('focus'))
}
// 창에서 구분 제목 하나를 놓는다
const place = async (title: string) => {
  await press('카드 더하기')
  await until(() => !!dialog(), '카드 창')
  // 자료 카드 넷(문서 · 서비스 · 차례 · 지금)은 고를 수 없다 (FP7)
  expect([...dialog()!.querySelectorAll<HTMLInputElement>('input[type=radio]')].map((i) => i.value)).toEqual(['portal.keywords', 'portal.links', 'keyword', 'shortcut', ...(has('calendar') ? ['calendar'] : []), 'heading'])
  dialog()!.querySelector<HTMLInputElement>('input[value=heading]')!.click()
  await until(() => !!dialog()!.querySelector('input[aria-label="카드 이름"]'), '이름 칸')
  type(dialog()!.querySelector('input[aria-label="카드 이름"]')!, title)
  await press('페이지에 놓기')
  await until(() => shown().includes(title), title)
}

vi.setConfig({ testTimeout: 30_000 }) // 알림마다 0.3초를 모은다
beforeAll(() => {
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const at = String(url)
    asked.push(`${init.method ?? 'GET'} ${at}`)
    if (at.startsWith('/api/free-pages')) return api.request(at, { method: init.method, body: init.body, headers: { ...(init.headers as object), 'sec-fetch-site': 'same-origin', origin: ORIGIN } })
    if (at === '/api/portal/personas') return json([])
    if (at === '/api/personas') return json({ personas: [], problems: [] })
    if (at === '/api/situations') return json({ situations: [], problems: [] })
    if (at.startsWith('/api/data/')) return json(at.includes('/count') ? { count: 0 } : [])
    return new Promise<Response>(() => {})
  })
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('BroadcastChannel', undefined)
  vi.stubGlobal('EventSource', class {
    static CLOSED = 2
    readyState = 1
    on: Record<string, (e: object) => void> = {}
    constructor(public url: string) {
      if (url === '/api/home/stream') streams.push(this)
      setTimeout(() => this.on.open?.({}), 5)
    }
    addEventListener(name: string, f: (e: object) => void) {
      this.on[name] = f
    }
    removeEventListener() {}
    close() {
      streams = streams.filter((s) => (s as unknown) !== this)
    }
  })
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  for (const k of ['fetch', 'ResizeObserver', 'IntersectionObserver', 'BroadcastChannel', 'EventSource', 'matchMedia']) dom.window[k] = G[k]
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Object.assign(HTMLElement.prototype, { showPopover() {}, hidePopover() {}, scrollIntoView() {} })
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => (wide ? 1052 : 600) })
  Element.prototype.getAnimations ??= () => []
  // 브라우저처럼 닫으면 연 단추로 초점을 돌려준다
  const back = new WeakMap<HTMLDialogElement, Element | null>()
  HTMLDialogElement.prototype.showModal = function () {
    back.set(this, document.activeElement)
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
    ;(back.get(this) as HTMLElement | null)?.focus?.()
    this.dispatchEvent(new Event('close'))
  }
})
beforeEach(() => {
  box = document.body.appendChild(document.createElement('div'))
  dir = join(TMP, String(n++))
  mkdirSync(dir, { mode: 0o700 })
  asked = []
  wide = true
  const app = new Hono().basePath('/api')
  const livePersona = (id: unknown) => id === 'ceo' || id === 'writer'
  mountFreePages(app as never, { dirOf: () => dir, own: false, store: freePageStoreOf(() => dir, () => true, false, livePersona), livePersona, readLinks: async () => [], readKeywords: async () => [] })
  api = app as never
})
afterEach(async () => {
  capture(false)
  root?.unmount()
  box.remove()
  window.sessionStorage.clear()
  window.localStorage.clear()
  await nap(5)
  expect(asked.filter((a) => /\/api\/home\/(?!stream)/.test(a))).toEqual([]) // 어느 시험에서도 주인의 홈을 부르지 않는다
})
afterAll(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  rmSync(TMP, { recursive: true, force: true })
})

describe('만들기 → 카드 놓기 → 저장', () => {
  it('이름만 적으면 생기고, 고치기가 켜진 채로 열리고, 옆 패널의 끝에 선다. 저장하면 그 페이지의 파일만 바뀐다', async () => {
    put(A, 1)
    putCards(A, 'one')
    const other = readFileSync(join(dir, A, 'ceo.json'), 'utf8')
    open('/cns/ceo/keywords')
    await until(() => !!$('[data-new]'), '새 페이지')
    $('[data-new]')!.focus()
    $('[data-new]')!.click()
    await until(() => !!dialog(), '이름 창')
    expect(dialog()!.textContent).toContain('끝나면 치울 일이면 상황이 맞다')
    expect(dialog()!.querySelectorAll('input').length).toBe(1)
    type(dialog()!.querySelector('input')!, `${MARK} aa`)
    await until(() => dialog()!.textContent!.includes('같은 이름의 페이지가 있다'), '같은 이름')
    type(dialog()!.querySelector('input')!, `${MARK} 새것`)
    await until(() => !dialog()!.textContent!.includes('같은 이름'), '새 이름')
    dialog()!.querySelector('form')!.requestSubmit()
    await until(() => !!$('[data-finish]'), '고치기가 켜진 채로')
    const made = live().at(-1)!
    expect([made.label, made.owner, window.location.pathname, existsSync(join(dir, made.id))]).toEqual([`${MARK} 새것`, 'ceo', `/cns/ceo/b/${made.id}`, false])
    expect([...box.querySelectorAll('.side-panel a[aria-current=page]')].map((a) => a.textContent)).toEqual([`${MARK} 새것`])
    await until(() => focused() === '카드 더하기', '초점')
    expect(text()).toContain('첫 카드를 놓는다')
    await place('첫 카드')
    expect($('[data-no-cards]')).toBeNull()
    await press('끝내기')
    await until(() => text().includes('저장했다'), '저장')
    expect([cardsOf(made.id), readFileSync(join(dir, A, 'ceo.json'), 'utf8')]).toEqual([['첫 카드'], other])
    await press('마지막 저장 되돌리기')
    await until(() => !shown().length, '되돌림')
    expect(cardsOf(made.id)).toEqual([])
    // 뒤로 갔다 다시 오면 고치기는 꺼져 있다
    root.unmount()
    open(`/cns/ceo/b/${made.id}`)
    await until(() => !!$('[data-begin]') && text().includes('빈 페이지다'), '다시 엶')
    await nap(50)
    expect($('[data-finish]')).toBeNull()
  })
  it('좁은 창에서는 만들고 그냥 연다', async () => {
    wide = false
    open('/cns/ceo/b')
    await press('새 페이지', 'main')
    await until(() => !!dialog(), '이름 창')
    type(dialog()!.querySelector('input')!, '지어낸 것')
    await press('만들기')
    await until(() => text().includes('카드는 넓은 창에서 놓는다'), '빈 페이지')
    expect($('[data-finish]')).toBeNull()
  })
  it('만들지 못하면 까닭이 창에 남고 적은 이름도 남는다', async () => {
    open('/cns/ceo/b')
    await press('새 페이지', 'main')
    await until(() => !!dialog(), '이름 창')
    for (let i = 0; i < 300; i++) writeFileSync(join(dir, `b-${String(i).padStart(8, '0')}.json`), '{')
    type(dialog()!.querySelector('input')!, '지어낸 것')
    await press('만들기')
    await until(() => !!dialog()?.textContent!.includes('300개까지다'), '까닭')
    expect(dialog()!.querySelector('input')!.value).toBe('지어낸 것')
  })
})

describe('이름 바꾸기 · 치우기 · 되돌리기', () => {
  it('페이지에서 이름을 바꾸면 제목과 옆 패널이 함께 바뀐다', async () => {
    put(A, 1)
    open(`/cns/ceo/b/${A}`)
    await press('이름 바꾸기', 'main')
    await until(() => !!dialog(), '이름 창')
    expect(dialog()!.querySelector('input')!.value).toBe(`${MARK} aa`)
    type(dialog()!.querySelector('input')!, '바꾼 이름')
    await press('바꾸기')
    await until(() => !!$('main h2')?.textContent!.startsWith('바꾼 이름') && !!$('.side-panel')?.textContent!.includes('바꾼 이름'), '이름')
    await until(() => !dialog(), '창이 닫힘')
    expect(live()[0].label).toBe('바꾼 이름')
  })
  it('페이지에서 치우면 `모든 페이지`의 제목 곁에서 바로 되돌린다. 카드가 같고 맨 끝에 선다', async () => {
    put(A, 1)
    put(B, 2)
    putCards(A, 'one')
    const cards = readFileSync(join(dir, A, 'ceo.json'), 'utf8')
    open(`/cns/ceo/b/${A}`)
    await press('치우기', 'main')
    await until(() => window.location.pathname === '/cns/ceo/b' && !!$('.free-pages__away'), '치웠다')
    await until(() => focused() === `${MARK} aa 되돌리기`, '초점은 되돌리기에')
    expect([live().map((p) => p.id), $('.free-pages__away')!.textContent]).toEqual([[B], `${MARK} aa — 치웠다되돌리기`])
    await until(() => text().includes('이 PC에 남아 있다'), '남는 것')
    ;(document.activeElement as HTMLElement).click()
    await until(() => live().length === 2 && !$('.free-pages__away'), '되돌림')
    await until(() => focused() === `${MARK} aa`, '초점은 그 줄에')
    expect([live().map((p) => p.id), readFileSync(join(dir, A, 'ceo.json'), 'utf8')]).toEqual([[B, A], cards])
    root.unmount()
    open('/cns/ceo/b')
    await until(() => text().includes(MARK), '다시 엶')
    expect($('.free-pages__away')).toBeNull()
  })
  it('`모든 페이지`: 옮기기 · 치우기 · 되돌리기의 초점과 알림. 단추가 꺼지면 반대쪽 단추로', async () => {
    put(A, 1)
    put(B, 2)
    put(C, 3)
    open('/cns/ceo/b')
    const say = () => $('.free-pages__bar [role=status]')!.textContent
    const order = () => live().map((p) => p.id).join()
    await press(`${MARK} cc 위로`)
    await until(() => order() === [A, C, B].join(), '위로')
    await until(() => focused() === `${MARK} cc 위로`, '그 단추에')
    expect(say()).toBe(`${MARK} cc — 2번째 · 옆 패널에 보인다`)
    await press(`${MARK} cc 위로`)
    await until(() => order() === [C, A, B].join() && focused() === `${MARK} cc 아래로`, '맨 위')
    await press(`${MARK} cc 아래로`)
    await until(() => order() === [A, C, B].join() && focused() === `${MARK} cc 아래로`, '아래로')
    await press(`${MARK} cc 아래로`)
    await until(() => order() === [A, B, C].join() && focused() === `${MARK} cc 위로`, '맨 끝')
    await press(`${MARK} cc 맨 위로`)
    await until(() => order() === [C, A, B].join() && focused() === `${MARK} cc 아래로`, '맨 위로')
    await until(() => [...box.querySelectorAll('.side-panel a')].map((a) => a.textContent).join().includes(`${MARK} cc,${MARK} aa,${MARK} bb`), '옆 패널도')
    await press(`${MARK} aa 치우기`)
    await until(() => order() === [C, B].join() && focused() === `${MARK} aa 되돌리기`, '치움')
    expect([say(), text().includes('오늘 치움')]).toEqual([`${MARK} aa — 치웠다`, true])
    await press(`${MARK} aa 되돌리기`)
    await until(() => order() === [C, B, A].join() && focused() === `${MARK} aa`, '되돌림')
    type($('main input[type=search]')!, 'bb')
    await until(() => say()!.includes('찾는 동안에는 차례를 바꾸지 않는다'), '찾기')
    expect([buttons(`${MARK} bb 위로`).length, buttons(`${MARK} bb 치우기`).length]).toEqual([0, 1])
  })
  it('다른 창이 먼저 고쳤으면 까닭이 뜨고 새 목록이 온다', async () => {
    put(A, 1)
    put(B, 2)
    open('/cns/ceo/b')
    await until(() => buttons(`${MARK} bb 위로`).length === 1, '목록')
    put(B, 2, { label: '다른 창의 이름' })
    await press(`${MARK} bb 위로`)
    await until(() => !!$('main [role=alert]')?.textContent!.includes('그사이 다른 곳에서'), '까닭')
    await until(() => text().includes('다른 창의 이름'), '새 목록')
    expect(live().map((p) => p.id)).toEqual([A, B])
  })
})

describe('다른 창과 파일 (FP13 · FP16 · FP18)', () => {
  const editing = async () => {
    put(A, 1)
    putCards(A, 'one')
    open(`/cns/ceo/b/${A}`)
    await until(() => shown().length === 1, '카드')
    await until(() => streams.length > 0, '알림')
    await press('고치기')
    await until(() => !!$('[data-finish]'), '고치는 중')
    await place('쓰던 카드')
  }
  it('켜 둔 페이지가 파일을 따라온다: 카드 · 이름. 치우면 "치운 페이지다"', async () => {
    put(A, 1)
    putCards(A, 'one')
    open(`/cns/ceo/b/${A}`)
    await until(() => shown().length === 1 && streams.length > 0, '카드')
    putCards(A, 'one', 'two')
    tell()
    await until(() => shown().join() === '제목 one,제목 two', '카드가 옴')
    expect(text()).toContain('페이지에 카드 1개가 새로 왔다')
    put(A, 1, { label: '밖에서 바꾼 이름' })
    tell()
    await until(() => !!$('main h2')?.textContent!.startsWith('밖에서 바꾼 이름'), '이름')
    put(A, 1, { deleted: '2026-12-02T03:04:05Z' })
    tell()
    await until(() => text().includes('치운 페이지다'), '치움')
    put(A, 1)
    tell()
    await until(() => shown().length === 2, '되돌아옴')
  })
  it('고치는 중에 다른 창이 저장 → 배치 그대로, 저장은 409이고 다시 읽어 이어서 저장한다', async () => {
    await editing()
    putCards(A, 'one', 'late')
    tell()
    await until(() => text().includes('화면 밖에서 페이지가 바뀌었다'), '알림')
    expect(shown()).toEqual(['제목 one', '쓰던 카드'])
    await press('끝내기')
    await until(() => !!$('.home-trouble')?.textContent!.includes('그사이 파일이 바뀌었다'), '409')
    expect([shown(), cardsOf(A)]).toEqual([['제목 one', '쓰던 카드'], ['제목 one', '제목 late']])
    $('.home-trouble [data-read-again]')!.click()
    await until(() => shown().length === 3, '다시 읽음')
    await press('끝내기')
    await until(() => text().includes('저장했다'), '저장')
    expect(cardsOf(A).sort()).toEqual(['쓰던 카드', '제목 late', '제목 one'].sort())
  })
  it('고치는 중에 다른 창이 치움 → 판이 남고 그렇게 말한다. 저장은 404이고 되돌리면 이어서 저장된다', async () => {
    await editing()
    const was = readFileSync(join(dir, A, 'ceo.json'), 'utf8')
    put(A, 1, { deleted: '2026-12-02T03:04:05Z' })
    tell()
    await until(() => text().includes('다른 곳에서 이 페이지를 치웠다'), '치움')
    await press('끝내기')
    await until(() => !!$('.home-trouble')?.textContent!.includes('되돌리면 이어서 저장할 수 있다'), '404')
    expect([shown(), readFileSync(join(dir, A, 'ceo.json'), 'utf8')]).toEqual([['제목 one', '쓰던 카드'], was])
    put(A, 1)
    tell()
    await until(() => !text().includes('다른 곳에서 이 페이지를 치웠다'), '되돌아옴')
    await press('끝내기')
    await until(() => text().includes('저장했다'), '저장')
    expect(cardsOf(A)).toEqual(['제목 one', '쓰던 카드'])
  })
  it('화면 밖에서 놓은 카드는 이 페이지에서 확인한다', async () => {
    put(A, 1)
    putCards(A, 'one')
    open(`/cns/ceo/b/${A}`)
    await until(() => !!$('[data-check-bar] [data-check=one]'), '확인할 카드')
    $('[data-check=one]')!.click()
    await until(() => !!dialog(), '확인 창')
    await press('봤다', 'dialog[open]')
    await until(() => !$('[data-check-bar]'), '봤음')
    expect(readdirSync(join(dir, A, '.confirmed'))).toEqual(['ceo.json'])
  })
})

describe.runIf(EDITION.capture)('갈무리 보기 (FP10)', () => {
  it('고치던 페이지를 치운 뒤에 켜도 이름과 id가 없다. 만들고 고치는 단추도 막힌다', async () => {
    put(A, 1)
    putCards(A, 'one')
    open(`/cns/ceo/b/${A}`)
    await press('고치기')
    await until(() => !!$('[data-finish]'), '고치는 중')
    put(A, 1, { deleted: '2026-12-02T03:04:05Z' })
    tell()
    await until(() => text().includes('다른 곳에서 이 페이지를 치웠다'), '치움')
    capture(true)
    const leaks = () => [MARK, A].filter((w) => `${document.documentElement.outerHTML} ${document.title} ${window.location.href}`.includes(w))
    await until(() => !leaks().length, '가림')
    expect($('[data-new]')).toBeNull()
  })
  it('이름 창을 연 채로 켜면 칸이 걷힌다', async () => {
    put(A, 1)
    open(`/cns/ceo/b/${A}`)
    await press('이름 바꾸기', 'main')
    await until(() => !!dialog()?.querySelector('input'), '이름 창')
    capture(true)
    await until(() => !dialog()?.querySelector('input'), '걷힘')
    expect(document.documentElement.outerHTML).not.toContain(MARK)
  })
})
