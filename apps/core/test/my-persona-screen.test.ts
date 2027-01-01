// @vitest-environment jsdom
// 만든 페르소나가 화면에 서는 것 (이슈 #21 걸음 2, docs/plan/plan-persona-create.md 6절, docs/security/security-persona-create.md PC8 ~ PC10 · PC13 · PC14).
// 요청은 모두 가로챈 지어낸 답이고, 이름도 지어낸 것이다. 서버 쪽은 my-persona-home.test.ts
import { createElement as h, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, createRoutesFromElements, matchRoutes, Outlet, Route, RouterProvider, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screenRoutes } from '../src/app/App'
import { ASSEMBLY, pathsOf } from '../src/app/assembly'
import { AppHop, MemoHop, UnknownPage } from '../src/app/hops'
import { AllPersonas, MyPersonaGate, myPersonaIdAt } from '../src/app/my-persona'
import { PERSONAS } from '../src/app/personas'
import { myPersonaDef } from '../src/app/personas/mine'
import { COLOR_VALUES, MyPersonasProvider, type MyPersona } from '../src/entities/my-persona'
import { listView } from '../src/entities/session'
import { EntrancePage } from '../src/pages/entrance'
import { PersonaAdminPage } from '../src/pages/personas'
import { SchemaPage } from '../src/pages/schema-page'
import { SessionsPage } from '../src/pages/sessions'
import { NewSituation } from '../src/widgets/situation-new'
import { SituationLens, situationRoutes } from '../src/app/situation'
import { SituationsProvider } from '../src/entities/situation'
import { usePersonaNav } from '../src/widgets/activity-bar'
import { screensOf } from '../src/widgets/global-search/model/screens'
import { captureAddress, captureUrl, CAPTURE_KEY } from '../../../packages/foundry/src/shared/lib/capture'
import { coverHrefs } from '@madeleine/foundry/capture-view'
import { MockProvider } from '@madeleine/foundry/lib'
import { SLOT } from '@madeleine/foundry/part'
import { FocusModeProvider, personaMark, PersonaPrefsProvider, useFocusState, useOwnPersona, usePersona, usePersonas, useRememberPersona, type PersonaDef } from '@madeleine/foundry/persona'
import { isHomePath } from '../../../packages/foundry/src/shared/persona/focus'
import { LAST_KEY, SITUATION_TAB_KEY, TAB_KEY } from '../../../packages/foundry/src/shared/persona/tab'
import { adapterNative, LigandAdapterProvider } from '@madeleine/ligand'
import { ActivityBar } from '@madeleine/shell'
import { MY_PERSONA_COLORS } from '../../../schemas/my-persona-schema'
import { situationHome } from '../../../schemas/situation-home'

const [A, B, GONE] = ['p-7f3k2a9c', 'p-aaaaaaaa', 'p-bbbbbbbb']
const S = 's-aaaaaa'
const MARK = '표식이름'
const BADGE = '뷁'
const LIST: MyPersona[] = [{ id: A, label: `${MARK} 하나`, badge: BADGE, color: 'leaf' }, { id: B, label: `${MARK} 둘`, badge: BADGE }]
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })

