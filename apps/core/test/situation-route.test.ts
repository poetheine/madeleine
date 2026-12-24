// @vitest-environment jsdom
// 상황의 주소 (이슈 #196 걸음 2-1, docs/spec/spec-situations.md 5-1절, docs/security/security-situations.md SI5 · SI8 ~ SI10).
// 화면을 MemoryRouter 안에 그려 본다. 요청은 모두 가로챈 지어낸 답이고, 상황의 이름도 지어낸 것이다
import { createElement as h, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import { createRoutesFromElements, matchRoutes, MemoryRouter, Outlet, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screenRoutes } from '../src/app/App'
import { ASSEMBLY } from '../src/app/assembly'
import { MemoHop } from '../src/app/hops'
import { PERSONAS } from '../src/app/personas'
import { situationIdAt, SituationLens, situationRoutes, SITUATION_SCREENS } from '../src/app/situation'
import { SituationsProvider, stayOf, type Situation } from '../src/entities/situation'
import { EntrancePage } from '../src/pages/entrance'
import { usePersonaNav } from '../src/widgets/activity-bar'
import { captureAddress, captureUrl, CAPTURE_KEY } from '../../../packages/foundry/src/shared/lib/capture'
import { coverHrefs } from '@madeleine/foundry/capture-view'
import { MockProvider } from '@madeleine/foundry/lib'
import { PersonaListProvider, personaOf, PersonaPrefsProvider, useMenuPersonas, useOwnPersona, usePersona, usePersonas, useRememberPersona } from '@madeleine/foundry/persona'
import { choosePersona, chooseSituation, LAST_KEY, readPersonaId, readSituationId, SITUATION_LAST_KEY, SITUATION_TAB_KEY, TAB_KEY } from '../../../packages/foundry/src/shared/persona/tab'
import { parseMemoPut } from '../../../packages/db/src/memo-rules'
import { looksLikeSituation } from '../../../schemas/situation-schema'

const [OPEN, AWAY, GONE] = ['s-aaaaaa', 's-bbbbbb', 's-cccccc']
const MARK = '표식이름'
const situation = (id: string, over: Partial<Situation> = {}): Situation => ({ id, label: `${MARK} ${id === OPEN ? '하나' : '둘'}`, badge: '표식', seen: '0'.repeat(64), held: { links: 0, keywords: 0 }, ...over })
const LIST = [situation(OPEN), situation(AWAY, { away: '2026-12-01' })]

let asked: string[] = []
let answer: () => Promise<Response> = async () => new Response()
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })
const give = (list: Situation[] = LIST) => void (answer = async () => json({ situations: list, problems: [] }))
beforeEach(() => {
  asked = []
  give()
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url)
    if (url === '/api/situations') return answer()
    if (url === '/api/portal/personas') return json([])
    return new Promise(() => {}) // 화면의 자료는 읽는 중으로 남는다
  })
  window.sessionStorage.clear()
  window.localStorage.clear()
})
const roots: Root[] = []
afterEach(() => {
  roots.splice(0).forEach((r) => r.unmount())
  vi.unstubAllGlobals()
})

let where = ''
let seen: { lens: string; own: string; menu: string[]; all: string[]; bar: unknown } | null = null
function Look() {
  const { pathname, search } = useLocation()
  where = pathname + search
  seen = { lens: usePersona().id, own: useOwnPersona().id, menu: useMenuPersonas().map((m) => m.persona.id), all: usePersonas().map((p) => p.id), bar: null }
  return null
}
const Bar = () => {
  const persona = usePersona()
  const nav = usePersonaNav({ bar: ['memo', 'keywords', 'sessions', 'trash'].map((path) => ({ path, label: path, at: 'end', icon: 'map', title: path })) as never, gear: [], checks: [] })
  const { activities, endActivities } = nav.useItems()
  return h('nav', { 'data-lens': persona.label }, ...[...activities, ...(endActivities ?? [])].map((a) => h('i', { key: a.key }, 'render' in a ? a.render() : a.label)))
}
function Frame({ children }: { children?: ReactNode }) {
  useRememberPersona()
  return h('section', { 'data-frame': true }, h(Bar, { key: usePersona().id }), children ?? h(Outlet))
}
const Home = () => h('h2', null, usePersona().label) // 홈의 속은 situation-home.test.ts
const tools = { Frame, SchemaPage: Home, pieces: ASSEMBLY.pieces, goes: ['keywords'] } as never
async function open(at: string) {
  roots.splice(0).forEach((r) => r.unmount())
  where = at
  const box = document.createElement('div')
  const root = createRoot(box)
  roots.push(root)
  const tree = h(MemoryRouter, { initialEntries: [at] }, h(SituationLens, null, h(Look), h(Routes, null, h(Route, { path: '/', element: h(EntrancePage, { goes: ['keywords'] }) }), h(Route, { path: '/cns/memo', element: h(MemoHop) }), h(Route, { path: '/cns/ceo/*', element: h(Frame) }), situationRoutes(tools), h(Route, { path: '*', element: '끝' }))))
  flushSync(() => root.render(h(MockProvider, null, h(PersonaListProvider, { value: PERSONAS }, h(PersonaPrefsProvider, null, h(SituationsProvider, { off: false }, tree))))))
  return { box, settle: async (until: () => boolean = () => false) => {
    for (let n = 0; n < 40 && !until(); n++) await new Promise((r) => setTimeout(r, 2))
    return box
  } }
}
const main = (box: HTMLElement) => box.querySelector('section')?.lastElementChild?.textContent ?? ''
const press = (box: HTMLElement, label: string) => flushSync(() => [...box.querySelectorAll('button')].find((b) => b.textContent === label)!.click())
const stored = () => JSON.stringify([{ ...window.sessionStorage }, { ...window.localStorage }])

