// 글로벌 검색의 접두 가르기 · 화면 목록 · 보낼 곳 · 구글에 보낼 말 · 문서 주소 · 게시판에 넘기기 시험
// (docs/plan/plan-top-header.md 4절 · plan-input-assist.md 15절의 6 ~ 8). 돌리는 길은 related.test.ts와 같다. 키워드 · 주소는 목업이다
import { SEARCH_TEMPLATES } from '../src/entities/keyword/model/search'
import { searchUrl } from '../src/entities/keyword/model/match'
import { docHref, googleFor, holdForBoard, sendText, takeForBoard } from '../src/entities/keyword/model/send'
import type { DocSearch, Keyword } from '../src/entities/keyword/model/types'
import type { PersonaDef } from '@madeleine/foundry/persona'
import { DOCS_PORT } from '../../core-api/src/site'
import { docQuery, firstAt, modeOf, resultOf, type Sources } from '../src/widgets/global-search/model/rows'
import { findScreens, screensOf } from '../src/widgets/global-search/model/screens'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (v: unknown) => { toBe: (x: unknown) => void; toEqual: (x: unknown) => void }

const kw = (id: number, term: string, more: Partial<Keyword> = {}): Keyword => ({ id, term, expansion: '', searchWith: '', aliases: [], note: '', lens: [], updatedAt: '2026-11-25T00:00:00Z', ...more })
const KEYWORDS = [kw(1, '벡터 검색', { expansion: 'Vector search', aliases: ['유사도'] }), kw(2, 'R', { searchWith: 'R language' }), kw(3, 'RAG', { expansion: 'Retrieval', searchWith: '검색 증강' })]
const SRC: Sources = { scoped: { keywords: KEYWORDS, links: [] }, screens: [], docs: null, board: '/b/keywords' }
const rowsOf = (text: string, more: Partial<Sources> = {}, composing = false) => resultOf(text, composing, { ...SRC, ...more })
const keys = (text: string, composing = false) => rowsOf(text, {}, composing).rows.map((r) => r.key)

describe('접두 가르기', () => {
  it('맨 앞 한 글자일 때만', () => {
    expect(modeOf('>오늘')).toEqual({ mode: 'go', q: '오늘' })
    expect(modeOf('%벡터')).toEqual({ mode: 'docs', q: '벡터' })
    expect(modeOf('?')).toEqual({ mode: 'modes', q: '' })
    expect(modeOf('%%')).toEqual({ mode: 'docs', q: '%' })
    expect(modeOf('벡터 > 검색').mode).toBe('find')
    expect(modeOf('').mode).toBe('find')
  })
  it('앞에 빈칸을 넣으면 글자 그대로', () => {
    for (const t of [' >', ' %벡터', ' ?']) expect(modeOf(t)).toEqual({ mode: 'find', q: t })
    expect(rowsOf(' %벡터').rows.map((r) => r.key)).toEqual(['send-docs', 'send-board', 'send-google'])
  })
  it('빈 칸과 ?에 모드 셋', () => {
    expect(keys('?')).toEqual(['mode-find', 'mode-go', 'mode-docs'])
    expect(keys('').slice(0, 4)).toEqual(['mode-find', 'mode-go', 'mode-docs', 'k1'])
  })
})