let asked: string[] = []
let answer: () => Promise<Response>
let prefs: unknown[] = []
let desk: unknown = { folders: [], repos: [], marks: [], gone: [] }
beforeEach(() => {
  asked = []
  prefs = []
  answer = async () => json({ personas: LIST, problems: [] })
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    asked.push(`${init?.method ?? 'GET'} ${url}`)
    if (url === '/api/personas') return Promise.race([answer(), new Promise<never>((_, no) => init?.signal?.addEventListener('abort', () => no(init.signal!.reason)))])
    if (url === '/api/situations') return init?.method === 'POST' ? new Promise(() => {}) : json({ situations: [{ id: S, label: '지어낸 상황', badge: '지', seen: '0'.repeat(64), held: { links: 0, keywords: 0 } }], problems: [] })
    if (url === `/api/pages?persona=${S}`) return json({ pages: [], homes: [situationHome(S)], borrowed: [], errors: [] })
    if (url === `/api/pages?persona=${A}`) return json({ detail: '시험' }, 500)
    if (url === '/api/portal/personas') return json(prefs)
    if (url === '/api/agents/session-desk') return json(desk)
    if (url === '/api/agents/sessions') return json({ roots: [{ root: 'mock', sessions: [{ id: 'x', root: 'mock', name: '지어낸 세션', first: '2026-12-01T00:00:00Z', last: '2026-12-01T00:00:00Z', size: 1 }] }] })
    return new Promise(() => {})
  })
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  Object.assign(HTMLElement.prototype, { showPopover() {}, hidePopover() {}, scrollIntoView() {} })
  window.sessionStorage.clear()
  window.localStorage.clear()
})
const roots: Root[] = []
const clear = () => roots.splice(0).forEach((r) => r.unmount())
afterEach(async () => {
  await capture(false) // 화면을 내리기 전에 — 내린 뒤에는 듣지 않는다
  clear()
  vi.unstubAllGlobals()
})
async function capture(on: boolean) {
  if (on) window.localStorage.setItem(CAPTURE_KEY, '{"v":1,"seed":7}')
  else window.localStorage.removeItem(CAPTURE_KEY)
  flushSync(() => void window.dispatchEvent(new Event('focus'))) // 켠 화면이 있을 때 저장소를 다시 읽는다
}

let where = ''
let all: PersonaDef[] = []
const drawn: string[] = [] // 화면이 그려질 때의 지금 페르소나
function Look() {
  const { pathname, search } = useLocation()
  where = pathname + search
  all = usePersonas()
  return null
}
const Bar = () => h(ActivityBar, usePersonaNav({ bar: [], gear: [{ path: 'settings', icon: 'map', label: '설정' }] as never, checks: [] }))
function Frame() {
  useRememberPersona()
  drawn.push(useOwnPersona().id)
  const [text, setText] = useState('')
  return h('section', { 'data-persona': usePersona().id }, h(Bar, { key: usePersona().id }), h('textarea', { value: text, onChange: (e: { target: { value: string } }) => setText(e.target.value) }), h(Outlet))
}
const settle = async (until: () => boolean = () => false) => {
  for (let n = 0; n < 60 && !until(); n++) await new Promise((r) => setTimeout(r, 2))
}
async function open(at: string, screen?: ReactNode, off = false) {
  clear()
  drawn.length = 0
  const box = document.createElement('div')
  const root = createRoot(box)
  roots.push(root)
  const routes = h(Routes, null, h(Route, { path: '/', element: h(EntrancePage, { goes: ['links'] }) }), h(Route, { path: '/cns', element: h(AppHop) }), h(Route, { path: '/cns/memo', element: h(MemoHop) }), h(Route, { element: h(Frame) }, h(Route, { path: '/cns/:lens/*', element: screen ?? '화면' })), h(Route, { path: '*', element: h(UnknownPage) }))
  const router = createMemoryRouter([{ path: '*', element: h('div', null, h(Look), h(MyPersonaGate, null, routes)) }], { initialEntries: [at] }) // 앱과 같은 데이터 라우터 (app/App.tsx)
  const tree = h(LigandAdapterProvider, { adapter: adapterNative, children: h(RouterProvider, { router }) })
  flushSync(() => root.render(h(MockProvider, null, h(MyPersonasProvider, { off, children: h(AllPersonas, null, h(PersonaPrefsProvider, null, tree)) }))))
  return box
}
const held = () => [window.sessionStorage.getItem(TAB_KEY), window.localStorage.getItem(LAST_KEY)]
const hold = (id: string) => (window.sessionStorage.setItem(TAB_KEY, id), window.localStorage.setItem(LAST_KEY, id))
const never = () => (answer = () => new Promise(() => {}))
const broken = () => (answer = async () => json({ detail: '시험 까닭' }, 500))

