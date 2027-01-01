// `페르소나 관리`의 목록 · 상세 · 새 페르소나 창 (이슈 #21 걸음 4, docs/plan/plan-persona-create.md 5절, docs/security/security-persona-create.md PC14 · PC22 ~ PC24).
// 화면이 부르는 길은 실제 길(mountPersonas)이고 파일은 임시 폴더에 쓴다. 켬은 지어낸 줄이다. 사용자의 폴더 · DB에는 닿지 않는다. 서버만 보는 것은 my-persona-write.test.ts
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { PERSONA_REASONS, personaStoreOf } from '../../core-api/src/persona-store'
import { mountPersonas } from '../../core-api/src/personas'
import type { Db } from '../../../packages/db/src/client'
import type { PersonaPref } from '../../../packages/db/src/personas'
import { MY_PERSONA_COLORS, MY_PERSONA_LIMITS } from '../../../schemas/my-persona-schema'
import { JSDOM } from '../../../packages/ligand/node_modules/jsdom/lib/api.js'
import type { Root } from 'react-dom/client'

// 서버 코드와 화면을 한 파일에서: 환경은 node이고 창만 붙인다 (situation-manage.test.ts와 같음)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
const G = globalThis as Any
const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://127.0.0.1:43999/cns/ceo/personas', pretendToBeVisual: true })
G.window = dom.window
for (const k of Object.getOwnPropertyNames(dom.window)) if (!(k in globalThis)) Object.defineProperty(G, k, { configurable: true, get: () => (dom.window as Any)[k] })
G.matchMedia = dom.window.matchMedia = (() => ({ matches: true, addEventListener() {}, removeEventListener() {} })) as Any
G.__MADELEINE_SITE__ = 'author' // 쓰는 사이트의 화면 — 메모를 표에 묻는다
const { Event, KeyboardEvent } = dom.window as Any
const { createElement: h } = await import('react')
const { flushSync } = await import('react-dom')
const { createRoot } = await import('react-dom/client')
const { createMemoryRouter, Outlet, Route, RouterProvider, Routes, useLocation } = await import('react-router')
const { ASSEMBLY } = await import('../src/app/assembly')
const { isCaptureReady } = await import('../src/app/capture-ready')
const { AllPersonas, MyPersonaGate } = await import('../src/app/my-persona')
const { PERSONAS } = await import('../src/app/personas')
const { COLOR_VALUES, freshColor, MyPersonasProvider } = await import('../src/entities/my-persona')
const { SituationsProvider } = await import('../src/entities/situation')
const { PersonaAdminPage } = await import('../src/pages/personas')
const { usePersonaNav } = await import('../src/widgets/activity-bar')
const { NewSituation } = await import('../src/widgets/situation-new')
const { CAPTURE_KEY } = await import('../../../packages/foundry/src/shared/lib/capture')
const { CaptureGate, COVER_TEXT } = await import('@madeleine/foundry/capture-view')
const { MockProvider, TermsProvider } = await import('@madeleine/foundry/lib')
const { PersonaPrefsProvider, usePersona, usePersonas, useRememberPersona } = await import('@madeleine/foundry/persona')
const { adapterNative, LigandAdapterProvider } = await import('@madeleine/ligand')
const { ActivityBar } = await import('@madeleine/shell')

const [A, B] = ['p-aaaaaaaa', 'p-bbbbbbbb']
const HERE = '/cns/ceo/personas'
const WRITER = 'Gliam · 작가' // 앱에 든 것 가운데 어느 판에나 있는 것으로 시험한다
const DELETED = '2026-12-02T03:04:05Z'
const TMP = realpathSync(mkdtempSync(join(tmpdir(), 'my-persona-admin-')))
afterAll(() => rmSync(TMP, { recursive: true, force: true }))

let n = 0
let dir = ''
let prefs: PersonaPref[] = []
let asked: string[] = []
let sent: { path: string; body: Any }[] = []
let cut: ((path: string, method: string) => Response | undefined | Promise<Response | undefined>) | null = null
const gate = () => Promise.withResolvers<void>() // 답을 잡아 둔다
let app: Hono
const pref = (id: string, enabled: boolean, position = 50): PersonaPref => ({ id, enabled, position, isDefault: false })
const db = { select: () => ({ from: () => ({ orderBy: async () => prefs }) }) } as unknown as Db
const file = (id: string) => join(dir, `${id}.json`)
const raw = (id: string) => JSON.parse(readFileSync(file(id), 'utf8'))
const put = (id: string, label: string, more: object = {}) => writeFileSync(file(id), JSON.stringify({ id, label, ...more }))
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })
const UUIDS = [1, 2, 3].map((i) => `00000000-0000-4000-8000-00000000000${i}`)

