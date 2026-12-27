// @vitest-environment jsdom
// 만든 페르소나에 이어진 자료 — 화면 쪽 (이슈 #21 걸음 3, docs/plan/plan-persona-create.md 6절, docs/security/security-persona-create.md PC10 · PC13 · PC18):
// "보이는 페르소나"의 선택지 · 상황 안의 고리 · 세션 폴더 · 없는 주소. 요청은 모두 가로챈 지어낸 답이고 이름도 지어낸 것이다. 서버 쪽은 my-persona-data.test.ts
import { createElement as h, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GOES, NAV } from '../src/app/assembly'
import { PersonaEmpty } from '../src/app/hops'
import { AllPersonas, MyPersonaGate } from '../src/app/my-persona'
import { PERSONAS } from '../src/app/personas'
import { myPersonaDef } from '../src/app/personas/mine'
import { SituationLens } from '../src/app/situation'
import { MyPersonasProvider } from '../src/entities/my-persona'
import { SituationsProvider } from '../src/entities/situation'
import { EntrancePage } from '../src/pages/entrance'
import { SchemaPage } from '../src/pages/schema-page'
import { SessionsPage } from '../src/pages/sessions'
import { usePersonaNav } from '../src/widgets/activity-bar'
import { GlobalSearch } from '../src/widgets/global-search'
import { cellsFor, type ResolvedCell } from '../src/widgets/schema-views/lib'
import { CAPTURE_KEY } from '../../../packages/foundry/src/shared/lib/capture'
import { LAST_KEY, TAB_KEY } from '../../../packages/foundry/src/shared/persona/tab'
import { MockProvider } from '@madeleine/foundry/lib'
import { PersonaPrefsProvider, useOwnTo } from '@madeleine/foundry/persona'
import { CellsProvider } from '@madeleine/foundry/ui'
import { adapterNative, LigandAdapterProvider } from '@madeleine/ligand'
import type { ShellNav } from '@madeleine/shell'
import { myPersonaHome } from '../../../schemas/my-persona-home'
import { situationHome } from '../../../schemas/situation-home'
import keywordsPage from '../../../schemas/pages/ceo/keywords.json'
import linksPage from '../../../schemas/pages/ceo/links.json'

const [A, B, GONE] = ['p-7f3k2a9c', 'p-aaaaaaaa', 'p-bbbbbbbb']
const S = 's-aaaaaa'
const MARK = '표식이름'
const LIST = [{ id: A, label: `${MARK} 하나`, badge: '하' }, { id: B, label: `${MARK} 둘`, badge: '둘' }]
const T = '2026-12-01T00:00:00.000Z'
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })

let answer: () => Promise<Response>
let prefs: { id: string; enabled: boolean; position: number; isDefault: boolean }[]
let lens: string[]
let desk: unknown
let patched: Record<string, unknown>[]
beforeEach(() => {
  answer = async () => json({ personas: LIST, problems: [] })
  prefs = []
  lens = []
  patched = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const { pathname, search } = new URL(url, 'http://x')
    if (pathname === '/api/personas') return answer()
    if (pathname === '/api/portal/personas') return json(prefs)
    if (pathname === '/api/situations') return json({ situations: [{ id: S, label: '지어낸 상황', badge: '지', seen: '0'.repeat(64), held: { links: 1, keywords: 1 } }], problems: [] })
    if (pathname === '/api/pages') return json({ pages: [linksPage, keywordsPage], homes: search.includes(A) ? [myPersonaHome(A)] : [situationHome(S)], borrowed: [], errors: [] })
    if (pathname === '/api/agents/session-desk') return json(desk)
    if (pathname === '/api/agents/sessions') return json({ roots: ['mock', 'other'].map((root) => ({ root, sessions: [{ id: `x-${root}`, root, name: `세션 ${root}`, mtime: T, first: T, last: T, size: 1 }] })) })
    if (init?.method === 'PATCH') {
      patched.push(JSON.parse(String(init.body)))
      return json({ changed: 1 })
    }
    const row = { id: 1, note: '', lens, labelIds: [], situationIds: [S], createdAt: T, updatedAt: T }
    if (pathname === '/api/data/portal.keywords') return json([{ ...row, term: '낱말', expansion: '', searchWith: '', aliases: [] }])
    if (pathname === '/api/data/portal.links') return json([{ ...row, url: 'https://mock.example/a', label: '링크', origin: 'hand' }])
    return json([])
  })
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  Object.assign(HTMLElement.prototype, { showPopover() {}, hidePopover() {}, scrollIntoView() {} })
  window.sessionStorage.clear()
  window.localStorage.clear()
})
const roots: Root[] = []
const clear = () => {
  roots.splice(0).forEach((r) => r.unmount())
  document.body.replaceChildren()
}
afterEach(() => {
  window.localStorage.removeItem(CAPTURE_KEY)
  flushSync(() => void window.dispatchEvent(new Event('focus'))) // 화면을 내리기 전에
  clear()
  vi.unstubAllGlobals()
})
const until = (ok: () => unknown) => vi.waitFor(() => expect(ok()).toBeTruthy(), { timeout: 4000, interval: 5 })
const settle = () => new Promise((r) => setTimeout(r, 60))
const hold = (id: string) => (window.sessionStorage.setItem(TAB_KEY, id), window.localStorage.setItem(LAST_KEY, id))
const held = () => [window.sessionStorage.getItem(TAB_KEY), window.localStorage.getItem(LAST_KEY)]
const never = () => (answer = () => new Promise(() => {}))
const broken = () => (answer = async () => json({ detail: '시험 까닭' }, 500))

