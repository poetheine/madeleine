// @vitest-environment jsdom
// 자유 페이지의 화면 (이슈 #240 단위 2, docs/security/security-free-pages.md FP6 · FP7 · FP9 · FP10, docs/plan/plan-free-pages.md 4절). 서버 쪽은 free-pages.test.ts
// 앱을 통째로 그린다. 요청은 모두 가로챈 지어낸 답이고 이름도 지어낸 것이다
import { createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { captureAddress, CAPTURE_KEY } from '../../../packages/foundry/src/shared/lib/capture'
import { LAST_KEY, TAB_KEY } from '../../../packages/foundry/src/shared/persona/tab'
import { App } from '../src/app/App'
import { EDITION } from '../src/app/edition'
import { listOf } from '../src/entities/free-page/model/free-pages'

const MARK = '표식이름'
const W = 'b-wwwwwww1'
const C = 'b-ccccccc1'
const EMPTY = 'b-eeeeeee1'
const page = (id: string, owner: string, order: number, label = `${MARK} ${id.slice(2)}`) => ({ id, owner, label, order })
const TEN = Array.from({ length: 10 }, (_, i) => page(`b-ccccccc${i}`, 'ceo', i))
const table = (id: string, name: string, more: object = {}) => ({ id, title: `카드 ${id}`, source: { kind: 'table', table: name, row: { text: name === 'portal.links' ? 'label' : 'term' }, ...more }, mine: true, check: { state: 'new' }, activity: name === 'portal.links' ? 'links' : 'keywords' })
const homeOf = (id: string, owner: string, sections: object[]) => ({ id, persona: owner, route: '', title: '페이지', view: 'home', sections, seen: '0'.repeat(64), notes: ['내 카드를 아직 확인하지 않았다'] })
const CARDS = [table('links', 'portal.links'), table('words', 'portal.keywords'), table('count', 'portal.links', { show: 'count' })]

let asked: string[] = []
let list: () => Promise<Response>
let wide = true
let mine = false // 만든 페르소나 하나가 꺼진 채로 있다
const P = 'p-aaaaaaaa'
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })
const until = async (ok: () => boolean, what = '') => {
  for (let n = 0; n < 600 && !ok(); n++) await new Promise((r) => setTimeout(r, 5))
  expect([what, ok()]).toEqual([what, true])
}
const rest = () => new Promise((r) => setTimeout(r, 60))
let box: HTMLElement
let root: Root
const side = () => box.querySelector('.side-panel')
const group = () => [...box.querySelectorAll('.side-panel .side-group')].find((g) => g.textContent!.startsWith('내 페이지'))
const names = () => [...group()!.querySelectorAll('a')].map((a) => a.textContent)
const text = () => box.querySelector('main')?.textContent ?? ''
const cardAsks = () => asked.filter((u) => u.startsWith('/api/free-pages/'))
const go = (to: string) => {
  window.history.pushState(null, '', to)
  window.dispatchEvent(new PopStateEvent('popstate', { state: null }))
}
const capture = (on: boolean) => {
  if (on) window.localStorage.setItem(CAPTURE_KEY, '{"v":1,"seed":7}')
  else window.localStorage.removeItem(CAPTURE_KEY)
  window.dispatchEvent(new Event('focus'))
}
const open = (to: string) => {
  go(to)
  root = createRoot(box)
  root.render(h(App))
}