const roots: Root[] = []
let where = ''
let names: string[] = []
beforeEach(() => {
  dir = join(TMP, String(n++))
  mkdirSync(dir, { mode: 0o700 })
  prefs = []
  asked = []
  sent = []
  cut = null
  app = new Hono().basePath('/api') as never
  mountPersonas(app as never, db, () => dir, personaStoreOf(() => dir, () => true, false))
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const { pathname, search } = new URL(url, 'http://x')
    asked.push(`${init.method ?? 'GET'} ${pathname}${search}`)
    if (init.body) sent.push({ path: pathname, body: JSON.parse(init.body as string) })
    const stop = await cut?.(pathname + search, init.method ?? 'GET')
    if (stop) return stop
    if (pathname.startsWith('/api/personas')) return app.request(pathname + search, { method: init.method, headers: init.headers, body: init.body } as RequestInit)
    if (pathname === '/api/portal/personas') return init.method === 'PUT' ? json((prefs = JSON.parse(init.body as string))) : json(prefs)
    if (pathname === '/api/situations') return json({ situations: [], problems: [] })
    if (pathname === '/api/memos') return json({ items: [], more: true, live: UUIDS.map((uid) => ({ uid, rev: 1 })), trash: [] })
    if (pathname === '/api/agents/session-desk') return json({ folders: [{ id: 1, name: '폴더', persona: A, position: 0 }, { id: 2, name: '남', persona: 'ceo', position: 1 }], repos: [], marks: [], gone: [] })
    if (pathname === '/api/data/portal.keywords') return json([{ id: 1, lens: [A] }, { id: 2, lens: [A] }, { id: 3, lens: [A, 'ceo'] }, { id: 4, lens: [] }])
    if (pathname === '/api/data/portal.links') return json([{ id: 1, lens: null }])
    return json([])
  })
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  const proto = window.HTMLDialogElement.prototype
  Object.assign(HTMLElement.prototype, { showPopover() {}, hidePopover() {}, scrollIntoView() {} })
  proto.showModal = function () { this.setAttribute('open', '') }
  proto.close = function () { this.removeAttribute('open') }
  dom.window.sessionStorage.clear()
  dom.window.localStorage.clear()
})
const clear = () => roots.splice(0).forEach((r) => r.unmount())
afterEach(() => {
  capture(false)
  clear()
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})
const Look = () => ((where = useLocation().pathname), (names = usePersonas().map((p) => p.label)), null)
const Bar = () => h(ActivityBar, usePersonaNav({ bar: [], gear: [], checks: [] }))
function Frame() {
  useRememberPersona()
  const bases = usePersonas().map((p) => p.base)
  return h('section', null, h(Bar, { key: usePersona().id }), h('main', null, h(CaptureGate, { ready: isCaptureReady(useLocation().pathname, bases), children: h(Outlet) })), h(NewSituation))
}
async function until(ok: () => unknown) {
  for (let i = 0; i < 1000; i++) {
    if (ok()) return
    await new Promise((r) => setTimeout(r, 3))
  }
  throw new Error(`기다리던 것이 오지 않았다: ${ok}\n${document.body.textContent}`)
}
// 앱을 새로 켠다
async function open(at = HERE, terms = true) {
  clear()
  const box = document.body.appendChild(document.createElement('div'))
  const root = createRoot(box)
  roots.push(root)
  const screens = h('div', null, h(Look), h(MyPersonaGate, null, h(Routes, null, h(Route, { element: h(Frame) }, h(Route, { path: HERE, element: h(PersonaAdminPage, { keeps: ['묶음이 준 줄'] }) }), h(Route, { path: '*', element: h('i', null, '홈') })))))
  const router = createMemoryRouter([{ path: '*', element: screens }], { initialEntries: [at] })
  const tree = h(LigandAdapterProvider, { adapter: adapterNative, children: h(RouterProvider, { router }) })
  flushSync(() => root.render(h(TermsProvider, { value: terms }, h(MockProvider, null, h(MyPersonasProvider, { children: h(AllPersonas, null, h(PersonaPrefsProvider, null, h(SituationsProvider, { children: tree }))) })))))
  await until(() => box.querySelector('.persona-badge'))
  await until(() => asked.includes('GET /api/personas') && !document.body.textContent!.includes('읽는 중'))
  return box
}
const all = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)]
const nameOf = (el: Element | null | undefined) => el?.getAttribute('aria-label') ?? el?.textContent
const button = (name: string) => all('button').find((b) => nameOf(b) === name)
const press = (el: HTMLElement | undefined) => flushSync(() => { el!.focus(); el!.click() })
const type = (el: HTMLElement, value: string) =>
  flushSync(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
const submit = (sel: string) => flushSync(() => (all(sel)[0] as HTMLFormElement).requestSubmit())
const rows = () => all('.persona-admin__name strong').map((x) => x.textContent)
const pick = (label: string) => press(all('.persona-admin__name').find((b) => b.querySelector('strong')?.textContent === label))
const check = (label: string) => all('.persona-admin input[type=checkbox]').find((x) => nameOf(x)?.startsWith(label)) as HTMLInputElement
const note = () => all('[role=status] .save-note')[0]?.textContent
const alert = () => all('[role=alert]')[0]?.textContent
const text = () => document.body.textContent!
const EDIT = '.persona-detail__edit'
function capture(on: boolean) {
  flushSync(() => {
    if (on) window.localStorage.setItem(CAPTURE_KEY, '{"v":1,"seed":7}')
    else window.localStorage.removeItem(CAPTURE_KEY)
    window.dispatchEvent(new Event('focus'))
  })
}
const quiet = () => new Promise((r) => setTimeout(r, 40))
const shut = () => {
  press(button('그만두기'))
  const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
  const cancel = new Event('cancel', { cancelable: true })
  const box = all('dialog[open]')[0]
  flushSync(() => {
    document.body.dispatchEvent(esc) // 초점이 창 밖으로 빠진 뒤에도
    box.dispatchEvent(cancel)
    box.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    box.click()
  })
  return [esc.defaultPrevented, cancel.defaultPrevented, all('dialog[open]').length]
}
const blocked = (name: string) => button(name)?.getAttribute('aria-disabled') === 'true'
const writes = () => asked.filter((a) => !a.startsWith('GET'))

it('만드는 사람의 말은 그 말을 보이는 판에서만', async () => {
  put(A, '정원사')
  const names = ['schemas/personas', '상태', '메시지', '첫 주소']
  await open()
  pick('정원사')
  expect(names.filter((w) => text().includes(w))).toEqual(names)
  await open(HERE, false)
  pick('정원사')
  expect(names.filter((w) => all('.persona-page').at(-1)!.textContent!.includes(w))).toEqual([])
  expect(all('.persona-detail__facts dt').map((x) => x.textContent)).toEqual(['만든 곳', '순서'])
})

describe('새 페르소나', () => {
  it('이름만 치면 만들어지고 그 홈으로 간다. 새로 고치지 않아도 목록과 배지 메뉴에 선다', async () => {
    await open()
    expect(text()).toContain('내가 만든 페르소나는 아직 없다')
    press(button('새 페르소나…'))
    expect([all('dialog input').length, document.activeElement === all('dialog input')[0], text().includes('끝이 있는 일이면 상황이 맞다'), !!button('새 상황…')]).toEqual([1, true, true, true])
    type(all('dialog input')[0], '  정원사 ')
    submit('dialog form')
    await until(() => where !== HERE)
    const [id] = readdirSync(dir).map((f) => f.slice(0, -5))
    const color = freshColor(PERSONAS.flatMap((p) => p.accent ?? []))
    expect([where, raw(id), names.at(-1), writes()]).toEqual([`/cns/${id}/home`, { id, label: '정원사', color }, '정원사', ['POST /api/personas']])
    await until(() => document.activeElement?.classList.contains('persona-badge'))
    press(all('.persona-badge')[0])
    await until(() => all('[role=menu]').length)
    expect(all('[role^=menuitem]').some((i) => i.textContent!.includes('정원사'))).toBe(true)
    expect(all('[role^=menuitem]').some((i) => i.textContent!.includes('새 페르소나'))).toBe(false)
  })
  it('만드는 동안에는 닫히지 않는다: 그만두기 · Esc · 바깥 누름 · 다른 단추. 못 만들면 풀린다', async () => {
    put(A, '정원사')
    prefs = [pref(A, false)]
    const hold = gate()
    let answer: Response | undefined = json({ detail: '시험 까닭' }, 500)
    cut = async (_, method) => (method === 'POST' ? (await hold.promise, answer) : undefined)
    await open()
    await until(() => !check('정원사').checked)
    press(button('새 페르소나…'))
    type(all('dialog input')[0], '정원사')
    submit('dialog form')
    expect([shut(), ['그만두기', '정원사 켜기', '새 상황…'].map((x) => button(x)!.getAttribute('aria-disabled')), where]).toEqual([[true, true, 1], ['true', 'true', 'true'], HERE])
    hold.resolve()
    await until(() => all('dialog [role=alert]').length)
    expect(where).toBe(HERE)
    answer = undefined
    press(button('그만두기'))
    expect(all('dialog[open]').length).toBe(0)
    press(button('새 페르소나…'))
    type(all('dialog input')[0], '항해사')
    submit('dialog form')
    await until(() => where.endsWith('/home'))
  })
  it('색은 덜 쓰인 것부터. 모두 쓰였으면 처음 것', () => {
    const every = MY_PERSONA_COLORS.map((c) => COLOR_VALUES[c])
    expect([freshColor([]), freshColor([COLOR_VALUES.slate]), freshColor([...every, COLOR_VALUES.slate]), freshColor(every)]).toEqual(['slate', 'amber', 'amber', 'slate'])
  })
  it('같은 이름은 알리되 막지 않는다. 꺼 둔 것이면 거기서 켠다 — 저장하지 않은 다른 고름은 남는다', async () => {
    put(A, '정원사')
    put(B, '항해사')
    prefs = [pref(B, false)]
    await open()
    press(check(WRITER))
    press(button('새 페르소나…'))
    type(all('dialog input')[0], '정원사')
    expect([all('dialog [role=status]')[0].textContent, button('만들기')!.getAttribute('aria-disabled')]).toEqual(['같은 이름이 이미 있다. 그래도 만들 수 있다.', 'false'])
    type(all('dialog input')[0], '항해사')
    press(button('항해사 켜기'))
    await until(() => note()?.startsWith('켰다'))
    expect([prefs.find((p) => p.id === B)!.enabled, prefs.find((p) => p.id === 'writer')!.enabled, check(WRITER).checked, check('항해사').checked, all('dialog[open]').length, readdirSync(dir).length]).toEqual([true, true, false, true, 0, 2])
    expect(nameOf(document.activeElement)).toContain('항해사')
  })
  it('끝이 있는 일이면: 이 창을 닫고 새 상황 창을 연다', async () => {
    await open()
    press(button('새 페르소나…'))
    press(button('새 상황…'))
    await until(() => all('dialog[open] h3')[0]?.textContent === '새 상황')
    expect(all('dialog[open]').length).toBe(1)
  })
  it('100개가 찼으면 단추가 막히고 까닭이 보인다. 틀린 파일까지 세어 찬 것은 만들 때 서버의 까닭이 창에 남는다', async () => {
    for (let i = 0; i < MY_PERSONA_LIMITS.files - 1; i++) put(`p-${String(i).padStart(8, '0')}`, `이름 ${i}`, i % 2 ? { deleted: DELETED } : {})
    writeFileSync(file(A), '{')
    await open()
    await until(() => text().includes('읽지 못한 파일'))
    press(button('새 페르소나…'))
    type(all('dialog input')[0], '정원사')
    submit('dialog form')
    await until(() => all('dialog [role=alert]').length)
    expect([all('dialog [role=alert]')[0].textContent, (all('dialog input')[0] as HTMLInputElement).value]).toEqual([PERSONA_REASONS.full, '정원사'])
    put(A, '하나 더')
    await open()
    await until(() => text().includes('100개가 찼다'))
    press(button('새 페르소나…'))
    expect([blocked('새 페르소나…'), all('dialog[open]').length]).toEqual([true, 0])
  })
})

describe('목록과 상세', () => {
  it('앱에 든 것은 읽기만. 만든 것은 이름 · 배지 · 색을 고치고, 안 바꾼 칸은 보내지 않는다', async () => {
    put(A, '정원사', { badge: '표', color: 'rose' })
    await open()
    pick(WRITER)
    expect([all('.persona-detail h3')[0].textContent!.includes(WRITER), all(EDIT).length, text().includes('이름과 색은 고칠 수 없다'), !!button('지우기…'), all('.persona-detail a')[0].getAttribute('href')]).toEqual([true, 0, true, false, PERSONAS.find((p) => p.id === 'writer')!.home])
    pick('정원사')
    const [name, mark] = all(`${EDIT} input[type=text]`) as HTMLInputElement[]
    expect([name.value, mark.value, (all(`${EDIT} input:checked`)[0] as HTMLInputElement).value, button('바꾸기')!.getAttribute('aria-disabled')]).toEqual(['정원사', '표', 'rose', 'true'])
    type(name, '항해사')
    submit(EDIT)
    await until(() => note() === '바꾸었다: 항해사')
    expect([raw(A), rows().includes('항해사'), rows().includes('정원사'), names.at(-1)]).toEqual([{ id: A, label: '항해사', badge: '표', color: 'rose' }, true, false, '항해사'])
    expect(Object.keys(sent.at(-1)!.body).sort()).toEqual(['label', 'seen'])
    await until(() => button('바꾸기')!.getAttribute('aria-disabled') === 'true')
    type(all(`${EDIT} input[type=text]`)[1], '')
    press(all(`${EDIT} input[value=leaf]`)[0])
    submit(EDIT)
    await until(() => raw(A).color === 'leaf')
    expect(raw(A)).toEqual({ id: A, label: '항해사', color: 'leaf' })
  })
  it('두 창: 다른 창이 먼저 고쳤으면 덮지 않고 알린다. 다시 읽은 이름이 보이고 치던 글은 남는다', async () => {
    put(A, '정원사', { color: 'rose' })
    await open()
    pick('정원사')
    type(all(`${EDIT} input[type=text]`)[0], '나중')
    put(A, '먼저', { color: 'leaf' })
    submit(EDIT)
    await until(() => alert())
    expect([alert(), raw(A).label]).toEqual([`바꾸지 못함: ${PERSONA_REASONS.changed}`, '먼저'])
    await until(() => rows().includes('먼저'))
    expect([(all(`${EDIT} input[type=text]`)[0] as HTMLInputElement).value, (all(`${EDIT} input:checked`)[0] as HTMLInputElement).value]).toEqual(['나중', 'leaf']) // 손대지 않은 색은 다시 읽은 것
    submit(EDIT)
    await until(() => raw(A).label === '나중')
    expect(raw(A).color).toBe('leaf')
  })
  it('이름을 고쳐도 저장하지 않은 켬 · 순서가 남는다. 고치던 것이 있으면 나가기 전에 묻는다', async () => {
    put(A, '정원사')
    await open()
    press(check(WRITER))
    const handle = all('.persona-admin__handle').at(-1)!
    handle.focus()
    flushSync(() => handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })))
    const order = rows()
    expect(order.at(-2)).toBe('정원사')
    pick('정원사')
    type(all(`${EDIT} input[type=text]`)[0], '항해사')
    submit(EDIT)
    await until(() => note() === '바꾸었다: 항해사')
    expect([rows(), check(WRITER).checked, writes()]).toEqual([order.map((x) => (x === '정원사' ? '항해사' : x)), false, [`POST /api/personas/${A}/edit`]])
    await new Promise((r) => setTimeout(r, 20)) // 이름을 고치던 표시가 걷힌 뒤에 — 남은 것은 저장하지 않은 켬 · 순서뿐이다
    press(all('.persona-detail a')[0])
    await until(() => text().includes('고치던 것이 있다'))
    expect(where).toBe(HERE)
    press(button('계속 고치기'))
    await until(() => !text().includes('고치던 것이 있다'))
    expect([check(WRITER).checked, nameOf(document.activeElement)?.includes('항해사')]).toEqual([false, true])
    press(button('저장'))
    await until(() => note()?.startsWith('저장함'))
    expect([prefs.map((p) => p.position), prefs.find((p) => p.id === 'writer')!.enabled, prefs.at(-2)!.id]).toEqual([prefs.map((_, i) => i), false, A])
  })
  it('바꾸기의 답을 기다리는 동안 더 친 칸은 남는다. 보낸 것과 같은 칸만 걷힌다', async () => {
    put(A, '정원사', { color: 'rose' })
    await open()
    pick('정원사')
    const [name, mark] = all(`${EDIT} input[type=text]`) as HTMLInputElement[]
    type(name, '항해사')
    press(all(`${EDIT} input[value=leaf]`)[0])
    const hold = gate()
    cut = async (_, method) => (method === 'POST' ? (await hold.promise, undefined) : undefined)
    submit(EDIT)
    type(name, '항해사 둘')
    type(mark, '둘')
    hold.resolve()
    await until(() => note() === '바꾸었다: 항해사')
    await quiet()
    expect([raw(A), name.value, mark.value, button('바꾸기')!.getAttribute('aria-disabled')]).toEqual([{ id: A, label: '항해사', color: 'leaf' }, '항해사 둘', '둘', 'false'])
    put(A, '항해사', { color: 'rose' }) // 걷힌 색은 다시 보내지 않는다
    submit(EDIT)
    await until(() => alert())
    await until(() => (all(`${EDIT} input:checked`)[0] as HTMLInputElement).value === 'rose')
    submit(EDIT)
    await until(() => raw(A).label === '항해사 둘')
    expect(raw(A)).toEqual({ id: A, label: '항해사 둘', badge: '둘', color: 'rose' })
  })
  it('켬 · 순서를 저장하는 동안 더 바꾼 것은 저장하지 않은 채로 남는다', async () => {
    await open()
    press(check(WRITER))
    const hold = gate()
    cut = async (_, method) => (method === 'PUT' ? (await hold.promise, undefined) : undefined)
    press(button('저장'))
    press(check('부모'))
    hold.resolve()
    await until(() => note()?.startsWith('저장함'))
    const on = (id: string) => prefs.find((p) => p.id === id)!.enabled
    expect([on('writer'), on('parent'), check(WRITER).checked, check('부모').checked, blocked('저장')]).toEqual([false, true, false, false, false])
    press(button('저장'))
    await until(() => !on('parent'))
    await until(() => !button('저장')) // 저장할 것이 없으면 단추도 없다
  })
  it('늦게 온 읽기의 답이 방금 저장한 켬을 덮지 않는다. 저장하지 못했으면 그 답을 쓴다', async () => {
    for (const fails of [false, true]) {
      prefs = [pref('ceo', true), pref('parent', false)]
      const hold = gate()
      const old = json(prefs)
      cut = async (path, method) => {
        if (path !== '/api/portal/personas') return undefined
        if (method === 'PUT') return fails ? json({ detail: '시험' }, 500) : undefined
        return (await hold.promise, old)
      }
      await open()
      press(check(WRITER))
      press(button('저장'))
      await until(() => (fails ? alert() : note()?.startsWith('저장함')))
      hold.resolve()
      await quiet()
      if (fails) press(button('바꾼 것 버리기'))
      expect([fails, check(WRITER).checked, check('부모').checked]).toEqual([fails, fails, !fails])
    }
  })
  it('끄고 저장한 뒤에만 지운다. 지우고 되돌린 앞뒤가 같고 꺼진 채이고, 초점이 갈 곳이 있다', async () => {
    put(A, '정원사', { badge: '표' })
    await open()
    pick('정원사')
    expect([!!button('지우기…'), text().includes('지우려면 먼저 끄고 저장한다')]).toEqual([false, true])
    press(check('정원사'))
    expect(button('지우기…')).toBeUndefined() // 저장하기 전
    press(button('저장'))
    await until(() => button('지우기…'))
    const before = raw(A)
    expect(asked.some((a) => a.includes('/api/memos'))).toBe(false)
    press(button('지우기…'))
    const ask = () => all('.persona-detail__ask')[0]?.textContent ?? ''
    expect([nameOf(document.activeElement), ['메모', '이름과 홈의 카드', '세션 폴더', '키워드', '꺼진 채로'].filter((w) => !ask().includes(w))]).toEqual(['그만두기', []])
    await until(() => ask().includes('메모 3개') && ask().includes('세션 폴더 1개') && ask().includes('키워드 2개 · 링크 0개'))
    flushSync(() => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect([ask(), document.activeElement?.tagName, raw(A)]).toEqual(['', 'H3', before])
    press(button('지우기…'))
    press(button('지우기'))
    await until(() => nameOf(document.activeElement) === '정원사 되돌리기')
    expect([typeof raw(A).deleted, rows().includes('정원사'), names.includes('정원사'), note()]).toEqual(['string', false, false, '지웠다: 정원사. 아래 "지운 것"에서 되돌릴 수 있다'])
    await open() // 앱을 다시 켜도 지운 것에 있다
    await until(() => button('정원사 되돌리기'))
    press(button('정원사 되돌리기'))
    await until(() => nameOf(document.activeElement)?.includes('정원사') && document.activeElement?.classList.contains('persona-admin__name'))
    expect([raw(A), check('정원사').checked, prefs.find((p) => p.id === A)!.enabled, all('#persona-gone').length]).toEqual([before, false, false, 0])
  })
  it('세지 못하면 수 없이 "남는다"고 적는다', async () => {
    put(A, '정원사')
    prefs = [pref(A, false)]
    cut = (p) => (/memos|session-desk|\/api\/data/.test(p) ? json({ detail: '시험' }, 500) : undefined)
    await open()
    pick('정원사')
    press(button('지우기…'))
    await until(() => asked.some((a) => a.includes('portal.links')))
    await new Promise((r) => setTimeout(r, 30))
    expect(all('.persona-detail__ask li').map((x) => x.textContent)).toEqual(['이름과 홈의 카드', '묶음이 준 줄', '메모', '이은 세션 폴더', '이 페르소나에만 보이는 키워드 · 링크'])
  })
  it('세션 폴더의 길이 없는 판(404)에서는 그 줄이 없다. 닿지 않은 것이면 남는다 (#269)', async () => {
    put(A, '정원사')
    prefs = [pref(A, false)]
    for (const [answer, there] of [[() => new Response('404 Not Found', { status: 404 }), false], [() => { throw new TypeError('Failed to fetch') }, true]] as const) {
      cut = (p) => (p.includes('session-desk') ? answer() : undefined)
      await open()
      pick('정원사')
      press(button('지우기…'))
      const lines = () => all('.persona-detail__ask li').map((x) => x.textContent!)
      await until(() => lines().some((t) => t.includes('키워드 2개')))
      await new Promise((r) => setTimeout(r, 30))
      expect([lines().includes('이은 세션 폴더'), lines().length]).toEqual([there, there ? 5 : 4])
    }
  })
  it('서버가 켜진 것으로 보면 지우지 않고 알린다', async () => {
    put(A, '정원사')
    prefs = [pref(A, false)]
    await open()
    pick('정원사')
    prefs = [pref(A, true)] // 그사이 다른 창이 켰다
    press(button('지우기…'))
    press(button('지우기'))
    await until(() => alert())
    expect([alert(), raw(A).deleted]).toEqual([`지우지 못함: ${PERSONA_REASONS.on}`, undefined])
    await until(() => check('정원사').checked)
  })
})