describe('주소를 열었을 때 (5-1절의 다섯 경우)', () => {
  it('읽는 중: 껍데기와 "읽는 중…". 다른 곳으로 보내지 않는다', async () => {
    answer = () => new Promise(() => {})
    const t = await open(`/cns/${OPEN}`)
    const box = await t.settle()
    expect([!!box.querySelector('[data-frame]'), main(box), where]).toEqual([true, '읽는 중…', `/cns/${OPEN}`])
  })
  it('읽지 못함: 까닭과 다시 읽기. "없다"고 하지 않고, 다시 읽으면 그 화면', async () => {
    answer = async () => json({ detail: '상황을 읽지 못했다 (시험)' }, 500)
    const t = await open(`/cns/${OPEN}`)
    const box = await t.settle(() => t.box.textContent!.includes('시험'))
    expect([box.textContent!.includes('없는 상황'), !!box.querySelector('button')]).toEqual([false, true])
    give()
    press(box, '다시 읽기')
    expect(main(await t.settle(() => t.box.textContent!.includes(MARK)))).toContain(`${MARK} 하나`)
  })
  it('쓰는 중: 그 화면. 치워 둠 · 없음: 말만 하고 그 화면의 요청은 없다', async () => {
    const t = await open(`/cns/${OPEN}/links`)
    await t.settle(() => asked.some((u) => u.startsWith('/api/pages')))
    expect(asked).toContain('/api/pages?persona=ceo')
    for (const [id, text] of [[AWAY, '치워 둔 상황이다'], [GONE, '없는 상황이다']]) {
      asked = []
      const u = await open(`/cns/${id}/links`)
      const box = await u.settle(() => u.box.textContent!.includes(text))
      expect([id, main(box).includes(text), !!box.querySelector('[data-frame]'), asked.filter((a) => !['/api/situations', '/api/portal/personas'].includes(a))]).toEqual([id, true, true, []])
    }
  })
  it('상황 id의 꼴이 아니면 껍데기 밖의 "없는 주소입니다"', async () => {
    for (const at of ['/cns/nope', '/cns/S-AAAAAA', '/cns/%73-aaaaaa', '/cns/memo/x', '/cns/s-aaaaaa7', '/cns/nope/links']) {
      const t = await open(at)
      const box = await t.settle(() => t.box.textContent !== '')
      expect([at, box.textContent!.includes('없는 주소입니다'), !!box.querySelector('[data-frame]')]).toEqual([at, true, false])
    }
    expect([situationIdAt('/gliam/s-aaaaaa'), situationIdAt('/cns/student-middle/school'), looksLikeSituation('student-middle')]).toEqual([null, null, false])
  })
})