beforeAll(() => {
  vi.stubGlobal('fetch', async (url: string) => {
    const at = String(url)
    asked.push(at)
    if (at === '/api/portal/personas') return json(mine ? [{ id: P, enabled: false, isDefault: false, position: null }] : [])
    if (at === '/api/personas') return json({ personas: mine ? [{ id: P, label: '지어낸 페르소나', badge: '지', seen: 'x' }] : [], problems: [] })
    if (at === '/api/situations') return json({ situations: [{ id: 's-aaaaaa', label: '지어낸 상황', badge: '지', from: 'ceo', draws: ['ceo'], created: '2026-12-01T00:00:00Z', opened: '2026-12-01T00:00:00Z', seen: 'x', held: { links: 0, keywords: 0 } }], problems: [] })
    if (at === '/api/free-pages') return list()
    if (at.startsWith('/api/free-pages/')) {
      const [, id, owner] = /pages\/([^?]+)\?owner=(.+)$/.exec(at)!
      return json({ home: homeOf(id, owner, id === EMPTY ? [] : CARDS), pages: [], borrowed: [] })
    }
    if (at.startsWith('/api/data/')) return json(at.includes('/count') ? { count: 1 } : [])
    return new Promise<Response>(() => {})
  })
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('EventSource', class { addEventListener() {} removeEventListener() {} close() {} })
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('720px') && !wide, addEventListener() {}, removeEventListener() {} }))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Object.assign(HTMLElement.prototype, { showPopover() {}, hidePopover() {}, scrollIntoView() {} })
})
beforeEach(() => {
  box = document.body.appendChild(document.createElement('div'))
  asked = []
  wide = true
  mine = false
  list = async () => json({ pages: [...TEN, page(W, 'writer', 1), page(EMPTY, 'writer', 2)], problems: [] })
})
afterEach(async () => {
  capture(false)
  root?.unmount()
  box.remove()
  window.sessionStorage.clear()
  window.localStorage.clear()
  await new Promise((r) => setTimeout(r, 5))
})
afterAll(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('옆 패널의 "내 페이지"', () => {
  it('차례대로 여덟까지, 나머지는 `모든 페이지`와 수. 다른 페르소나의 것은 없다', async () => {
    open('/cns/ceo/keywords')
    await until(() => !!group(), '묶음')
    expect(names()).toEqual([...TEN.slice(0, 8).map((p) => p.label), '모든 페이지10'])
    expect([...side()!.querySelectorAll('.side-group')].at(-1)).toBe(group()) // 페르소나의 것 다음
    expect([...group()!.querySelectorAll('li')].slice(-2).map((l) => l.textContent)).toEqual(['새 페이지', '모든 페이지10'])
  })
  it('페이지가 하나도 없는 페르소나에도 만드는 자리와 `모든 페이지`가 있다. 남의 페이지는 보이지 않는다', async () => {
    open('/cns/parent/keywords')
    await until(() => !!group(), '묶음')
    expect([...group()!.querySelectorAll('li')].map((l) => l.textContent)).toEqual(['새 페이지', '모든 페이지'])
  })
  it('상황에는 없다', async () => {
    open('/cns/s-aaaaaa/links')
    await until(() => asked.includes('/api/free-pages') && !!side()?.textContent!.includes('모든 링크'), '옆 패널')
    await rest()
    expect(group()).toBeUndefined()
  })
  it('좁은 창에서는 접혀 있고, 고르면 다시 접힌다', async () => {
    wide = false
    open('/cns/ceo/keywords')
    await until(() => !!group(), '묶음')
    const fold = group() as HTMLDetailsElement
    expect([fold.tagName, fold.open]).toEqual(['DETAILS', false])
    fold.open = true
    fold.querySelector<HTMLElement>('a:last-of-type')!.click()
    expect([fold.open, document.activeElement?.tagName]).toEqual([false, 'SUMMARY'])
  })
  it('목록을 못 읽어도 화면은 그대로 선다', async () => {
    list = async () => json({ detail: '시험' }, 500)
    open('/cns/ceo/keywords')
    await until(() => !!side()?.textContent!.includes('모든 키워드'), '옆 패널')
    await rest()
    expect(group()).toBeUndefined()
  })
})

describe('페이지는 주인으로 읽는다 (FP6 · FP9)', () => {
  it('작가의 페이지: 링크 · 키워드 · 세기의 요청마다 lens=writer이고 페이지 id가 페르소나 자리에 없다', async () => {
    open(`/gliam/writer/b/${W}`)
    const data = () => asked.filter((u) => /^\/api\/data\/portal\.(links|keywords)/.test(u))
    await until(() => data().length >= 3, '카드의 요청')
    await rest()
    expect(cardAsks()).toEqual([`/api/free-pages/${W}?owner=writer`])
    expect(data().filter((u) => new URL(u, 'http://x').searchParams.get('lens') !== 'writer')).toEqual([])
    expect(asked.filter((u) => u.includes(W) && !u.startsWith('/api/free-pages/'))).toEqual([])
    expect([window.sessionStorage.getItem(TAB_KEY), window.localStorage.getItem(LAST_KEY)]).toEqual(['writer', 'writer'])
    expect(text()).toContain(`${MARK} wwwwwww1`)
    expect(text()).toContain('작가 · 내 페이지')
  })
  it('다른 페르소나의 주소 · 없는 id: 없는 페이지이고 카드를 묻지 않는다', async () => {
    for (const to of [`/gliam/writer/b/${C}`, '/cns/ceo/b/b-zzzzzzzz', '/cns/ceo/b/x']) {
      open(to)
      await until(() => text().includes('없는 페이지다'), to)
      await rest()
      expect([to, cardAsks()]).toEqual([to, []])
      root.unmount()
    }
    open('/cns/ceo')
  })
  it('메모와 집중 모드가 없다. 주인의 홈을 읽지도 쓰지도 않는다', async () => {
    open(`/cns/ceo/b/${C}`)
    await until(() => box.querySelectorAll('[data-card]').length === 3, '카드')
    await rest()
    expect(box.querySelectorAll('[data-memo], [data-focus-toggle]').length).toBe(0)
    expect([...box.querySelectorAll('main .page__actions button, main .page__actions vaadin-button')].map((b) => b.textContent)).toEqual(['이름 바꾸기', '치우기', '고치기'])
    expect(asked.filter((u) => u.startsWith('/api/home/') && u !== '/api/home/stream')).toEqual([])
    expect(asked.filter((u) => /pages\?persona=/.test(u))).toEqual([])
  })
  it('카드가 없으면 그렇게 말한다', async () => {
    open(`/gliam/writer/b/${EMPTY}`)
    await until(() => text().includes('빈 페이지다'), '빈 판')
  })
})

describe.runIf(EDITION.capture)('갈무리 보기 (FP10)', () => {
  const leaks = () => {
    const all = `${document.documentElement.outerHTML} ${document.title} ${window.location.href}`
    return [all.includes(MARK), /b-[a-z0-9]{8}/.test(all)]
  }
  it('주소: 페이지의 id를 지우고 그 페르소나의 홈으로. 목록의 주소는 그대로', () => {
    expect([`/gliam/writer/b/${W}`, `/cns/ceo/B/${C}`, `/cns/ceo/%62/${C}/x`, '/cns/ceo/b', '/cns/p-7f3k2a9c/b/b-aaaaaaaa'].map(captureAddress)).toEqual(['/gliam/writer', '/cns/ceo', '/cns/ceo', null, '/cns'])
  })
  it('열린 페이지에서 켜도, 켠 채로 옮겨 다녀도 문서 어디에도 이름과 id가 없다. 창 제목에는 켜든 끄든 없다', async () => {
    open(`/cns/ceo/b/${C}`)
    await until(() => text().includes(MARK) && box.querySelectorAll('[data-card]').length === 3, '페이지')
    expect([document.title.includes(MARK), leaks()[0]]).toEqual([false, true])
    capture(true)
    await until(() => !leaks()[0] && !leaks()[1], '가림')
    expect(names()[0]).toBe('페이지 1')
    expect(text()).toContain('페이지 2')
    for (const to of ['/cns/ceo/keywords', '/cns/ceo/links', '/cns/ceo/b', `/cns/ceo/b/${TEN[3].id}`, '/gliam/writer/books']) {
      go(to)
      await until(() => !!group(), to)
      await rest()
      expect([to, leaks()]).toEqual([to, [false, false]])
    }
  })
  it('`모든 페이지`에는 덮개가 선다', async () => {
    open('/cns/ceo/b')
    await until(() => text().includes(TEN[9].label), '목록')
    capture(true)
    await until(() => box.querySelector('[data-capture-cover]') !== null, '덮개')
    expect(text()).not.toContain('페이지 9')
  })
})

describe('모든 페이지', () => {
  it('모두 보이고 여덟째 뒤에 줄이 선다. 이름으로 찾는다', async () => {
    open('/cns/ceo/b')
    await until(() => text().includes(TEN[9].label), '목록')
    const rows = () => [...box.querySelectorAll('main ul[aria-label="페이지"] li')].map((l) => (l.querySelector('a') ?? l).textContent)
    expect(rows()).toEqual([...TEN.slice(0, 8).map((p) => p.label), '여기까지 옆 패널에 보인다', ...TEN.slice(8).map((p) => p.label)])
    const input = box.querySelector<HTMLInputElement>('main input[type=search]')!
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'CCCCCCC9')
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await until(() => rows().length === 1, '찾음')
    expect(rows()).toEqual([TEN[9].label])
  })
})