describe('파일이 없으면 지금과 같다', () => {
  it('페르소나의 목록이 앱에 든 배열 그대로이고, 꺼진 판은 묻지도 않는다', async () => {
    answer = async () => json({ personas: [], problems: [] })
    await open('/cns/ceo/company')
    expect(all).toBe(PERSONAS)
    await settle(() => asked.includes('GET /api/personas'))
    await settle()
    expect([all === PERSONAS, asked.filter((a) => a === 'GET /api/personas').length]).toEqual([true, 1])
    asked = []
    await open('/cns/ceo/company', undefined, true)
    await settle()
    expect([all === PERSONAS, asked]).toEqual([true, ['GET /api/portal/personas']])
  })
})

describe('파일로 만든 페르소나 (#269)', () => {
  const badge = (box: HTMLElement) => box.querySelector<HTMLElement>('.nav__persona button')!
  const names = (box: HTMLElement) => [...box.querySelectorAll('[role=menuitem]')].map((x) => x.textContent!).filter((t) => t.includes(MARK))
  it('배지 메뉴를 펼 때 다시 읽어 새로 고치지 않아도 메뉴에 선다. 못 읽으면 보던 것이 그대로다', async () => {
    answer = async () => json({ personas: [LIST[0]], problems: [] })
    const box = await open('/cns/ceo/company')
    await settle(() => all.some((p) => p.id === A))
    answer = async () => json({ personas: LIST, problems: [] })
    flushSync(() => badge(box).click())
    await settle(() => names(box).length === 2)
    expect([names(box).length, asked.filter((x) => x === 'GET /api/personas').length]).toEqual([2, 2])
    broken()
    flushSync(() => badge(box).click())
    await settle()
    expect([names(box).length, asked.filter((x) => x === 'GET /api/personas').length]).toEqual([2, 3])
  })
})

describe('라우트', () => {
  const [a] = LIST.map((p) => myPersonaDef(p, false))
  const [before, after] = [screenRoutes(), screenRoutes(a)].map((r) => createRoutesFromElements(r))
  const paths = (rs: typeof before): string[] => rs.flatMap((r) => [...(r.path ? [r.path] : []), ...paths(r.children ?? [])])
  it('있던 것은 차례까지 그대로이고, 더해진 것은 모두 그 앞머리 아래다', () => {
    const [was, now] = [paths(before), paths(after)]
    const added = now.filter((p) => p === a.base || p.startsWith(`${a.base}/`))
    expect(now.filter((p) => !added.includes(p))).toEqual(was)
    expect(added.length).toBeGreaterThan(5)
  })
  it('모든 페르소나에 서는 화면이 만든 페르소나에서도 열린다. 부모와 같은 수다', () => {
    const tails = ASSEMBLY.screens.filter((s) => !s.only).flatMap(pathsOf).filter((p) => p.startsWith(SLOT)).map((p) => p.slice(SLOT.length))
    const at = (base: string) => paths(after).filter((p) => p.startsWith(base)).map((p) => p.slice(base.length)).sort()
    expect(tails.length).toBeGreaterThan(5)
    expect(tails.filter((t) => !at(a.base).includes(t))).toEqual([])
    expect(at(a.base)).toEqual(at('/cns/parent').filter((t) => at('/cns/ceo').includes(t)))
    expect(matchRoutes(after, `${a.base}/links`)?.at(-1)?.route.path).toBe(`${a.base}/links`)
  })
  it('주소의 꼴: 여덟 자만, cns에서만', () => {
    expect([`/cns/${A}`, `/cns/${A}/links`, `/gliam/${A}`, '/cns/p-7f3k2a', '/cns/P-7F3K2A9C', '/cns/ceo'].map(myPersonaIdAt)).toEqual([A, A, null, null, null, null])
  })
})

