// @vitest-environment jsdom
// 상황의 메뉴와 홈 (이슈 #196 걸음 2-2, docs/spec/spec-situations.md 5-2 · 5-3 · 5-5절, docs/security/security-situations.md SI5 · SI9 · SI11).
// 요청은 모두 가로챈 지어낸 답이고, 상황의 이름도 지어낸 것이다
import { createElement as h, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, Outlet, Route, RouterProvider, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ASSEMBLY } from '../src/app/assembly'
import { isCaptureReady } from '../src/app/capture-ready'
import { PERSONAS } from '../src/app/personas'
import { SITUATION_SCREENS, SituationLens, situationRoutes } from '../src/app/situation'
import { openSituations, SituationsProvider, type Situation } from '../src/entities/situation'
import { SchemaPage } from '../src/pages/schema-page'
import { usePersonaNav } from '../src/widgets/activity-bar'
import { arrange, rowsOf, without } from '../src/widgets/persona-home/model/grid'
import { CAPTURE_KEY } from '../../../packages/foundry/src/shared/lib/capture'
import { coverHrefs } from '@madeleine/foundry/capture-view'
import { MockProvider } from '@madeleine/foundry/lib'
import { PersonaListProvider, PersonaPrefsProvider, usePersona, useRememberPersona } from '@madeleine/foundry/persona'
import { adapterNative, LigandAdapterProvider } from '@madeleine/ligand'
import { ActivityBar } from '@madeleine/shell'
import { MEMO_ID, minOf, shapeOf } from '../../../schemas/home-cards'
import { borrowedPages, SITUATION_GOES } from '../../../schemas/home-reads'
import keywordsPage from '../../../schemas/pages/ceo/keywords.json'
import linksPage from '../../../schemas/pages/ceo/links.json'
import { checkPageSchema, type PageSchema } from '../../../schemas/page-schema'
import { situationHome } from '../../../schemas/situation-home'

const [OPEN, NEXT, AWAY] = ['s-aaaaaa', 's-bbbbbb', 's-cccccc']
const MARK = '표식이름'
const situation = (id: string, label: string, over: Partial<Situation> = {}): Situation => ({ id, label, badge: '표식', seen: '0'.repeat(64), held: { links: 0, keywords: 0 }, ...over })
const LIST = [situation(OPEN, `${MARK} 나`), situation(NEXT, `${MARK} 가`), situation(AWAY, `${MARK} 다`, { away: '2026-12-01' })]

// 길 자체의 시험은 situation-api.test.ts (여기는 jsdom이라 서버 코드를 부르지 않는다)
const PAGES = [linksPage, keywordsPage] as unknown as PageSchema[]
const pagesOf = (id: string) => ({ pages: [], homes: [situationHome(id)], borrowed: borrowedPages(id, PAGES), errors: [] })
const ceo = { pages: PAGES, homes: [], errors: [] }