describe('우리 문서', () => {
  it('두 글자부터, 조합 중인 낱자모는 빼고, 다른 모드에서는 묻지 않는다', () => {
    expect(docQuery('%벡', false)).toBe(null)
    expect(docQuery('%벡ㅌ', true)).toBe(null)
    expect(docQuery('%벡터ㄱ', true)).toBe('벡터')
    expect(docQuery('% 벡터 ', false)).toBe('벡터')
    for (const t of ['벡터', ' %벡터', '>벡터', '?벡터', '%', '%ㅋㅋㅋ']) expect(docQuery(t, false)).toBe(null)
  })
  it('읽는 중 · 실패 · 없음 · 결과 · 바깥을 가리키는 답', () => {
    const data = (site: string, hits: object[]) => ({ state: 'ready' as const, data: { site, hits, total: { lines: 5, files: 1 }, terms: [], scanned: 1, ms: 1 } as unknown as DocSearch })
    const hit = { path: 'plan/plan-x.md', heading: '2. 견줌', line: 7, snippet: '벡터를 견줌', group: 'plan', term: '벡터' }
    expect(rowsOf('%벡터').say).toBe('우리 문서에서 찾는 중…')
    expect(rowsOf('%벡', {}).say).toBe('우리 문서는 2자부터 찾는다 (지금 1자)')
    expect(rowsOf('%벡터', { docs: { state: 'error', why: '서버 답 500' } }).say).toBe('우리 문서에서 찾지 못함 — 서버 답 500')
    expect(rowsOf('%벡터', { docs: data(`http://localhost:${DOCS_PORT}/`, []) }).say).toBe('우리 문서에 「벡터」 없음')
    const r = rowsOf('%벡터', { docs: data(`http://localhost:${DOCS_PORT}/`, [hit]) })
    expect([r.rows[0].title, r.rows[0].why, r.rows[0].goal]).toEqual(['plan-x', '2. 견줌 · 7줄 — 벡터를 견줌', { kind: 'docs', to: `http://localhost:${DOCS_PORT}/plan/plan-x` }])
    expect([r.say, firstAt(r)]).toEqual(['문서 1 · 5줄 가운데 1줄', 0])
    expect(rowsOf('%벡터', { docs: data('https://evil.example/', [hit]) }).rows.length).toBe(0)
  })
  it('주소는 이 맥의 문서 사이트만', () => {
    for (const good of [`http://localhost:${DOCS_PORT}/plan/a`, `https://127.0.0.1:${DOCS_PORT}/`]) expect(docHref(good)).toBe(good)
    for (const bad of [`http://localhost:${DOCS_PORT - 1}/`, 'http://localhost/', `https://evil.example:${DOCS_PORT}/`, `http://localhost:${DOCS_PORT}` + '@evil.example/', 'http://u:' + `p@localhost:${DOCS_PORT}/`, 'javascript:alert(1)', `file://localhost:${DOCS_PORT}/x`, `//localhost:${DOCS_PORT}/`, '']) expect(docHref(bad)).toBe(null)
  })
})

