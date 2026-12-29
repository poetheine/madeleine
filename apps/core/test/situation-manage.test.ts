// 상황을 만들고 치우기 (이슈 #196 걸음 5, docs/spec/spec-situations.md 4 · 5-2절, docs/security/security-situations.md SI5 · SI9 · SI15 · SI20 · SI21).
// 화면이 부르는 길은 실제 길(mountSituations)이고 파일은 임시 폴더에 쓴다. 사용자의 폴더 · DB에는 닿지 않는다. 이름은 지어낸 것이다. 문은 assembly-api.test.ts
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { REAL_IO } from '../../core-api/src/home/store'
import { newSituationId, SITUATION_ACTIONS, situationStoreOf, STORE_REASONS } from '../../core-api/src/situation-store'
import { isActionRoute, isCreateRoute, mountSituations } from '../../core-api/src/situations'
import type { Db } from '../../../packages/db/src/client'
import { links } from '../../../packages/db/src/tables/portal/links'
import { isSituationId } from '../../../schemas/situation-schema'
import { situationHome } from '../../../schemas/situation-home'

import { JSDOM } from '../../../packages/ligand/node_modules/jsdom/lib/api.js'
import type { ReactNode } from 'react'
import type { Root } from 'react-dom/client'

// 서버 코드와 화면을 한 파일에서: 환경은 node이고 창만 붙인다 (situation-draws.test.ts와 같음)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
const G = globalThis as Any
const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://127.0.0.1:43999/cns/situations', pretendToBeVisual: true })
G.window = dom.window
for (const k of Object.getOwnPropertyNames(dom.window)) if (!(k in globalThis)) Object.defineProperty(G, k, { configurable: true, get: () => (dom.window as Any)[k] })
G.matchMedia = dom.window.matchMedia = (() => ({ matches: true, addEventListener() {}, removeEventListener() {} })) as Any
const { Event, KeyboardEvent } = dom.window as Any // node의 것은 jsdom이 받지 않는다
const { createElement: h } = await import('react')
const { flushSync } = await import('react-dom')
const { createRoot } = await import('react-dom/client')
const { createMemoryRouter, Outlet, Route, RouterProvider, Routes, useLocation } = await import('react-router')
const { ASSEMBLY } = await import('../src/app/assembly')
const { PERSONAS } = await import('../src/app/personas')
const { SituationLens, situationRoutes } = await import('../src/app/situation')
const { SituationsProvider } = await import('../src/entities/situation')
const { SchemaPage } = await import('../src/pages/schema-page')
const { usePersonaNav } = await import('../src/widgets/activity-bar')
const { NewSituation } = await import('../src/widgets/situation-new')
const { CAPTURE_KEY } = await import('../../../packages/foundry/src/shared/lib/capture')
const { coverHrefs } = await import('@madeleine/foundry/capture-view')
const { MockProvider } = await import('@madeleine/foundry/lib')
const { PersonaListProvider, PersonaPrefsProvider, usePersona, useRememberPersona } = await import('@madeleine/foundry/persona')
const { adapterNative, LigandAdapterProvider } = await import('@madeleine/ligand')
const { ActivityBar } = await import('@madeleine/shell')

const [A, B, C] = ['s-aaaaaa', 's-bbbbbb', 's-cccccc']
const MARK = '표식이름'
const TMP = realpathSync(mkdtempSync(join(tmpdir(), 'situation-manage-')))
afterAll(() => rmSync(TMP, { recursive: true, force: true }))

let n = 0
let dir = ''
let asked: { method: string; path: string; text: string }[] = []
let cut: ((path: string, method: string) => Response | undefined | Promise<Response | undefined>) | null = null
const gate = () => Promise.withResolvers<void>() // 답을 잡아 둔다
const file = (id: string) => join(dir, `${id}.json`)
const raw = (id: string) => JSON.parse(readFileSync(file(id), 'utf8'))
const put = (id: string, over: object | string = {}) => writeFileSync(file(id), typeof over === 'string' ? over : JSON.stringify({ $schema: '../x.json', id, kind: 'situation', label: `${MARK} ${id.at(-1)}`, draws: ['ceo', 'writer'], note: '사람이 적은 글', ...over }))
const look = () => (existsSync(dir) ? readdirSync(dir).sort().map((f) => [f, readFileSync(join(dir, f), 'utf8')]) : null)