describe('읽는 중 · 못 읽음 · 없음 (PC10)', () => {
  it('읽는 중: 화면을 그리지 않는다 — 다른 페르소나를 빌리지 않고 기억도 그대로. 읽고 나면 그 자리', async () => {
    let done = (_: Response) => {}
    answer = () => new Promise((r) => (done = r))
    hold('ceo')
    const box = await open(`/cns/${A}/links`)
    await settle()
    expect([box.textContent, box.querySelector('textarea'), drawn, held(), where]).toEqual(['읽는 중…', null, [], ['ceo', 'ceo'], `/cns/${A}/links`])
    done(json({ personas: LIST, problems: [] }))
    await settle(() => box.querySelector('section') !== null)
    expect([box.querySelector('section')!.dataset.persona, new Set(drawn), where]).toEqual([A, new Set([A]), `/cns/${A}/links`])
    await settle()
    expect([held(), asked.filter((x) => /memos|^(PUT|POST|PATCH|DELETE)/.test(x))]).toEqual([[A, A], []])
  })
  it('기억이 만든 페르소나인 채 Lens 없는 주소를 열어도 기다린다. `/` · 앱만 · 메모 주소는 그 페르소나로', async () => {
    hold(A)
    never()
    for (const at of ['/', '/cns', '/cns/memo', '/cns/situations']) {
      const box = await open(at)
      await settle()
      expect([at, box.textContent, drawn, where, held()]).toEqual([at, '읽는 중…', [], at, [A, A]])
    }
    answer = async () => json({ personas: LIST, problems: [] })
    for (const [at, to] of [['/', `/cns/${A}/home`], ['/?go=links', `/cns/${A}/links`], ['/cns', `/cns/${A}/home`], ['/cns/memo', `/cns/${A}/memo?only=memo`]]) {
      await open(at)
      await settle(() => where === to)
      expect([at, where]).toEqual([at, to])
    }
  })
  it('고른 적이 없고 기본이 만든 페르소나면 `/`가 목록을 기다린다', async () => {
    prefs = [{ id: B, enabled: true, position: 0, isDefault: true }]
    let done = (_: Response) => {}
    answer = () => new Promise((r) => (done = r))
    await open('/')
    await settle()
    expect(where).toBe('/')
    done(json({ personas: LIST, problems: [] }))
    await settle(() => where !== '/')
    expect(where).toBe(`/cns/${B}/home`)
  })
  it('못 읽음: 앱에 든 페르소나는 모두 열리고, 만든 것의 자리는 까닭과 다시 읽기다', async () => {
    broken()
    for (const p of PERSONAS.filter((x) => x.app === 'cns')) {
      const box = await open(p.home)
      await settle()
      expect([p.id, box.querySelector('section')?.dataset.persona]).toEqual([p.id, p.id])
    }
    hold(A)
    const box = await open(`/cns/${A}/links`)
    await settle(() => box.textContent!.includes('시험 까닭'))
    expect([box.textContent!.includes('없는'), drawn, held()]).toEqual([false, [], [A, A]])
    answer = async () => json({ personas: LIST, problems: [] })
    flushSync(() => [...box.querySelectorAll('button')].find((b) => b.textContent === '다시 읽기')!.click())
    await settle(() => box.querySelector('section') !== null)
    expect(box.querySelector('section')!.dataset.persona).toBe(A)
  })
  it('꼴이 틀린 답: 전체가 틀리면 못 읽은 것이고, 줄이 틀리면 그 줄만 빠진다', async () => {
    for (const wrong of [{}, null, [], { personas: null }, { personas: { 0: LIST[0] } }]) {
      answer = async () => json(wrong)
      const box = await open(`/cns/${A}/links`)
      await settle(() => box.textContent!.includes('읽지 못했다'))
      expect([wrong, box.textContent!.includes('다시 읽기'), drawn]).toEqual([wrong, true, []])
      const other = await open('/cns/ceo/company')
      await settle()
      expect([wrong, other.querySelector('section')?.dataset.persona]).toEqual([wrong, 'ceo'])
    }
    const [a, b] = LIST
    const id = (n: number) => `p-0000000${n}`
    const bad = [null, 'x', 3, [], { id: id(1) }, { id: id(2), label: '가' }, { id: id(3), badge: '가' }, { id: id(4), label: 7, badge: '가' }, { id: id(5), label: '가', badge: '' }, { ...a, id: id(6), color: 'red' }, { ...a, id: 'P-1' }, { ...a, id: 'ceo' }, { ...a, id: S }]
    answer = async () => json({ personas: [...bad, a, { ...a, label: '겹친 것' }, b], problems: [] })
    await open('/cns/ceo/company')
    await settle(() => all.length > PERSONAS.length)
    expect(all.slice(PERSONAS.length).map((p) => [p.id, p.label])).toEqual([[A, a.label], [B, b.label]])
  })
  it('답이 오지 않으면 시간 한도 뒤에 못 읽은 것이 된다', async () => {
    never()
    const limits: { ms: number; end: AbortController }[] = []
    const spy = vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      const end = new AbortController()
      limits.push({ ms, end })
      return end.signal
    })
    const box = await open(`/cns/${A}/links`)
    await settle()
    expect([box.textContent, limits.map((l) => l.ms)]).toEqual(['읽는 중…', [10_000]])
    limits[0].end.abort(new DOMException('timed out', 'TimeoutError'))
    await settle(() => box.textContent!.includes('다시 읽기'))
    expect([box.textContent!.includes('다시 읽기'), box.textContent!.includes('10초')]).toEqual([true, true])
    spy.mockRestore()
  })
  it('없음(지웠거나 틀린 파일): 말만 하고 기억을 바꾸지 않는다. 기억만 가리키면 기본 페르소나로', async () => {
    hold('ceo')
    const box = await open(`/cns/${GONE}/links`)
    await settle(() => box.textContent!.includes('없는 페르소나다'))
    expect([drawn, held()]).toEqual([[], ['ceo', 'ceo']])
    // 지운 것이면 되돌릴 자리로 — 이 안내로 돌아오지 않게 있는 페르소나의 앞머리로 간다 (#248)
    expect([...box.querySelectorAll('.notice__actions a')].map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['페르소나 관리', `${PERSONAS[0].base}/personas`], ['홈으로', '/']])
    expect([box.querySelector('.notice__why')!.textContent!.includes('되돌릴 수 있다'), box.textContent!.includes(GONE)]).toEqual([true, false])
    hold(GONE) // 이 탭의 지금 페르소나가 바로 그 지운 것일 때
    const again = await open(`/cns/${GONE}`)
    await settle(() => again.querySelector('.notice__actions a') !== null)
    flushSync(() => again.querySelector<HTMLElement>('.notice__actions a')!.click())
    await settle(() => where === `${PERSONAS[0].base}/personas` && !again.querySelector('[data-notice=my-persona-missing]')) // 주소가 먼저 바뀌고 화면이 뒤따른다
    expect([where, again.querySelector('[data-notice=my-persona-missing]')]).toEqual([`${PERSONAS[0].base}/personas`, null])
    hold(GONE)
    await open('/')
    await settle(() => where !== '/')
    expect(where).toBe(PERSONAS[0].home)
  })
})