describe('화면 목록', () => {
  const icon = (() => null) as unknown as PersonaDef['activities'][number]['icon']
  const act = (label: string, to?: string, more: object = {}) => ({ label, to, icon, ready: true, ...more })
  const scopes = (base: string, ...ids: string[]) => {
    const items = ids.map((id) => ({ id, label: id, badge: id, to: `${base}/${id}` }))
    return (path: string) => items.find((s) => path === s.to || path.startsWith(`${s.to}/`)) ?? items[0]
  }
  const def = (id: string, label: string, over: object) => ({ id, app: 'cns', brand: 'Gliam', label, ...over }) as unknown as PersonaDef
  const A = def('a', '가', { base: '/a', home: '/a/x', scopeOf: scopes('/a', 'x', 'y'), activities: [act('오늘'), act('할 일', 'tasks'), act('막힘', 'no', { ready: false })] })
  const B = def('b', '나', { base: '/b', home: '/b/start', scopeOf: scopes('/b', 'x'), activities: [act('목록'), act('할 것', '/b/todo')], endActivities: [act('바깥 판', undefined, { href: 'http://localhost:5/' }), act('막힌 문서', undefined, { ready: false })] })
  const list = (path: string, cur = A) => screensOf([B, A], cur, path).map((s) => `${s.persona}:${s.label}:${s.to}${s.home ? ':홈' : ''}${s.here ? ':지금' : ''}${s.outside ? ':바깥' : ''}`)
  it('지금 페르소나 먼저, 홈과 같은 활동은 한 줄, 준비 안 된 것은 없음', () =>
    expect(list('/a/x')).toEqual(['가:오늘:/a/x:홈:지금', '가:할 일:/a/x/tasks', '가:키워드:/a/keywords', '가:링크:/a/links', '나:홈:/b/start:홈', '나:목록:/b/x', '나:할 것:/b/todo', '나:바깥 판:http://localhost:5/:바깥']))
  it('공통 화면은 지금 페르소나에만, 제 활동에 있으면 그 줄로 한 번', () => {
    const C = def('c', '다', { base: '/c', home: '/c/x', scopeOf: scopes('/c', 'x'), activities: [act('오늘'), act('키워드', 'keywords'), act('할 일', 'tasks')] })
    expect(list('/c/keywords', C).length).toBe(6) // C는 메뉴에 없다
    expect(screensOf([A, C], C, '/c/keywords').filter((s) => s.persona === '다').map((s) => `${s.label}:${s.to}${s.here ? ':지금' : ''}`)).toEqual(['오늘:/c/x', '키워드:/c/keywords:지금', '할 일:/c/x/tasks', '링크:/c/links'])
    expect(screensOf([A, C], A, '/a/x').filter((s) => s.persona === '다').map((s) => s.to)).toEqual(['/c/x', '/c/keywords', '/c/x/tasks'])
    expect(findScreens('링크', screensOf([A, C], A, '/a/links')).map((s) => [s.to, s.here])).toEqual([['/a/links', true]])
  })
  it('작가처럼 앞머리가 비면 맨 앞 주소', () => {
    const W = def('w', '라', { base: '', home: '/today', scopeOf: scopes('', 'books'), activities: [act('오늘', '/today')] })
    expect(screensOf([W], W, '/today').map((s) => s.to)).toEqual(['/today', '/keywords', '/links'])
  })
  it('지금 페르소나는 고른 깊이 2 아래, 끝의 /는 같게', () =>
    expect(list('/a/y/tasks/').slice(0, 3)).toEqual(['가:홈:/a/x:홈', '가:오늘:/a/y', '가:할 일:/a/y/tasks:지금']))
  it('메뉴에 없는 페르소나는 없다', () => expect(screensOf([A], A, '/a/x').every((s) => s.persona === '가')).toBe(true))
  it('찾기: 같음 → 앞이 같음 → 들어 있음, 페르소나 이름과 함께도', () => {
    const find = (q: string) => findScreens(q, screensOf([B, A], A, '/a/x')).map((s) => s.to)
    expect(find('할')).toEqual(['/a/x/tasks', '/b/todo'])
    expect(find('나 할 것')).toEqual(['/b/todo'])
    expect(find('홈')).toEqual(['/a/x', '/b/start'])
    expect(find('나').slice(0, 4)).toEqual(['/b/start', '/b/x', '/b/todo', 'http://localhost:5/'])
    expect(find('막힘')).toEqual([])
  })
  it('빈 >는 고른 줄 없이, 친 뒤에는 첫 줄', () => {
    const screens = screensOf([B, A], A, '/a/x')
    expect(firstAt(rowsOf('>', { screens }))).toBe(-1)
    expect(firstAt(rowsOf('>할', { screens }))).toBe(0)
    expect(rowsOf('>', { screens }).rows[0].group).toBe('지금 페르소나 — 가')
    expect(rowsOf('>바깥 판', { screens }).rows[0].goal).toEqual({ kind: 'outside', to: 'http://localhost:5/' })
  })
})

describe('키워드 줄', () => {
  it('지금 페르소나의 화면으로 (찾은 줄 · 최근 줄), 줄 끝 글은 "키워드"', () => {
    for (const text of ['벡터', '']) {
      const row = rowsOf(text).rows.find((r) => r.key === 'k1')!
      expect([row.goal, row.end]).toEqual([{ kind: 'route', to: '/b/keywords?open=1' }, '키워드'])
    }
    expect(rowsOf('벡터').rows.find((r) => r.key === 'send-board')!.end).toBe('키워드')
  })
})

// #72: 붙은 키워드의 변형으로 맞은 링크 줄은 맞은 변형 글자를 적는다. 이름으로 맞은 줄은 그대로
describe('링크 줄의 알림 글', () => {
  const brunch = kw(7, 'Brunch', { aliases: ['브런치'] })
  const scoped = { keywords: [brunch], links: [{ link: { id: 5, url: 'https://b.example/', label: '', origin: 'hand' as const, fetchedAt: null }, href: 'https://b.example/', verdict: { kind: 'web' as const, href: 'https://b.example/' }, keywords: [brunch] }] }
  const why = (text: string) => rowsOf(text, { scoped }).rows.find((r) => r.key === 'l5')?.why
  it('변형으로 맞음', () => expect(why('브런치')).toBe('붙은 키워드에서 · 같음 · 변형 「브런치」로 · 키워드 「Brunch」에 붙음'))
  it('이름으로 맞음은 그대로', () => expect(why('brunch')).toBe('붙은 키워드에서 · 같음 · 키워드 「Brunch」에 붙음'))
})