const COUNTS = [{ id: A, n: 2 }, { id: B, n: 3 }, { id: C, n: 4 }]
const db = { select: () => ({ from: (t: unknown) => ({ innerJoin: () => ({ where: () => ({ groupBy: async () => (t === links ? COUNTS : []) }) }) }) }) } as unknown as Db
let app: Hono
const store = (writable = true, own = false) => situationStoreOf(() => dir, () => writable, own)
const send = async (method: string, path: string, body?: unknown) => {
  const res = await app.request(`/api/situations${path}`, { method, ...(body !== undefined && { headers: { 'content-type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) }) })
  const text = await res.text()
  expect(res.headers.get('cache-control')).toBe('no-store')
  expect(text).not.toContain(TMP)
  if (method === 'POST') expect(text).not.toContain(MARK) // 이름은 목록의 답에만 (SI5)
  return { status: res.status, text, body: JSON.parse(text) as Record<string, unknown> & { situations: { id: string; seen: string; deleted?: string; held: object }[] } }
}
const make = (label = `${MARK} 새것`, more: object = {}) => send('POST', '', { label, from: 'writer', ...more })
const listed = async (deleted = false) => (await send('GET', deleted ? '?deleted=1' : '')).body.situations
const seenOf = async (id: string) => [...(await listed()), ...(await listed(true))].find((s) => s.id === id)?.seen ?? 'x'
const act = async (id: string, action: string, more: object = {}) => send('POST', `/${id}/${action}`, { seen: await seenOf(id), ...more })

const said: ReturnType<typeof vi.spyOn>[] = []
beforeEach(() => {
  dir = join(TMP, String(n++))
  mkdirSync(dir, { mode: 0o700 })
  asked = []
  cut = null
  app = new Hono().basePath('/api') as never
  mountSituations(app as never, db, () => dir, store())
  said.push(...(['log', 'info', 'warn'] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => undefined)))
})
afterEach(() => {
  expect(JSON.stringify(said.map((s) => s.mock.calls))).not.toContain(MARK)
  said.splice(0).forEach((s) => s.mockRestore())
})

describe('만들기', () => {
  it('파일 하나가 생긴다. id는 s- + 여섯 자이고 이름에서 짓지 않는다. 답에는 이름이 없다', async () => {
    const r = await make(`  ${MARK}  `)
    const id = r.body.id as string
    expect([r.status, Object.keys(r.body).sort(), /^s-[a-z0-9]{6}$/.test(id), readdirSync(dir)]).toEqual([201, ['id', 'seen'], true, [`${id}.json`]])
    expect([raw(id), statSync(file(id)).mode & 0o777]).toEqual([{ id, kind: 'situation', label: MARK, draws: ['writer'] }, 0o600])
    expect((await listed()).map((s) => [s.id, s.seen])).toEqual([[id, r.body.seen]])
    const ids = Array.from({ length: 500 }, newSituationId)
    expect([ids.every((x) => /^s-[a-z0-9]{6}$/.test(x) && isSituationId(x)), new Set(ids).size]).toEqual([true, 500])
  })
  it('폴더가 없으면 이때 0700으로 만든다. 고리 · 남이 고칠 수 있는 폴더 · 닫힌 사이트에는 쓰지 않는다', async () => {
    const top = dir
    dir = join(top, 'data', 'situations')
    store(true, true).create({ label: 'x', from: 'ceo' })
    expect([statSync(dir).mode & 0o777, readdirSync(dir).length]).toEqual([0o700, 1])
    const real = dir
    dir = join(top, 'link')
    symlinkSync(real, dir)
    expect((await make()).status).toBe(500)
    dir = join(top, 'loose')
    mkdirSync(dir)
    chmodSync(dir, 0o777)
    expect([(await make()).status, readdirSync(dir), readdirSync(real).length]).toEqual([500, [], 1])
    chmodSync(dir, 0o700)
    expect(() => store(false).create({ label: 'x', from: 'ceo' })).toThrow(STORE_REASONS.closed)
  })
  it('있는 파일의 id와 겹치면 다시 짓고, 그사이 생긴 파일을 덮지 않는다', () => {
    put(A, { away: '2026-12-01', deleted: '2026-12-02T00:00:00Z' })
    const ids = [A, A, B]
    expect(store().create({ label: 'x', from: 'ceo' }, REAL_IO, () => ids.shift()!).id).toBe(B)
    const io = { ...REAL_IO, beforeSwap: () => put(C) }
    expect(() => store().create({ label: 'x', from: 'ceo' }, io, () => C)).toThrow(STORE_REASONS.changed)
    expect(raw(C).label).toBe(`${MARK} c`)
  })
  it('100개는 지운 것과 틀린 것까지 센다: 409, 목록 그대로', async () => {
    for (let i = 0; i < 98; i++) put(`s-${String(i).padStart(6, '0')}`, i % 2 ? { away: '2026-12-01', deleted: '2026-12-02T00:00:00Z' } : {})
    put(A, '{')
    expect((await make()).status).toBe(201)
    const before = [look(), await listed()]
    const r = await make()
    expect([r.status, r.body.detail]).toEqual([409, STORE_REASONS.full])
    expect([look(), await listed()]).toEqual(before)
  })
  it('본문: 틀리면 400이고 파일이 생기지 않는다', async () => {
    for (const body of [{}, [], { label: MARK }, { label: '', from: 'ceo' }, { label: '  ', from: 'ceo' }, { label: 'x'.repeat(41), from: 'ceo' }, { label: `${MARK}\u200b`, from: 'ceo' }, { label: 3, from: 'ceo' }, { label: MARK, from: 'nope' }, { label: MARK, from: A }, { label: MARK, from: 'ceo', id: A }, { label: MARK, from: 'ceo', badge: '표식이' }, '{']) expect([body, (await send('POST', '', body)).status]).toEqual([body, 400])
    expect(look()).toEqual([])
    expect((await send('POST', '')).status).toBe(415)
  })
})

describe('이름 바꾸기 · 치워 두기 · 다시 열기 · 지우기 · 되돌리기', () => {
  it('맡은 칸만 바뀐다 — $schema · note · draws · badge는 그대로 (SI20)', async () => {
    put(A, { badge: '표' })
    const start = raw(A)
    expect((await act(A, 'rename', { label: ` ${MARK} 둘 ` })).status).toBe(200)
    expect(raw(A)).toEqual({ ...start, label: `${MARK} 둘` })
    await act(A, 'rename', { label: MARK, badge: '새' })
    expect(raw(A)).toEqual({ ...start, label: MARK, badge: '새' })
    await act(A, 'rename', { label: start.label, badge: null })
    const { badge: _, ...plain } = start
    expect(raw(A)).toEqual(plain)
    const away = await act(A, 'away', { day: '2026-12-23' })
    expect([away.body.away, raw(A)]).toEqual(['2026-12-23', { ...plain, away: '2026-12-23' }])
    const dead = await act(A, 'delete')
    expect([typeof dead.body.deleted, raw(A)]).toEqual(['string', { ...plain, away: '2026-12-23', deleted: dead.body.deleted }])
    const back = await act(A, 'restore')
    expect([back.body.away, raw(A)]).toEqual(['2026-12-23', { ...plain, away: '2026-12-23' }])
    await act(A, 'open')
    expect([raw(A), statSync(file(A)).mode & 0o777, readdirSync(dir)]).toEqual([plain, 0o600, [`${A}.json`]])
  })
  it('차례가 틀리면 409이고 파일은 그대로다', async () => {
    put(A)
    put(B, { away: '2026-12-01' })
    put(C, { away: '2026-12-01', deleted: '2026-12-02T00:00:00Z' })
    const before = look()
    const day = { day: '2026-12-23' }
    const got = []
    for (const [id, action, more] of [[A, 'open'], [A, 'delete'], [A, 'restore'], [B, 'away', day], [B, 'restore'], [C, 'rename', { label: 'x' }], [C, 'away', day], [C, 'open'], [C, 'delete']] as const) {
      const r = await act(id, action, more)
      got.push([r.status, r.body.detail])
    }
    const R = STORE_REASONS
    expect(got).toEqual([[409, R.isOpen], [409, R.first], [409, R.kept], [409, R.isAway], [409, R.kept], [404, R.gone], [404, R.gone], [404, R.gone], [404, R.gone]])
    for (const day of ['2026-02-30', '오늘', undefined]) expect((await act(A, 'away', { day })).status).toBe(400)
    expect(look()).toEqual(before)
  })
  it('틀린 파일은 덮지 않고, 지문이 다르거나 쓰다 끊기면 앞 파일 그대로다', async () => {
    put(A, '{')
    put(B, { more: 1 })
    put(C)
    const before = look()
    for (const id of [A, B]) for (const [action, more] of [['rename', { label: 'x' }], ['delete', {}]] as const) expect([id, action, (await send('POST', `/${id}/${action}`, { seen: 'x', ...more })).body.detail]).toEqual([id, action, STORE_REASONS.bad])
    expect((await send('POST', `/${C}/rename`, { seen: '0'.repeat(64), label: 'x' })).status).toBe(409)
    expect((await send('POST', '/s-zzzzzz/rename', { seen: 'x', label: 'x' })).status).toBe(404)
    const seen = await seenOf(C)
    const boom = () => {
      throw new Error('끊김')
    }
    for (const io of [{ ...REAL_IO, write: boom }, { ...REAL_IO, rename: boom }]) expect(() => store().change(C, seen, { action: 'rename', label: 'x' }, io)).toThrow(STORE_REASONS.write)
    expect(look()).toEqual(before) // 남은 임시 파일도 없다
    expect(() => store().change(C, seen, { action: 'rename', label: 'x' }, { ...REAL_IO, beforeSwap: () => put(C, { note: '그사이' }) })).toThrow(STORE_REASONS.changed)
    expect(raw(C).note).toBe('그사이')
  })
  it('지우고 되돌린 앞뒤로 담긴 수가 같다. 켤 때의 답에는 지운 것이 없고 ?deleted=1에만 있다', async () => {
    put(A)
    put(B, { away: '2026-12-01' })
    const before = (await listed()).find((s) => s.id === B)!
    await act(B, 'delete')
    const plain = await send('GET', '')
    expect([plain.body.situations.map((s) => s.id), plain.text.includes(`${MARK} b`), plain.text.includes('deleted')]).toEqual([[A], false, false])
    const [gone, ...rest] = await listed(true)
    expect([gone.id, gone.held, typeof gone.deleted, rest]).toEqual([B, before.held, 'string', []])
    await act(B, 'restore')
    expect([(await listed()).find((s) => s.id === B), await listed(true)]).toEqual([{ ...before, seen: expect.any(String) }, []])
    for (const q of ['?deleted=0', '?deleted', '?x=1', '?deleted=1&x=1', '?deleted=1&deleted=1']) expect([q, (await send('GET', q)).status]).toEqual([q, 400])
  })
  it('길의 꼴', () => {
    expect([isCreateRoute('POST', '/api/situations'), isCreateRoute('POST', '/api/situations/'), isCreateRoute('GET', '/api/situations')]).toEqual([true, false, false])
    for (const a of SITUATION_ACTIONS) expect(isActionRoute('POST', `/api/situations/${A}/${a}`)).toBe(true)
    for (const [m, p] of [['GET', `${A}/open`], ['POST', `${A}/items`], ['POST', `${A}/open/`], ['POST', '%2e%2e/open'], ['POST', `${A}/purge`]]) expect([m, p, isActionRoute(m, `/api/situations/${p}`)]).toEqual([m, p, false])
  })
})

// ── 화면 ──
const json = (v: unknown) => new Response(JSON.stringify(v), { headers: { 'content-type': 'application/json' } })
const roots: Root[] = []
let where = ''
beforeEach(() => {
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const { pathname, searchParams, search } = new URL(url, 'http://x')
    const stop = await cut?.(pathname + search, init.method ?? 'GET')
    if (stop) return stop
    if (pathname.startsWith('/api/situations')) {
      const res = await app.request(pathname + search, { method: init.method, headers: init.headers, body: init.body } as RequestInit)
      asked.push({ method: init.method ?? 'GET', path: pathname + search, text: await res.clone().text() })
      return res
    }
    if (pathname === '/api/pages') return json({ pages: [], homes: [situationHome(searchParams.get('persona')!)], borrowed: [], errors: [] })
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
afterEach(() => {
  roots.splice(0).forEach((r) => r.unmount())
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})
const Look = () => ((where = useLocation().pathname), null)
const Bar = () => h(ActivityBar, usePersonaNav({ bar: [], gear: [], checks: [] }))
function Frame({ children }: { children?: ReactNode }) {
  useRememberPersona()
  return h('section', null, h(Bar, { key: usePersona().id }), h('main', null, children ?? h(Outlet)), h(NewSituation))
}
const ALL = ASSEMBLY.screens.find((x) => x.id === 'situations') // `모든 상황…`은 묶음의 선언에 있다 (always.tsx)
const tools = { Frame, SchemaPage, EmptyPage: () => null, pieces: ASSEMBLY.pieces, goes: [] } as never
async function until(ok: () => unknown) {
  for (let i = 0; i < 1000; i++) {
    if (ok()) return
    await new Promise((r) => setTimeout(r, 3))
  }
  throw new Error(`기다리던 것이 오지 않았다: ${ok}\n${document.body.textContent}`)
}
// 앱을 새로 켠다
async function open(at: string) {
  roots.splice(0).forEach((r) => r.unmount())
  const box = document.body.appendChild(document.createElement('div'))
  const root = createRoot(box)
  roots.push(root)
  const screens = h(SituationLens, null, h(Look), h(Routes, null, h(Route, { path: '/cns/ceo/*', element: h(Frame) }), h(Route, { element: h(Frame) }, h(Route, { path: ALL!.path as string, element: ALL!.element as ReactNode })), situationRoutes(tools)))
  const router = createMemoryRouter([{ path: '*', element: screens }], { initialEntries: [at] })
  coverHrefs(router)
  const tree = h(LigandAdapterProvider, { adapter: adapterNative, children: h(RouterProvider, { router }) })
  flushSync(() => root.render(h(MockProvider, null, h(PersonaListProvider, { value: PERSONAS }, h(PersonaPrefsProvider, null, h(SituationsProvider, { off: false }, tree))))))
  await until(() => box.querySelector('.persona-badge'))
  return box
}
const all = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)]
const button = (name: string) => all('button').find((b) => (b.getAttribute('aria-label') ?? b.textContent) === name)
const press = (el: HTMLElement | undefined) => flushSync(() => { el!.focus(); el!.click() })
const type = (el: HTMLInputElement, value: string) =>
  flushSync(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
const menu = async () => {
  press(all('.persona-badge')[0])
  await until(() => all('[role=menu]').length)
  return all('[role=menuitem]')
}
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
const heads = () => all('h3').map((x) => x.textContent)
const status = () => all('[role=status].sr-only')[0]?.textContent
const focused = () => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent
const capture = (on: boolean) =>
  flushSync(() => {
    if (on) window.localStorage.setItem(CAPTURE_KEY, '{"v":1,"seed":7}')
    else window.localStorage.removeItem(CAPTURE_KEY)
    window.dispatchEvent(new Event('focus'))
  })

describe('배지 메뉴와 만드는 창', () => {
  it('상황이 하나도 없으면 `새 상황…`과 `모든 상황…`만 는다. 이름만 적으면 만들어지고 바로 들어간다', async () => {
    await open('/cns/ceo/company')
    await until(() => asked.length)
    const items = await menu()
    expect([items.slice(-2).map((i) => i.textContent), all('[role=menu] [role=group]').length, items.filter((i) => i.textContent!.includes('상황')).length]).toEqual([['새 상황…', '모든 상황…'], 0, 2])
    press(items.at(-2))
    await until(() => all('dialog input').length)
    expect([focused(), button('만들기')!.getAttribute('aria-disabled'), all('dialog a')[0].getAttribute('href')]).toEqual(['', 'true', '/cns/situations'])
    type(all('dialog input')[0] as HTMLInputElement, ` ${MARK} 하나 `)
    flushSync(() => (all('dialog form')[0] as HTMLFormElement).requestSubmit())
    await until(() => where !== '/cns/ceo/company' && all('h2')[0]?.textContent?.includes(MARK))
    const id = where.split('/')[2]
    expect([raw(id), all('dialog[open]').length]).toEqual([{ id, kind: 'situation', label: `${MARK} 하나`, draws: ['ceo'] }, 0])
    await until(() => document.activeElement?.classList.contains('persona-badge'))
    expect(focused()).toBe(`상황: ${MARK} 하나 (바꾸기)`)
    expect((await menu()).slice(-3).map((i) => i.textContent)).toEqual([`표${MARK} 하나`, '새 상황…', '모든 상황…'])
  })
  it('만드는 동안에는 닫히지 않는다: 그만두기 · Esc · 바깥 누름 · 목록으로 가는 고리. 다 만들면 들어간다', async () => {
    await open('/cns/ceo/company')
    await until(() => asked.length)
    press((await menu()).at(-2))
    await until(() => all('dialog input').length)
    type(all('dialog input')[0] as HTMLInputElement, MARK)
    const hold = gate()
    cut = async (_, method) => (method === 'POST' ? (await hold.promise, undefined) : undefined)
    press(button('만들기'))
    press(all('dialog a')[0])
    expect([shut(), where]).toEqual([[true, true, 1], '/cns/ceo/company'])
    hold.resolve()
    await until(() => where !== '/cns/ceo/company')
    expect([where, all('dialog[open]').length]).toEqual([`/cns/${look()![0][0].slice(0, -5)}`, 0])
  })
  it('못 만들면 까닭이 보이고 친 이름이 남는다. 목록을 못 읽었으면 메뉴에 "읽지 못했다"와 다시 읽기', async () => {
    await open('/cns/ceo/company')
    await until(() => asked.length)
    press((await menu()).at(-2))
    await until(() => all('dialog input').length)
    const input = all('dialog input')[0] as HTMLInputElement
    type(input, 'x'.repeat(41))
    expect(all('#sit-new-why')[0].textContent).toBe('이름은 40자까지다')
    type(input, MARK)
    cut = (p) => (p === '/api/situations' ? new Response(JSON.stringify({ detail: STORE_REASONS.full }), { status: 409 }) : undefined)
    press(button('만들기'))
    await until(() => all('dialog [role=alert]').length)
    expect([all('dialog [role=alert]')[0].textContent, input.value, look()]).toEqual([STORE_REASONS.full, MARK, []])
    await open('/cns/ceo/company')
    await until(() => heads)
    let items = await menu()
    await until(() => (items = all('[role=menuitem]')).at(-1)!.textContent === '다시 읽기')
    expect(items.slice(-2).map((i) => [i.textContent, i.getAttribute('aria-disabled')])).toEqual([['읽지 못했다', 'true'], ['다시 읽기', null]])
  })
})

describe('모든 상황', () => {
  it('치우고 · 지우고 · 앱을 다시 켜고 · 되돌리고 · 다시 연다. 초점과 낭독이 따라간다', async () => {
    put(A)
    await open(`/cns/${A}`)
    await until(() => button('치워 두기'))
    press(button('치워 두기'))
    await until(() => where === '/cns/situations' && focused() === `「${MARK} a」 다시 열기`)
    expect([/^\d{4}-\d{2}-\d{2}$/.test(raw(A).away), heads()]).toEqual([true, ['쓰는 중', '치워 둔 것']])
    press(button(`「${MARK} a」 지우기…`))
    const ask = all('.sit-ask')[0].textContent!
    expect([focused(), ['이름', '카드', `문서(${A}.md)`, 'DB의 담긴 값', '되돌릴 수 있다', '링크 2', '레이블'].filter((w) => !ask.includes(w))]).toEqual(['그만두기', []])
    flushSync(() => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect([all('.sit-ask').length, focused(), raw(A).deleted]).toEqual([0, `「${MARK} a」 지우기…`, undefined])
    press(button(`「${MARK} a」 지우기…`))
    press(button('상황만 지우기'))
    await until(() => focused() === `「${MARK} a」 되돌리기`)
    expect([heads(), status()]).toEqual([['쓰는 중', '지운 것'], `「${MARK} a」 상황을 지웠다. "지운 것"에서 되돌릴 수 있다`])

    asked = [] // 앱을 다시 켠다: 켤 때의 답에 지운 이름이 없다
    await open('/cns/ceo/company')
    await until(() => asked.length)
    expect(asked.map((a) => [a.path, a.text.includes(MARK)])).toEqual([['/api/situations', false]])
    press((await menu()).at(-2))
    await until(() => all('dialog a').length)
    press(all('dialog a')[0]) // 지운 것만 남아도 만드는 창에서 갈 수 있다
    await until(() => button(`「${MARK} a」 되돌리기`))
    expect(all('dialog[open]').length).toBe(0)
    press(button(`「${MARK} a」 되돌리기`))
    await until(() => focused() === `「${MARK} a」 다시 열기`)
    expect([heads(), status(), all('.sit-line small')[0].textContent!.includes('링크 2 · 키워드 0')]).toEqual([['쓰는 중', '치워 둔 것'], `「${MARK} a」 상황을 되돌렸다. 치워 둔 것에 있다`, true])
    press(button(`「${MARK} a」 다시 열기`))
    await until(() => where === `/cns/${A}` && document.activeElement?.classList.contains('persona-badge'))
    expect([raw(A).away, raw(A).deleted, raw(A).note]).toEqual([undefined, undefined, '사람이 적은 글'])
  })
  it('이름과 배지를 바꾼다. 배지를 건드리지 않으면 파일의 배지는 그대로다', async () => {
    put(A, { badge: '새' })
    await open('/cns/situations')
    await until(() => button(`「${MARK} a」 이름 바꾸기`))
    const rename = async (label: string, badge?: string) => {
      press(all('[data-rename]')[0])
      const [name, mark] = all('.sit-ask input') as HTMLInputElement[]
      expect(document.activeElement).toBe(name)
      type(name, label)
      if (badge !== undefined) type(mark, badge)
      flushSync(() => (all('form.sit-ask')[0] as HTMLFormElement).requestSubmit())
      await until(() => focused() === `「${label}」 이름 바꾸기`)
      return [raw(A).label, raw(A).badge, all('.sit-line .sit-badge')[0].textContent]
    }
    expect([await rename(`${MARK} 둘`), await rename(`가 ${MARK}`, ''), await rename(`나 ${MARK}`), await rename(`나 ${MARK}`.trim() + '1', '나무')]).toEqual([[`${MARK} 둘`, '새', '새'], [`가 ${MARK}`, undefined, '가'], [`나 ${MARK}`, undefined, '나'], [`나 ${MARK}1`, '나무', '나무']])
  })
  it('그사이 바뀌었으면 하지 않고 두 목록을 다시 읽는다. 지운 것을 못 읽으면 까닭과 다시 읽기, 못 읽은 파일의 까닭도 선다', async () => {
    put(A, { away: '2026-12-01' })
    put(B, '{')
    cut = (p) => (p.endsWith('?deleted=1') ? new Response(JSON.stringify({ detail: '시험 까닭' }), { status: 500 }) : undefined)
    await open('/cns/situations')
    await until(() => button('다시 읽기') && button(`「${MARK} a」 다시 열기`))
    expect([heads(), document.body.textContent!.includes('시험 까닭'), document.body.textContent!.includes('s-bbbbbb.json: JSON이 아니다')]).toEqual([['쓰는 중', '치워 둔 것', '지운 것', '읽지 못한 파일'], true, true])
    cut = null
    put(A, { away: '2026-12-01', label: `${MARK} 바뀜` })
    asked = []
    press(button(`「${MARK} a」 다시 열기`))
    await until(() => button(`「${MARK} 바뀜」 다시 열기`) && asked.length === 3)
    expect([all('[role=alert]')[0].textContent, asked.map((a) => a.path).sort(), where, raw(A).away]).toEqual([STORE_REASONS.changed, ['/api/situations', `/api/situations/${A}/open`, '/api/situations?deleted=1'], '/cns/situations', '2026-12-01'])
  })
  it('앱 서버에 닿지 못하면 안내 하나. 다시 닿아 보기는 두 목록을 다시 읽는다 (#209)', async () => {
    put(A)
    cut = () => new Response('', { status: 500 }) // 화면 서버가 API를 못 찾을 때의 답
    await open('/cns/situations')
    await until(() => all('[data-notice="api-down"]').length)
    expect([all('[data-notice]').length, all('[role=alert]').length, heads()]).toEqual([1, 0, []])
    cut = null
    asked = []
    all('.notice__action--main')[0].click()
    await until(() => heads().length)
    expect([all('[data-notice]').length, asked.map((a) => a.path).sort()]).toEqual([0, ['/api/situations', '/api/situations?deleted=1']])
  })
  it('치워 둔 상황의 주소: "치워 둔 상황이다"와 다시 열기. 누르면 그 자리에서 열린다', async () => {
    put(A, { away: '2026-12-01' })
    await open(`/cns/${A}`)
    await until(() => button('다시 열기'))
    expect(document.body.textContent).toContain('치워 둔 상황이다')
    press(button('다시 열기'))
    await until(() => all('h2')[0]?.textContent?.includes(`${MARK} a`))
    expect([where, raw(A).away]).toEqual([`/cns/${A}`, undefined])
  })
  it('갈무리 보기: 목록 · 지운 것 · 떠 있던 알림 · 바꾸는 칸 · 만드는 창에 이름과 id가 없다 (SI9)', async () => {
    put(A)
    put(B, { away: '2026-12-01' })
    put(C, { away: '2026-12-01', deleted: '2026-12-02T00:00:00Z' })
    writeFileSync(join(dir, 's-dddddd.json'), '{')
    const box = await open('/cns/situations')
    const leak = () => ['표식', ...[A, B, C, 's-dddddd']].filter((w) => document.documentElement.outerHTML.includes(w) || document.title.includes(w))
    await until(() => button(`「${MARK} c」 되돌리기`))
    press(button(`「${MARK} b」 지우기…`))
    capture(true)
    expect([all('.sit-ask').length, leak()]).toEqual([1, []]) // 지우기 전 글의 문서 이름도
    capture(false)
    press(button('상황만 지우기'))
    await until(() => status()?.includes(MARK))
    press(button(`「${MARK} a」 이름 바꾸기`))
    press(button('새 상황…'))
    type(all('dialog input')[0] as HTMLInputElement, `${MARK} 쓰던`)
    expect(leak().length).toBeGreaterThan(2)
    capture(true)
    try {
      await until(() => !box.querySelector('input'))
      expect([leak(), status(), button('만들기')!.getAttribute('aria-disabled')]).toEqual([[], '「상황」 상황을 지웠다. "지운 것"에서 되돌릴 수 있다', 'true'])
    } finally {
      capture(false)
    }
    await until(() => all('dialog input').length)
    expect((all('dialog input')[0] as HTMLInputElement).value).toBe(`${MARK} 쓰던`) // 끄면 이어진다
  })
})