describe('상황 아래에서 여는 화면 (SI10)', () => {
  it('홈과 넷뿐이다. 선언에 그 넷이 있다', () => {
    expect([...SITUATION_SCREENS].sort()).toEqual(['document', 'keywords', 'links', 'trash'])
    if (ASSEMBLY.missing.length === 0) expect(SITUATION_SCREENS.filter((id) => !ASSEMBLY.screens.some((s) => s.id === id))).toEqual([])
  })
  it('나머지는 없는 주소이고 그 길의 요청이 없다', async () => {
    for (const name of ['received', 'services', 'sessions', 'sessions/x/y', 'settings', 'memo', 'agents', 'personas', 'map', 'links/x', 'document', 'company']) {
      asked = []
      const t = await open(`/cns/${OPEN}/${name}`)
      const box = await t.settle(() => t.box.textContent!.includes('없는 주소'))
      await t.settle()
      expect([name, main(box).includes('없는 주소입니다'), asked.filter((a) => !['/api/situations', '/api/portal/personas'].includes(a))]).toEqual([name, true, []])
    }
  })
  it('활동 막대에도 여는 화면의 고리만 있다', async () => {
    const t = await open(`/cns/${OPEN}`)
    const box = await t.settle(() => t.box.textContent!.includes(MARK))
    expect([...box.querySelectorAll('nav a')].map((a) => a.getAttribute('href'))).toEqual([`/cns/${OPEN}/keywords`, `/cns/${OPEN}/trash`])
  })
  it('있던 라우트가 받는 주소는 모두 그대로 받는다', () => {
    const before = createRoutesFromElements(screenRoutes())
    const both = createRoutesFromElements(h('div', null, screenRoutes(), situationRoutes(tools)).props.children)
    const paths = (rs: typeof before): string[] => rs.flatMap((r) => [...(r.path ? [r.path] : []), ...paths(r.children ?? [])])
    const samples = [...paths(before).filter((p) => p !== '*').map((p) => p.replace(/\/:(\w+)\??/g, '/mock-$1').replace(/\/\*$/, '/mock-rest')), ...PERSONAS.flatMap((p) => ['', '/links', '/memo', '/no/such', '/document/x'].map((t) => p.base + t)), '/cns', '/cns/memo', '/cns/dev/ligand']
    const hit = (rs: typeof before, at: string) => matchRoutes(rs, at)?.at(-1)?.route.path
    expect(samples.length).toBeGreaterThan(60)
    expect(samples.filter((at) => hit(before, at) !== hit(both, at))).toEqual([])
    expect([hit(both, `/cns/${OPEN}`), hit(both, `/cns/${OPEN}/links`)]).toEqual(['/cns/:lens/*', '/cns/:lens/*'])
  })
})

describe('상황 id는 페르소나 자리에 들어가지 않는다 (SI8)', () => {
  it('목록 · 고르기에는 없고, 지금 있는 곳만 상황이다. 지금 페르소나는 마지막 페르소나', async () => {
    choosePersona(() => window.sessionStorage, () => window.localStorage, 'parent')
    const t = await open(`/cns/${OPEN}`)
    await t.settle(() => t.box.textContent!.includes(MARK))
    expect([seen!.lens, seen!.own, seen!.menu.includes(OPEN), seen!.all.includes(OPEN)]).toEqual([OPEN, 'parent', false, false])
    expect(personaOf(PERSONAS, `/cns/${OPEN}`)).toBe(undefined)
    expect([window.sessionStorage.getItem(TAB_KEY), window.localStorage.getItem(LAST_KEY)]).toEqual(['parent', 'parent'])
  })
  it('/cns/memo와 ?go=는 마지막 페르소나로', async () => {
    choosePersona(() => window.sessionStorage, () => window.localStorage, 'parent')
    chooseSituation(() => window.sessionStorage, () => window.localStorage, OPEN)
    for (const [at, to] of [['/cns/memo', '/cns/parent/memo?only=memo'], ['/?go=keywords', '/cns/parent/keywords']]) {
      const t = await open(at)
      await t.settle(() => where !== at)
      expect([at, where]).toEqual([at, to])
    }
  })
  it('메모를 저장하는 길은 상황 id의 꼴을 거절하고 페르소나 · 공통은 받는다', () => {
    const put = (persona: string | null) => parseMemoPut({ persona, text: '글', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', base: null }).ok
    for (const id of ['s-7f3k2a', 'launch-7f3k2a']) expect([id, put(id)]).toEqual([id, false])
    for (const id of [null, ...PERSONAS.map((p) => p.id)]) expect([id, put(id)]).toEqual([id, true])
  })
})

describe('마지막에 있던 곳', () => {
  const area = () => {
    const data: Record<string, string> = {}
    return Object.assign(() => ({ getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) }), { data })
  }
  it('상황에 들어가고 나온다. 페르소나의 두 값은 그동안 마지막 페르소나다', () => {
    const [tab, last] = [area(), area()]
    choosePersona(tab, last, 'ceo')
    chooseSituation(tab, last, OPEN)
    expect([readPersonaId(tab, last), readSituationId(tab, last)]).toEqual(['ceo', OPEN])
    const fresh = area() // 새 탭은 마지막에 고른 것을 물려받는다
    expect([readPersonaId(fresh, last), readSituationId(fresh, last)]).toEqual(['ceo', OPEN])
    const other = area() // 페르소나를 고른 탭은 다른 탭의 상황을 따라가지 않는다
    other.data[TAB_KEY] = 'parent'
    expect(readSituationId(other, last)).toBe(null)
    choosePersona(tab, last, 'ceo') // 같은 페르소나로 나와도
    expect([readSituationId(tab, last), readSituationId(area(), last), readPersonaId(tab, last)]).toEqual([null, null, 'ceo'])
  })
  it('`/`: 쓰는 중이면 그 상황, 치웠거나 없으면 마지막 페르소나, 못 읽었으면 그 자리에서 까닭', async () => {
    const go = async (id: string) => {
      window.sessionStorage.clear()
      choosePersona(() => window.sessionStorage, () => window.localStorage, 'ceo')
      chooseSituation(() => window.sessionStorage, () => window.localStorage, id)
      const t = await open('/')
      await t.settle(() => where !== '/')
      await t.settle() // 옮긴 뒤의 적기까지 끝낸다
      return where
    }
    expect([await go(OPEN), await go(AWAY), await go(GONE)]).toEqual([`/cns/${OPEN}`, '/cns/ceo/company', '/cns/ceo/company'])
    expect(window.sessionStorage.getItem(SITUATION_TAB_KEY)).toBe('') // 페르소나로 갔으니 잊는다
    answer = async () => json({}, 500)
    expect(await go(OPEN)).toBe(`/cns/${OPEN}`)
    expect([stayOf({ status: 'loading', list: [] }, OPEN), stayOf({ status: 'loading', list: [] }, null), stayOf({ status: 'off', list: [] }, OPEN)]).toEqual(['wait', false, false])
  })
  it('쓰는 중인 상황만 적고, 저장소에 이름이 없다 (SI5)', async () => {
    const said = (['log', 'warn', 'error', 'info'] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => undefined))
    for (const id of [AWAY, GONE, OPEN]) {
      const t = await open(`/cns/${id}`)
      await t.settle(() => main(t.box) !== '읽는 중…')
      await t.settle()
      expect([id, window.sessionStorage.getItem(SITUATION_TAB_KEY), window.localStorage.getItem(SITUATION_LAST_KEY)]).toEqual([id, id === OPEN ? OPEN : null, id === OPEN ? OPEN : null])
    }
    expect(stored()).not.toContain(MARK)
    expect(JSON.stringify(said.map((s) => s.mock.calls)).includes(MARK)).toBe(false)
    said.forEach((s) => s.mockRestore())
  })
})