describe('저장 자리 · 순서 · 기본', () => {
  const noteBox = () => all('.persona-note')[0]
  const unset = () => all('.persona-admin__unset input')[0] as HTMLInputElement
  it('저장하지 않은 고름이 있을 때만 두 단추가 뜬다. 모두 끄면 까닭이 알림으로 서고 저장이 막힌다. 버리면 초점이 알림 자리에 남는다', async () => {
    await open()
    expect([!!button('저장'), !!button('바꾼 것 버리기'), all('.persona-note [role=status]').length]).toEqual([false, false, 1])
    press(check(WRITER))
    expect([noteBox().textContent!.includes('저장하지 않은 것이 있다'), blocked('저장')]).toEqual([true, false])
    all('.persona-admin input:checked[type=checkbox]').forEach((x) => press(x))
    expect([alert(), blocked('저장'), document.getElementById(button('저장')!.getAttribute('aria-describedby')!)?.textContent]).toEqual(['하나는 켜야 한다', true, '하나는 켜야 한다'])
    press(button('바꾼 것 버리기'))
    expect([check(WRITER).checked, note(), !!button('저장'), document.activeElement === noteBox()]).toEqual([true, '바꾼 것을 버렸다', false, true])
  })
  it('상세의 위로 · 아래로로 옮긴다. 끝에서는 막히고 초점은 그 단추에 남는다', async () => {
    await open()
    const [first, second] = rows()
    pick(second!)
    press(button('위로'))
    expect([rows().slice(0, 2), blocked('위로'), blocked('아래로'), document.activeElement === button('위로')]).toEqual([[second, first], true, false, true])
    press(button('위로'))
    expect(rows()[0]).toBe(second)
    pick(rows().at(-1)!)
    expect([blocked('위로'), blocked('아래로')]).toEqual([false, true])
  })
  it('기본을 골랐다가 "정하지 않음"으로 되돌린다. 읽히는 이름에 보이는 글이 있다', async () => {
    prefs = [{ ...pref('writer', true), isDefault: true }]
    await open()
    await until(() => !unset().checked)
    const label = all('.persona-admin__default.is-default')[0]
    expect([label.textContent, nameOf(label.querySelector('input'))]).toEqual(['기본', `${WRITER} 기본`])
    press(unset())
    expect([unset().checked, unset().parentElement!.textContent!.startsWith('메뉴 맨 위 (정하지 않음)')]).toEqual([true, true])
    press(button('저장'))
    await until(() => note()?.startsWith('저장함'))
    expect(prefs.some((p) => p.isDefault)).toBe(false)
  })
  it('틀린 칸이 스스로 까닭을 가리킨다. 다른 줄로 가면 그 줄에 "고치는 중"이 남고, 고른 이름을 또 누르면 상세의 제목으로 간다', async () => {
    put(A, '정원사')
    await open()
    pick('정원사')
    const [name, mark] = all(`${EDIT} input[type=text]`)
    type(mark, '세글자')
    const why = document.getElementById(mark.getAttribute('aria-describedby')!)
    expect([name.getAttribute('aria-invalid'), mark.getAttribute('aria-invalid'), why?.textContent, blocked('바꾸기')]).toEqual([null, 'true', '배지는 보이는 글자 2자까지다', true])
    pick(WRITER)
    expect(all('.persona-admin__name').filter((b) => b.textContent!.includes('고치는 중')).map((b) => b.querySelector('strong')!.textContent)).toEqual(['정원사'])
    all('.persona-admin__name')[0].focus()
    pick(WRITER)
    expect([document.activeElement?.tagName, document.activeElement?.textContent?.includes(WRITER)]).toEqual(['H3', true])
  })
})