let box: HTMLElement
let where = ''
let nav: ShellNav
let ownTo: ReturnType<typeof useOwnTo>
const Look = () => {
  const { pathname, search, hash } = useLocation()
  where = pathname + search + hash
  nav = usePersonaNav(NAV)
  ownTo = useOwnTo()
  return null
}
const Enter = () => h(EntrancePage, { goes: GOES })
function draw(at: string, screen: ReactNode) {
  clear()
  box = document.body.appendChild(document.createElement('div'))
  const root = createRoot(box)
  roots.push(root)
  const inner = (el: ReactNode) => h(SituationLens, null, h(Look), h(MyPersonaGate, null, el))
  const router = createMemoryRouter([{ path: '/', element: inner(h(Enter)) }, { path: '*', element: inner(screen) }], { initialEntries: [at] })
  const tree = h(LigandAdapterProvider, { adapter: adapterNative, children: h(CellsProvider, { value: async () => adapterNative }, h(RouterProvider, { router })) })
  flushSync(() => root.render(h(MockProvider, null, h(MyPersonasProvider, { off: false, children: h(AllPersonas, null, h(PersonaPrefsProvider, null, h(SituationsProvider, { off: false }, tree))) }))))
}
const $ = (q: string) => box.querySelector<HTMLElement>(q)
const press = (el: Element | null | undefined) => flushSync(() => void el!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
const button = (label: string) => [...box.querySelectorAll('button')].find((b) => b.textContent === label)
const schema = (name: string) => h(SchemaPage, { persona: 'ceo', route: name, fallback: null } as never)

describe('"보이는 페르소나" (PC18)', () => {
  const group = () => $('[role=group][aria-label^="보이는 페르소나"]')
  const picks = () => [...group()!.querySelectorAll('label')].map((l) => [l.textContent, l.querySelector('input')!.checked])
  async function edit(name: 'keywords' | 'links') {
    draw(`/cns/ceo/${name}`, schema(name))
    await until(() => $('.kb-rows [role=option]'))
    press($('.kb-rows [role=option] button'))
    await until(() => button('고치기'))
    await settle()
    press(button('고치기'))
    await until(group)
  }
  const save = async () => {
    press(button('저장'))
    await until(() => patched.length)
    return patched[0]
  }
  it('켠 페르소나가 모두, 정한 차례로 나온다 — Director와 만든 것까지. 꺼 둔 것은 나오지 않는다', async () => {
    const [off, ...on] = [...PERSONAS.map((p) => [p.id, p.label]), ...LIST.map((p) => [p.id, p.label])].reverse()
    prefs = [off, ...on].map(([id], position) => ({ id, enabled: id !== off[0], position, isDefault: false }))
    for (const name of ['keywords', 'links'] as const) {
      await edit(name)
      expect([name, picks()]).toEqual([name, on.map(([, label]) => [label, false])])
      if (PERSONAS.some((p) => p.id === 'director')) expect(picks().some(([l]) => l === 'Director')).toBe(true)
    }
  })
  it('모르는 값과 꺼 둔 것이 든 줄: 이름이나 고정 글로 켜진 채 서고, 다른 것을 더해 저장해도 그대로 남는다', async () => {
    prefs = [{ id: 'parent', enabled: false, position: 9, isDefault: false }]
    lens = ['ceo', GONE, 'parent']
    for (const name of ['keywords', 'links'] as const) {
      patched = []
      await edit(name)
      expect(picks().filter(([, on]) => on).map(([l]) => l)).toEqual(['CEO', '없는 페르소나', '부모'])
      expect(box.textContent).not.toContain(GONE)
      press([...group()!.querySelectorAll('label')].find((l) => l.textContent === `${MARK} 둘`)!.querySelector('input'))
      expect([name, await save()]).toEqual([name, { lens: ['ceo', GONE, 'parent', B] }])
    }
  })
  it('목록을 못 읽었으면 없다고 하지 않는다. 다른 칸만 고치면 이 칸은 보내지 않는다', async () => {
    broken()
    lens = [A]
    await edit('links')
    expect(picks().filter(([, on]) => on)).toEqual([['만든 페르소나 (읽지 못함)', true]])
    const name = $('.ligand-layout input[aria-label=이름], .ligand-layout input:not([type=checkbox])') as HTMLInputElement
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(name, '고친 글')
    flushSync(() => void name.dispatchEvent(new Event('input', { bubbles: true })))
    expect(Object.keys(await save())).not.toContain('lens')
  })
  it('갈무리 보기에서는 가린 이름이고 id도 없다', async () => {
    lens = [A, GONE]
    window.localStorage.setItem(CAPTURE_KEY, '{"v":1,"seed":7}')
    for (const name of ['keywords', 'links'] as const) {
      draw(`/cns/ceo/${name}`, schema(name))
      flushSync(() => void window.dispatchEvent(new Event('focus'))) // 켠 화면이 있을 때 저장소를 다시 읽는다
      await until(() => $('.kb-rows [role=option]'))
      press($('.kb-rows [role=option] button'))
      await until(() => $('.kb-exp'))
      await settle()
      expect([name, box.textContent!.includes('내 페르소나'), box.textContent!.includes('없는 페르소나')]).toEqual([name, true, true])
      expect([name, box.outerHTML.includes(MARK), box.outerHTML.includes(A), box.outerHTML.includes(GONE)]).toEqual([name, false, false, false])
    }
  })
  it('페르소나를 고르는 칸이 아니면 칸이 그대로다', () => {
    const cells = [{ key: 'labelIds', label: '', type: 'checkbox-group', options: [] }] as unknown as ResolvedCell[]
    expect(cellsFor(cells, { labelIds: ['9'] })[0]).toBe(cells[0])
  })
})

describe('상황 안의 고리: 만든 페르소나를 아직 모를 때 (PC10)', () => {
  const at = `/cns/${S}`
  it('읽는 중이든 못 읽었든 /?go=로 보내고 기억을 바꾸지 않는다', async () => {
    for (const state of [never, broken]) {
      hold(A)
      state()
      draw(at, null)
      await settle()
      expect([ownTo('settings', '#labels'), ownTo('keywords', '?open=3'), nav.settings!.activePaths!.every((p) => p.startsWith('/?go='))]).toEqual(['/?go=settings#labels', '/?go=keywords&open=3', true])
      flushSync(() => void nav.settings!.items.find((i) => i.key === 'settings' && i.kind === 'item' && !i.onSelect?.()))
      await until(() => where === '/?go=settings')
      await settle()
      expect([where, held()]).toEqual(['/?go=settings', [A, A]])
    }
  })
  it('키워드 · 링크 화면의 레이블 고리와 찾기의 줄도 같다. 빌린 페르소나를 "지금"이라 하지 않는다', async () => {
    hold(A)
    never()
    for (const name of ['keywords', 'links']) {
      draw(`${at}/${name}`, schema(name))
      await until(() => $('a[href*="#labels"]'))
      expect([name, new Set([...box.querySelectorAll('a[href*="#labels"]')].map((a) => a.getAttribute('href')))]).toEqual([name, new Set(['/?go=settings#labels'])])
    }
    draw(at, h(GlobalSearch, {}))
    const field = $('#global-search') as HTMLInputElement
    flushSync(() => field.focus())
    const type = (v: string) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, v)
      flushSync(() => void field.dispatchEvent(new Event('input', { bubbles: true })))
    }
    type('>')
    await until(() => box.querySelectorAll('.gs__row').length > 2)
    const rows = [...box.querySelectorAll('.gs__row')].map((r) => r.textContent!)
    expect([rows.filter((r) => r.includes('/?go=')).length, box.textContent!.includes('지금 페르소나')]).toEqual([2, false])
    type('낱말')
    await until(() => [...box.querySelectorAll('.gs__row')].some((r) => r.textContent!.includes('키워드')))
    press([...box.querySelectorAll('.gs__row')].find((r) => r.textContent!.includes('= 낱말') || r.querySelector('b')?.textContent === '낱말'))
    await until(() => where.startsWith('/?go='))
    expect([where, held()]).toEqual(['/?go=keywords&open=1', [A, A]])
  })
  it('찾기는 빌린 페르소나가 아니라 기억된 페르소나에 보이는 것을 준다', async () => {
    hold(A)
    never()
    lens = [A]
    draw(at, h(GlobalSearch, {}))
    flushSync(() => $('#global-search')!.focus())
    await until(() => [...box.querySelectorAll('.gs__row b')].some((b) => b.textContent === '낱말'))
  })
  it('목록이 오면 그 페르소나의 그 화면으로 — 줄과 절까지. 알려진 이름과 번호만 받는다', async () => {
    hold(A)
    for (const [from, to] of [['/?go=settings#labels', `/cns/${A}/settings#labels`], ['/?go=keywords&open=3', `/cns/${A}/keywords?open=3`], ['/?go=memo', `/cns/${A}/memo`], ['/?go=keywords&open=x', `/cns/${A}/keywords`], ['/?go=//evil&open=3', `/cns/${A}/home`]]) {
      draw(from, null)
      await until(() => where !== from)
      expect([from, where]).toEqual([from, to])
    }
  })
  it('다 읽었거나 앱에 든 페르소나의 기억이면 지금처럼 바로 간다', async () => {
    hold(A)
    draw(at, null)
    await until(() => ownTo('settings', '#labels') === `/cns/${A}/settings#labels`)
    hold('ceo')
    broken()
    draw(at, null)
    await settle()
    expect(ownTo('memo')).toBe('/cns/ceo/memo')
  })
})