describe('갈무리 보기 (SI9)', () => {
  it('주소는 문서까지 /cns로. 다른 주소는 그대로', () => {
    for (const at of [`/cns/${OPEN}`, `/cns/${OPEN}/links`, `/cns/${OPEN}/document/${OPEN}`, `/cns/${OPEN}/sessions/x`, '/CNS/S-AAAAAA/links', '/cns/%73-aaaaaa']) expect([at, captureAddress(at)]).toEqual([at, '/cns'])
    expect(captureUrl({ pathname: `/cns/${OPEN}/links`, search: `?q=${MARK}`, hash: '#x' })).toBe('/cns')
    expect(['/cns', '/cns/ceo/company', '/cns/student-middle/school', '/cns/dev/plan', '/docs/plan-abcdef'].map(captureAddress)).toEqual([null, null, null, null, null])
  })
  it('켠 채로 다섯 화면: 문서에 이름 · 배지가 없고 "상황"으로 선다', async () => {
    const capture = async (on: boolean) => {
      await open('/cns/nope')
      if (on) window.localStorage.setItem(CAPTURE_KEY, '{"v":1,"seed":7}')
      else window.localStorage.removeItem(CAPTURE_KEY)
      window.dispatchEvent(new Event('focus')) // 켠 화면이 있을 때 저장소를 다시 읽는다
    }
    const router = { createHref: (to: { pathname: string }) => to.pathname }
    coverHrefs(router as never)
    const hrefs = () => [`/cns/${OPEN}/links`, '/cns/ceo/links'].map((pathname) => router.createHref({ pathname }))
    await capture(true)
    try {
      expect(hrefs()).toEqual(['/cns', '/cns/ceo/links'])
      for (const tail of ['', '/links', '/keywords', '/trash', `/document/${OPEN}`]) {
        const t = await open(`/cns/${OPEN}${tail}`)
        const box = await t.settle(() => main(t.box) !== '읽는 중…')
        expect([tail, box.outerHTML.includes('표식'), box.querySelector('nav')!.getAttribute('data-lens')]).toEqual([tail, false, '상황'])
      }
    } finally {
      await capture(false)
    }
    expect(hrefs()).toEqual([`/cns/${OPEN}/links`, '/cns/ceo/links'])
  })
})