describe('못 읽을 때와 갈무리 보기', () => {
  it('목록을 못 읽으면 저장과 만들기가 잠기고, 다시 읽으면 풀린다. 지운 것만 못 읽으면 거기만 알린다', async () => {
    put(A, '정원사')
    cut = (p) => (p.startsWith('/api/personas') ? json({ detail: '시험 까닭' }, 500) : undefined)
    await open()
    press(check(WRITER))
    expect([blocked('저장'), blocked('새 페르소나…'), alert()?.includes('지금은 저장할 수 없다')]).toEqual([true, true, true])
    cut = null
    press(button('다시 읽기'))
    await until(() => rows().includes('정원사'))
    expect(blocked('저장')).toBe(false)
    cut = (p) => (p.endsWith('?deleted=1') ? json({ detail: '시험 까닭' }, 500) : undefined)
    await open()
    await until(() => alert()?.includes('지운 것을 읽지 못했다'))
    expect(rows()).toContain('정원사')
  })
  it('켠 채로 열면 덮개만 있고 이름 칸이 없다. 창을 연 채로 켜면 닫히고, 나간 쓰기와 메모의 요청이 없다 (PC24)', async () => {
    put(A, '표식이름')
    prefs = [pref(A, false)]
    await open('/cns/ceo/company')
    capture(true)
    await open() // 켠 채로 그 주소를 연다
    expect([text().includes(COVER_TEXT), all('main input, dialog input').length, text().includes('표식'), asked.some((a) => a.includes('deleted=1'))]).toEqual([true, 0, false, false])
    capture(false)
    await until(() => rows().includes('표식이름'))
    pick('표식이름')
    press(button('지우기…'))
    press(button('새 페르소나…'))
    type(all('dialog input')[0], '쓰던 이름')
    asked = []
    capture(true)
    await until(() => text().includes(COVER_TEXT))
    await new Promise((r) => setTimeout(r, 30))
    expect([all('dialog input').length, asked.filter((a) => !a.startsWith('GET') || a.includes('/api/memos')), document.body.innerHTML.includes('표식')]).toEqual([0, [], false])
    expect(ASSEMBLY.screens.find((s) => s.id === 'personas')!.captureReady).toBeUndefined()
  })
})