// 앱의 틀처럼 (app/App.tsx PersonaFrame): 홈인지는 주소와 정의가 정한다
function Home() {
  const persona = usePersona()
  return h(FocusModeProvider, { value: useFocusState(persona).mode }, h(SchemaPage, { persona: persona.id, route: '', fallback: '없음' }))
}
describe('홈 (앱에 든 것과 같게)', () => {
  it('홈 주소가 홈으로 읽혀 집중 모드가 듣고, 선언을 못 읽어도 메모 칸이 있다', async () => {
    const mine = myPersonaDef(LIST[0], false)
    const parent = PERSONAS.find((p) => p.id === 'parent')!
    for (const p of [parent, mine]) expect([p.id, isHomePath(p, p.home), isHomePath(p, p.base), isHomePath(p, `${p.base}/links`)]).toEqual([p.id, true, true, false])
    const box = await open(mine.home, h(Home))
    await settle(() => box.querySelector('[data-memo]') !== null && asked.includes(`GET /api/pages?persona=${A}`))
    await settle()
    expect([box.querySelectorAll('[data-memo] textarea').length, box.querySelectorAll('[data-focus-toggle]').length]).toEqual([1, 1])
    expect([...box.querySelectorAll('[title]')].some((e) => e.getAttribute('title')!.includes(A))).toBe(true)
    await capture(true)
    await settle(() => box.querySelector('[data-memo] textarea') === null)
    expect([box.querySelector('[data-memo]') !== null, [...box.querySelectorAll('[title]')].filter((e) => e.getAttribute('title')!.includes(A)).length]).toEqual([true, 0])
  })
})