describe('세션 폴더 (PC13)', () => {
  beforeEach(() => void (desk = { folders: [{ id: 'f1', name: '묶음 하나', persona: A }, { id: 'f2', name: '묶음 둘', persona: 'ceo' }], repos: [{ name: 'mock', folder: 'f1', listed: true }, { name: 'other', folder: 'f2', listed: true }], marks: [], gone: [] }))
  it('관리 탭: 만든 페르소나가 이름으로 서고, 고르는 칸에 모두 있다', async () => {
    draw('/cns/ceo/sessions?tab=manage', h(SessionsPage))
    await until(() => $('[data-folder] select'))
    const [first] = box.querySelectorAll<HTMLSelectElement>('[data-folder] select')
    expect([first.value, first.selectedOptions[0].textContent]).toEqual([A, `${MARK} 하나`])
    expect([...first.options].map((o) => o.value)).toEqual(['', ...PERSONAS.map((p) => p.id), A, B])
  })
  it('그 페르소나의 세션 화면에는 이은 폴더의 세션이 선다', async () => {
    draw(`/cns/${A}/sessions`, h(SessionsPage))
    await until(() => $('.sessions__row'))
    expect([box.textContent!.includes('세션 mock'), box.textContent!.includes('세션 other')]).toEqual([true, false])
  })
})