describe('페르소나를 지울 때 (FP17)', () => {
  it('지우기 전 글이 페이지와 카드가 남는다고 말한다', async () => {
    mine = true
    open('/cns/ceo/personas')
    const button = (name: string) => [...box.querySelectorAll<HTMLElement>('main button, main vaadin-button')].find((b) => b.textContent === name)
    await until(() => !!box.querySelector('.persona-admin__name') && text().includes('지어낸 페르소나'), '목록')
    ;[...box.querySelectorAll<HTMLElement>('.persona-admin__name')].find((x) => x.textContent!.includes('지어낸 페르소나'))!.click()
    await until(() => !!button('지우기…'), '지우기')
    button('지우기…')!.click()
    await until(() => !!box.querySelector('.persona-detail__ask'), '지우기 전 글')
    expect([...box.querySelectorAll('.persona-detail__ask li')].map((l) => l.textContent)).toContain('내 페이지와 그 카드')
    expect(box.querySelector('.persona-detail__ask dd')!.textContent).toBe('이 페르소나와 그 홈 · 내 페이지') // 화면에서 사라지는 것 (#269)
  })
})

describe('목록의 답', () => {
  it('틀린 줄만 빼고 차례대로. 같은 id는 앞의 것. 꼴이 다르면 못 읽은 것', () => {
    const ok = page(C, 'ceo', 2, '지어낸 것')
    expect(listOf({ pages: [ok, page(W, 'writer', 1, '앞'), { ...ok, label: '또' }, null, { ...ok, id: 'ceo' }, { ...ok, id: 'b-bbbbbbbb', order: 'x' }] }).map((p) => p.label)).toEqual(['앞', '지어낸 것'])
    expect(() => listOf({})).toThrow()
  })
})