describe('상황 안에서 만든 페르소나를 아직 모를 때', () => {
  const tools = { Frame: () => h('section', null, h(Bar), h(Outlet), h(NewSituation)), SchemaPage, EmptyPage: () => null, pieces: ASSEMBLY.pieces, goes: [] } as never
  async function enter() {
    clear()
    const box = document.createElement('div')
    const root = createRoot(box)
    roots.push(root)
    const routes = h(Routes, null, h(Route, { path: '/', element: h(EntrancePage, { goes: [] }) }), h(Route, { path: `/cns/${A}/*`, element: '만든 것의 홈' }), situationRoutes(tools))
    const router = createMemoryRouter([{ path: '*', element: h(SituationLens, null, h(Look), h(MyPersonaGate, null, routes)) }], { initialEntries: [`/cns/${S}`] })
    const tree = h(LigandAdapterProvider, { adapter: adapterNative, children: h(RouterProvider, { router }) })
    flushSync(() => root.render(h(MockProvider, null, h(MyPersonasProvider, { off: false, children: h(AllPersonas, null, h(PersonaPrefsProvider, null, h(SituationsProvider, { off: false }, tree))) }))))
    await settle(() => box.querySelector('[data-leave-situation]') !== null)
    return box
  }
  const press = (el: Element | null | undefined) => flushSync(() => (el as HTMLElement).click())
  const fresh = (box: HTMLElement) => {
    press(box.querySelector('.nav__persona button'))
    return [...box.querySelectorAll('[role=menuitem]')].find((i) => i.textContent === '새 상황…') as HTMLButtonElement
  }
  const shut = (b: HTMLButtonElement) => b.disabled || b.getAttribute('aria-disabled') === 'true'
  it('읽는 중이든 못 읽었든 상황은 열리고, 새 상황은 잠기고, 나가면 기억을 덮지 않고 /로 간다', async () => {
    for (const state of [never, broken]) {
      window.sessionStorage.clear()
      hold(A)
      state()
      const box = await enter()
      await settle()
      expect([box.textContent!.includes('지어낸 상황'), shut(fresh(box))]).toEqual([true, true])
      expect([held(), window.sessionStorage.getItem(SITUATION_TAB_KEY)]).toEqual([[A, A], S])
      const out = box.querySelector('[data-leave-situation]')!
      expect(out.textContent).toBe('나가기')
      press(out)
      await settle(() => where === '/')
      await settle()
      expect([where, held(), window.sessionStorage.getItem(SITUATION_TAB_KEY) || null]).toEqual(['/', [A, A], null])
    }
  })
  it('다 읽었으면 그 페르소나로 나가고, 새 상황이 열린다. 앱에 든 페르소나의 기억이면 못 읽어도 잠그지 않는다', async () => {
    hold(A)
    const box = await enter()
    await settle(() => all.length > PERSONAS.length)
    expect([box.querySelector('[data-leave-situation]')!.textContent, shut(fresh(box))]).toEqual([`${MARK} 하나로 나가기`, false])
    hold('ceo')
    broken()
    const other = await enter()
    await settle()
    expect([other.querySelector('[data-leave-situation]')!.textContent, shut(fresh(other))]).toEqual(['CEO로 나가기', false])
  })
})