const LINKS = [1, 2, 3].map((id) => ({ id, url: `https://site${id}.example/`, label: `링크 ${id}`, note: '', lens: [], labelIds: [], situationIds: id === 2 ? [OPEN] : [NEXT], createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' }))
const WORDS = [1, 2].map((id) => ({ id, term: `낱말 ${id}`, lens: [], labelIds: [], aliases: [], situationIds: id === 1 ? [OPEN] : [], createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' }))

let asked: string[] = []
let list = LIST
let fail = false
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })
beforeEach(() => {
  asked = []
  list = LIST
  fail = false
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(decodeURIComponent(url))
    const { pathname, searchParams } = new URL(url, 'http://x')
    if (pathname === '/api/situations') return fail ? json({ detail: '시험' }, 500) : json({ situations: list, problems: [] })
    if (pathname === '/api/pages') return json(searchParams.get('persona') === 'ceo' ? ceo : pagesOf(searchParams.get('persona')!))
    if (pathname === '/api/data/portal.links') return json(searchParams.has('filter') ? LINKS.filter((l) => l.situationIds.includes(OPEN)) : LINKS)
    if (pathname === '/api/data/portal.keywords') return json(searchParams.has('filter') ? WORDS.filter((l) => l.situationIds.includes(OPEN)) : WORDS)
    return json([])
  })
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  Object.assign(HTMLElement.prototype, { showPopover() {}, hidePopover() {}, scrollIntoView() {} })
  window.sessionStorage.clear()
  window.localStorage.clear()
})
const roots: Root[] = []
const clear = () => roots.splice(0).forEach((r) => r.unmount())
afterEach(() => {
  clear()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

let where = ''
const Look = () => ((where = useLocation().pathname), null)
const Bar = () => h(ActivityBar, usePersonaNav({ bar: [], gear: [], checks: [] }))
function Frame({ children }: { children?: ReactNode }) {
  useRememberPersona()
  return h('section', null, h(Bar, { key: usePersona().id }), h('main', null, children ?? h(Outlet)))
}
const tools = { Frame, SchemaPage, EmptyPage: () => null, pieces: ASSEMBLY.pieces, goes: [] } as never
const tick = () => new Promise((r) => setTimeout(r, 3))
async function open(at: string, until: (box: HTMLElement) => boolean) {
  clear()
  const box = document.createElement('div')
  const root = createRoot(box)
  roots.push(root)
  const screens = h(SituationLens, null, h(Look), h(Routes, null, h(Route, { path: '/cns/ceo/*', element: h(Frame) }), situationRoutes(tools)))
  const router = createMemoryRouter([{ path: '*', element: screens }], { initialEntries: [at] }) // 앱과 같은 데이터 라우터 (app/App.tsx)
  coverHrefs(router)
  const tree = h(LigandAdapterProvider, { adapter: adapterNative, children: h(RouterProvider, { router }) })
  flushSync(() => root.render(h(MockProvider, null, h(PersonaListProvider, { value: PERSONAS }, h(PersonaPrefsProvider, null, h(SituationsProvider, { off: false }, tree))))))
  for (let n = 0; n < 200 && !until(box); n++) await tick()
  return box
}
const press = (el: Element | null | undefined) => flushSync(() => (el as HTMLElement).click())
const badge = (box: HTMLElement) => box.querySelector('.nav__persona button')!
const groups = (box: HTMLElement) => [...box.querySelectorAll('[role=menu] [role=group]')].map((g) => [document.contains(g) ? '' : g.querySelector('.shell-menu__head')!.textContent, ...[...g.querySelectorAll('[role=menuitem]')].map((i) => i.textContent)])

describe('기본 홈 (5-3절)', () => {
  it('선언은 페이지 스키마의 검사를 지나고, 카드 셋과 자리가 명세와 같다', () => {
    const home = situationHome(OPEN)
    expect(checkPageSchema(home)).toEqual([])
    expect(home.layout).toEqual({ document: [0, 0, 6, 6], links: [6, 0, 6, 4], keywords: [6, 4, 6, 2] })
    expect(home.sections.map((s) => [s.source.kind, s.source.doc ?? s.source.filter])).toEqual([['document', OPEN], ['table', [{ field: 'situationIds', is: 'situation' }]], ['table', [{ field: 'situationIds', is: 'situation' }]]])
    expect(JSON.stringify(home.sections.map((s) => [s.title, s.source.ref, s.empty])).includes(OPEN)).toBe(false) // 화면에 뜨는 글에 id가 없다
  })
  it('카드에서 갈 수 있는 화면은 라우트가 여는 화면과 같다 (SI10 · SI16)', () => {
    expect(SITUATION_GOES).toEqual(SITUATION_SCREENS.filter((s) => s !== 'document').map((s) => `/${s}`))
  })
  it('메모가 없는 판: 자리를 잡지 않고, 하나를 빼도 메모가 생기지 않는다', () => {
    const home = situationHome(OPEN)
    const g = arrange(home.sections, home.layout, undefined, 12, false)
    expect(g).toEqual(home.layout)
    const less = without(g, 'document', (id) => minOf(shapeOf(home.sections.find((s) => s.id === id)!)))
    expect([Object.keys(less).sort(), rowsOf(less)]).toEqual([['keywords', 'links'], 6])
    expect(Object.hasOwn(arrange(home.sections, home.layout), MEMO_ID)).toBe(true) // 페르소나의 홈
  })
  it('화면: 이름 · 카드 셋, 담긴 것만. 메모가 없고 마지막 페르소나로 나간다', async () => {
    const box = await open(`/cns/${OPEN}`, (b) => b.textContent!.includes('낱말 1') && b.textContent!.includes('링크 2'))
    expect([box.querySelector('h2')!.textContent, [...box.querySelectorAll('[data-card]')].map((c) => (c as HTMLElement).dataset.card)]).toEqual([`${MARK} 나상황`, ['document', 'links', 'keywords']])
    expect([box.textContent!.includes('링크 1'), box.textContent!.includes('낱말 2'), box.querySelector('[data-memo]'), box.querySelectorAll('[data-begin]').length]).toEqual([false, false, null, 1])
    expect(asked.filter((u) => u.includes('filter=')).map((u) => /filter=([^&]+)/.exec(u)![1])).toEqual([`situationIds:situation:${OPEN}`, `situationIds:situation:${OPEN}`])
    expect(asked.filter((u) => /memos|started|\/home\//.test(u))).toEqual([])
    const out = box.querySelector('[data-leave-situation]')!
    expect(out.textContent).toMatch(/로 나가기$/)
    press(out)
    for (let n = 0; n < 200 && where.startsWith(`/cns/${OPEN}`); n++) await tick()
    expect(where.startsWith(`/cns/${OPEN}`)).toBe(false)
  })
})

describe('키워드 카드의 줄 (#248)', () => {
  const row = (box: HTMLElement) => box.querySelector<HTMLAnchorElement>('[data-card=keywords] .home-card__rows a')
  it('누르면 그 상황의 키워드 화면에서 그 키워드가 펼쳐진다', async () => {
    const box = await open(`/cns/${OPEN}`, (b) => row(b) !== null)
    expect([row(box)!.getAttribute('href'), row(box)!.getAttribute('aria-label')!.startsWith('낱말 1, '), box.querySelectorAll('[data-card=keywords] .home-card__rows a').length]).toEqual([`/cns/${OPEN}/keywords?open=1`, true, 1])
    press(row(box))
    const unfolded = () => box.querySelector('.kb-row__head[aria-expanded=true] .kb-row__term')?.textContent
    for (let n = 0; n < 300 && !unfolded(); n++) await tick()
    expect([where, unfolded()]).toEqual([`/cns/${OPEN}/keywords`, '낱말 1'])
  })
})

describe('배지 메뉴 (5-2절)', () => {
  it('쓰는 중인 상황이 이름 차례로 제 묶음에 서고, 고르면 들어간다. 펼 때 다시 읽는다', async () => {
    const box = await open('/cns/ceo/company', () => asked.includes('/api/situations'))
    await tick()
    press(badge(box))
    const [people, held] = groups(box)
    expect([people[0], held]).toEqual(['페르소나', ['상황', `표식${MARK} 가`, `표식${MARK} 나`, '새 상황…', '모든 상황…']])
    expect(box.querySelectorAll('.side-title__badge--outline').length).toBe(2)
    expect(asked.filter((u) => u === '/api/situations').length).toBe(2)
    press([...box.querySelectorAll('[role=menuitem]')].at(-3))
    for (let n = 0; n < 200 && !badge(box).getAttribute('aria-label')!.startsWith('상황'); n++) await tick()
    expect([where, badge(box).getAttribute('aria-label')]).toEqual([`/cns/${OPEN}`, `상황: ${MARK} 나 (바꾸기)`])
  })
  it('상황이 하나도 없으면 묶음도 제목도 전과 같고 `새 상황…`과 `모든 상황…`만 는다 — 하나뿐이던 것을 지운 뒤에도 되돌리러 갈 수 있다 (#248)', async () => {
    list = []
    const box = await open('/cns/ceo/company', () => asked.includes('/api/situations'))
    await tick()
    press(badge(box))
    expect([groups(box), [...box.querySelectorAll('.shell-menu__head')].map((x) => x.textContent), box.querySelector('[role=menu]')!.getAttribute('aria-label')]).toEqual([[], ['페르소나'], '페르소나'])
    expect([...box.querySelectorAll('[role=menuitem]')].map((x) => x.textContent).filter((t) => t!.includes('상황'))).toEqual(['새 상황…', '모든 상황…'])
    expect(openSituations(LIST).map((s) => s.id)).toEqual([NEXT, OPEN])
  })
  it('메뉴를 펴다 다시 읽지 못해도 보던 상황은 그대로다', async () => {
    const box = await open(`/cns/${OPEN}`, (b) => b.textContent!.includes('링크 2'))
    fail = true
    press(badge(box))
    for (let n = 0; n < 5; n++) await tick()
    expect([box.querySelector('h2')!.textContent!.includes(MARK), groups(box).length]).toEqual([true, 2])
  })
})

describe('링크 · 키워드 화면의 머리 (5-5절)', () => {
  const scope = (box: HTMLElement) => [...box.querySelectorAll('[data-scope]')].map((b) => [b.textContent, b.getAttribute('aria-pressed')])
  const rows = (box: HTMLElement) => [...box.querySelectorAll('[role=option] .kb-row__term')].map((r) => r.textContent)
  it.each([['links', ['링크 2'], ['링크 1', '링크 2', '링크 3'], 3], ['keywords', ['낱말 1'], ['낱말 1', '낱말 2'], 2]] as const)('%s: 담긴 것 · 전부', async (name, held, all, total) => {
    const box = await open(`/cns/${OPEN}/${name}`, (b) => rows(b).length > 0)
    expect([scope(box), rows(box)]).toEqual([[['이 상황에 담긴 것 1', 'true'], [`전부 ${total}`, 'false']], held])
    press(box.querySelector('[data-scope=all]'))
    expect([rows(box).sort(), new URLSearchParams(window.location.search).get('scope')]).toEqual([all, 'all'])
    press(box.querySelector('[data-scope=held]'))
    expect([rows(box), window.location.search]).toEqual([held, ''])
    const again = await open(`/cns/${OPEN}/${name}?scope=all`, (b) => rows(b).length > 0)
    expect(rows(again).length).toBe(total)
    const pointed = await open(`/cns/${OPEN}/${name}?open=${name === 'links' ? 3 : 2}`, (b) => rows(b).length > 1) // 담기지 않은 줄을 가리킨 주소
    expect(rows(pointed).length).toBe(total)
    window.history.replaceState(null, '', '/')
  })
})

describe('갈무리 보기 (SI9)', () => {
  it('상황의 홈은 준비됨이고 나머지 화면은 페르소나의 것과 같게 덮는다', () => {
    const base = `/cns/${OPEN}`
    expect(['', '/links', '/keywords', '/trash', `/document/${OPEN}`, '/memo'].map((t) => isCaptureReady(base + t, [base], base))).toEqual([true, false, false, false, false, false])
    expect(['/cns/ceo/links', '/cns/ceo/keywords', '/cns/ceo/trash'].map((at) => isCaptureReady(at, ['/cns/ceo']))).toEqual([false, false, false])
  })
  it('켠 채로 홈과 편 메뉴: 이름 · 배지 · id · 담긴 줄의 글 0번. 홈은 카드 셋이 선다', async () => {
    await open('/cns/ceo', () => true)
    window.localStorage.setItem(CAPTURE_KEY, '{"v":1,"seed":7}')
    window.dispatchEvent(new Event('focus'))
    try {
      const box = await open(`/cns/${OPEN}`, (b) => b.querySelectorAll('.home-card__rows li').length >= 2)
      press(badge(box))
      const html = box.outerHTML
      expect([box.querySelectorAll('[data-card]').length, groups(box)[1], ['표식', '링크 2', '낱말 1', 'site2'].filter((w) => html.includes(w))]).toEqual([3, ['상황', '상상황', '상상황', '새 상황…', '모든 상황…'], []])
      for (const id of [OPEN, NEXT]) expect([id, html.includes(id)]).toEqual([id, false])
    } finally {
      await open('/cns/ceo', () => true)
      window.localStorage.removeItem(CAPTURE_KEY)
      window.dispatchEvent(new Event('focus'))
    }
  })
})

describe('빌드에서도 켜져 있다', () => {
  it('빌드에도 라우트가 있고 목록을 한 번 읽는다. 떠 있는 앱의 페이지(off)에서만 읽지 않는다', async () => {
    vi.stubEnv('DEV', false)
    vi.resetModules()
    const entity = await import('../src/entities/situation')
    const seen = async (off?: boolean) => {
      const box = document.createElement('div')
      const root = createRoot(box)
      roots.push(root)
      const Seen = () => h('i', null, JSON.stringify([entity.useSituations().status, entity.useSituations().list.length]))
      flushSync(() => root.render(h(entity.SituationsProvider, { off, children: h(Seen) })))
      for (let n = 0; n < 200 && box.textContent !== '["ready",3]' && !off; n++) await tick()
      return box.textContent
    }
    expect([await seen(true), asked]).toEqual(['["off",0]', []])
    expect([await seen(), asked]).toEqual(['["ready",3]', ['/api/situations']])
    const { ASSEMBLY: built } = await import('../src/app/assembly')
    expect(built.screens.filter((s) => s.id === 'situations').map((s) => [s.path, !!s.element])).toEqual([['/cns/situations', true]])
    const { situationRoutes: routes } = await import('../src/app/situation')
    expect((routes(tools) as unknown as { props: { children: { props: { path: string } } } }).props.children.props.path).toBe('/cns/:lens/*')
  }, 30_000)
})