describe('없는 주소', () => {
  const specs = [...PERSONAS.filter((p) => p.pages), myPersonaDef(LIST[0], false)]
  it('깊이 2의 이름과 길이가 같거나 짧은 모르는 주소가 홈이 되지 않는다', async () => {
    expect(specs.length).toBeGreaterThan(2)
    for (const p of specs) {
      const { routeOf } = p.pages!
      const own = p.scope.items.map((s) => s.to)
      expect([p.id, [p.base, `${p.base}/`, ...own, ...own.map((o) => `${o}/`)].map(routeOf)]).toEqual([p.id, Array(2 + own.length * 2).fill('')])
      expect([p.id, [`${p.base}/keywords`, `${p.base}/links/recent`, `${own[0]}/tasks`].map(routeOf)]).toEqual([p.id, ['keywords', 'links/recent', 'tasks']])
      for (const tail of ['x', 'nope', 'nopenope', 'a-much-longer-name']) expect([p.id, tail, routeOf(`${p.base}/${tail}`)]).toEqual([p.id, tail, `/${tail}`])
    }
    for (const p of specs.filter((x) => x.app === 'cns')) {
      draw(`${p.base}/nope`, h(PersonaEmpty))
      await until(() => box.textContent!.includes('이 주소가 없습니다'))
    }
  })
})