describe('갈무리 보기 (PC8 · PC9)', () => {
  it('이미 열린 화면에서 켜면 메뉴 · 찾기 · 상태바에서 이름과 배지가 사라지고, 끄면 돌아온다', async () => {
    const box = await open(`/cns/${A}/home`)
    await settle(() => box.querySelector('section') !== null)
    flushSync(() => (box.querySelector('.nav__persona button') as HTMLElement).click())
    const texts = () => box.outerHTML + JSON.stringify(screensOf(all, all.find((p) => p.id === A)!, where)) + JSON.stringify(all)
    expect([texts().includes(MARK), texts().includes(BADGE), box.outerHTML.split(MARK).length > 2]).toEqual([true, true, true])
    await capture(true)
    await settle(() => !box.outerHTML.includes(MARK))
    expect([texts().includes(MARK), texts().includes(BADGE), box.outerHTML.includes('내 페르소나')]).toEqual([false, false, true])
    await capture(false)
    expect(texts().includes(MARK)).toBe(true)
  })
  it('못 읽은 까닭도 켠 동안 보이지 않는다', async () => {
    broken()
    window.localStorage.setItem(CAPTURE_KEY, '{"v":1,"seed":7}')
    const box = await open(`/cns/${A}`)
    await capture(true)
    await settle(() => box.textContent!.includes('읽지 못했다'))
    expect([box.textContent!.includes('읽지 못했다'), box.textContent!.includes('시험 까닭')]).toEqual([true, false])
  })
  it('주소와 고리는 /cns, 문서에 남기는 표지는 고정 낱말', async () => {
    for (const tail of ['', '/home', '/links', `/document/${A}`, '/sessions/mock/x']) expect([tail, captureAddress(`/cns/${A}${tail}`)]).toEqual([tail, '/cns'])
    expect([captureAddress('/CNS/P-7F3K2A9C/links'), captureUrl({ pathname: `/cns/${A}/links`, search: `?q=${MARK}`, hash: '#x' }), captureAddress('/cns/ceo/links')]).toEqual(['/cns', '/cns', null])
    expect([personaMark(A, true), personaMark(A, false), personaMark('ceo', true)]).toEqual(['mine', A, 'ceo'])
    const router = { createHref: (to: { pathname: string }) => to.pathname }
    coverHrefs(router as never)
    await open('/cns/ceo/company')
    await capture(true)
    expect([router.createHref({ pathname: `/cns/${A}/links` }), router.createHref({ pathname: '/cns/ceo/links' })]).toEqual(['/cns', '/cns/ceo/links'])
  })
})