describe('보낼 곳', () => {
  it('늘 끝에 셋, 바깥은 맨 끝', () => expect(keys('벡터')).toEqual(['k1', 'send-docs', 'send-board', 'send-google']))
  it('결과가 없으면 고른 줄 없음, 있으면 결과의 첫 줄', () => {
    expect([firstAt(rowsOf('없는말')), keys('없는말')]).toEqual([-1, ['send-docs', 'send-board', 'send-google']])
    expect(firstAt(rowsOf('벡터'))).toBe(0)
  })
  it('한 글자면 우리 문서는 빼고, 낱자모 · 주소 · 빈 칸 · 다른 모드에는 없다', () => {
    expect(keys('r')).toEqual(['k2', 'send-board', 'send-google'])
    expect(keys('벡')).toEqual(['send-board', 'send-google'])
    expect(keys('ㅋㅋ')).toEqual([])
    expect(keys('벡ㅌ', true)).toEqual(['send-board', 'send-google'])
    expect(keys('https://a.example/x')).toEqual(['open'])
    for (const t of ['', '?', '>', '%벡터']) expect(keys(t).some((k) => k.startsWith('send'))).toBe(false)
    expect(resultOf('벡터', false, { ...SRC, scoped: null }).rows.length).toBe(0)
  })
  it('우리 문서는 그 글로 % 모드, 게시판은 글을 싣고', () => {
    const goals = rowsOf(' %벡터').rows.map((r) => r.goal)
    expect(goals.slice(0, 2)).toEqual([{ kind: 'mode', text: '%%벡터' }, { kind: 'board', text: '%벡터' }])
  })
  it('보낼 말은 줄에 보이는 그대로, 200자까지 · 짝 없는 반쪽 글자 없이', () => {
    const row = rowsOf('가'.repeat(300)).rows.at(-1)!
    expect(row.why).toBe(`google.com에 보낼 말 「${'가'.repeat(200)}」`)
    expect(sendText(` 가\ud83d 🙂 `)).toBe('가 🙂')
    expect(rowsOf('가나\ud83d').rows.length).toBe(3)
  })
})

describe('구글에 보낼 말', () => {
  const google = SEARCH_TEMPLATES.find((t) => t.id === 'google')!
  it('똑같은 키워드(이름 · 변형)면 게시판과 같은 검색어', () => {
    for (const q of ['벡터 검색', ' 벡터  검색', '유사도']) expect(googleFor(q, KEYWORDS)).toEqual(searchUrl(google, KEYWORDS[0]))
    expect(googleFor('벡터 검색', KEYWORDS).query).toBe('벡터 검색 Vector search')
    expect(googleFor('r', KEYWORDS).query).toBe('R language')
    expect(googleFor('rag', KEYWORDS).query).toBe('RAG 검색 증강')
  })
  it('아니면 친 글. 풀어 쓴 말과 같은 것은 똑같은 키워드가 아니다', () => {
    expect(googleFor('벡터', KEYWORDS).query).toBe('벡터')
    expect(googleFor('retrieval', KEYWORDS).query).toBe('retrieval')
    expect(googleFor('a&b #1+c', []).url).toBe('https://www.google.com/search?q=a%26b+%231%2Bc')
  })
})

describe('게시판에 넘기기', () => {
  it('이력에는 글이 없고, 한 번만 가져간다', () => {
    const state = holdForBoard('넘길 말')
    expect(JSON.stringify(state).includes('넘길')).toBe(false)
    for (const other of [null, undefined, {}, { boardFind: 'x' }]) expect(takeForBoard(other)).toBe(null)
    expect(takeForBoard(state)).toBe('넘길 말')
    expect(takeForBoard(state)).toBe(null)
  })
})

describe('검색 묶음이 빠진 판 (docs/plan/plan-app-assembly.md 걸음 5)', () => {
  it('우리 문서를 묻는 길이 없으면 모드 · 보낼 곳에 문서가 없고, %는 없다고만 한다', () => {
    const off = (text: string) => rowsOf(text, { docsOff: true })
    expect(off('?').rows.map((r) => r.key)).toEqual(['mode-find', 'mode-go'])
    expect(off('').rows.slice(0, 3).map((r) => r.key)).toEqual(['mode-find', 'mode-go', 'k1'])
    expect(off(' %벡터').rows.map((r) => r.key)).toEqual(['send-board', 'send-google'])
    expect([off('%벡터').rows, off('%벡터').say]).toEqual([[], '이 판에는 우리 문서 찾기가 없다'])
  })
})