describe('색', () => {
  const light = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((n, c, i) => n + c * [0.2126, 0.7152, 0.0722][i], 0)
  it('아홉 이름에 값이 있고, 배지의 흰 글자 · 상태바의 글자와 4.5:1을 넘는다', () => {
    expect(Object.keys(COLOR_VALUES).sort()).toEqual([...MY_PERSONA_COLORS].sort())
    expect(new Set(Object.values(COLOR_VALUES)).size).toBe(9)
    expect(Object.entries(COLOR_VALUES).filter(([, v]) => !/^#[0-9a-f]{6}$/.test(v) || [1, light('#e6e6e6')].some((text) => (text + 0.05) / (light(v) + 0.05) < 4.5))).toEqual([])
  })
  it('안 적은 색은 id로 정해져 늘 같다', () => {
    const accent = () => myPersonaDef(LIST[1], false).accent
    expect([accent(), Object.values(COLOR_VALUES).includes(accent()!), myPersonaDef(LIST[0], false).accent]).toEqual([accent(), true, COLOR_VALUES.leaf])
  })
})

describe('세션 (PC13)', () => {
  const roots = [{ root: 'mock', sessions: [{ id: 'x', root: 'mock', name: null, mtime: '2026-12-01T00:00:00Z', size: 1 }] }] as never
  const view = (folders: unknown[]) => listView(roots, { folders, repos: [{ name: 'mock', folder: 'f1' }], marks: [], gone: [] } as never, { persona: A, folder: null, known: new Set([A]), linkedOnly: true })
  it('이은 폴더의 세션만 본다. 이은 것이 없으면 안내뿐이다', () => {
    expect([view([]).shut, view([]).live]).toEqual(['unlinked', []])
    const linked = view([{ id: 'f1', name: '묶음', persona: A }, { id: 'f2', name: '다른 묶음', persona: 'ceo' }])
    expect([linked.shut, linked.live.map((g) => g.key)]).toEqual([null, ['f1']])
  })
  it('목록 탭은 만든 페르소나의 목록을 기다리지 않는다', async () => {
    desk = { folders: [{ id: 'f1', name: '묶음', persona: 'ceo' }, { id: 'f2', name: '다른 묶음', persona: A }], repos: [{ name: 'mock', folder: 'f1', listed: true }], marks: [], gone: [] }
    never()
    const box = await open('/cns/ceo/sessions', h(SessionsPage))
    await settle(() => box.querySelector('.sessions__row') !== null)
    expect([box.querySelectorAll('.sessions__row').length, box.textContent!.includes('읽는 중')]).toEqual([1, false])
    const folder = await open('/cns/ceo/sessions/f2', h(SessionsPage))
    await settle(() => folder.textContent!.includes('폴더 하나만'))
    expect(folder.textContent!.includes('페르소나 없음')).toBe(false)
  })
  it('관리 탭: 목록을 다 읽기 전에는 고르는 칸이 없고, 못 읽었으면 이어진 것을 "페르소나 없음"으로 보이지 않는다', async () => {
    desk = { folders: [{ id: 'f1', name: '묶음', persona: A }], repos: [], marks: [], gone: [] }
    never()
    const waiting = await open('/cns/ceo/sessions?tab=manage', h(SessionsPage))
    await settle(() => asked.includes('GET /api/agents/session-desk'))
    await settle()
    expect([waiting.querySelectorAll('select').length, waiting.textContent!.includes('페르소나 없음'), waiting.textContent!.includes('읽는 중')]).toEqual([0, false, true])
    broken()
    const failed = await open('/cns/ceo/sessions?tab=manage', h(SessionsPage))
    await settle(() => failed.querySelector('[data-folder] select') !== null)
    const pick = failed.querySelector<HTMLSelectElement>('[data-folder] select')!
    expect([pick.value, pick.selectedOptions[0].textContent]).toEqual([A, '만든 페르소나 (읽지 못함)'])
  })
})

describe('페르소나 관리 (PC14)', () => {
  it('만든 페르소나를 못 읽었으면 저장 단추가 잠긴다. 읽었으면 만든 것까지 한 번에 저장한다', async () => {
    const run = async () => {
      const box = await open('/cns/ceo/personas', h(PersonaAdminPage))
      await settle()
      flushSync(() => (box.querySelectorAll<HTMLInputElement>('.persona-admin input[type=checkbox]')[1]).click())
      const save = [...box.querySelectorAll('button')].find((b) => b.textContent === '저장')! // 바꾼 것이 있어야 뜬다
      return { box, save }
    }
    broken()
    const failed = await run()
    expect([failed.save.getAttribute('aria-disabled'), failed.box.textContent!.includes('지금은 저장할 수 없다')]).toEqual(['true', true])
    answer = async () => json({ personas: LIST, problems: [] })
    const ok = await run()
    expect([ok.save.getAttribute('aria-disabled'), ok.box.querySelectorAll('.persona-admin__row').length]).toEqual(['false', PERSONAS.length + 2])
  })
})
