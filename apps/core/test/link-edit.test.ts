// 고치기 폼의 링크 고치기 계획 시험 (docs/plan/plan-ceo-keyword-board.md 20-4). 돌리는 길은 related.test.ts 머리 글과 같다
// 주소 · 이름은 목업이다
import { cascaded, linksOf, planSave, planSize, planSummary, problemsOf, sharedWith, urlProblem, type LinkTables } from '../src/entities/keyword/model/link-edit'
import type { KeywordLink, Link } from '../src/entities/keyword/model/types'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (v: unknown) => { toBe: (x: unknown) => void; toEqual: (x: unknown) => void }

const link = (id: number, url: string, label = ''): Link => ({ id, url, label, origin: 'hand', fetchedAt: null })
const kl = (id: number, keywordId: number, linkId: number, role: KeywordLink['role'], position = 0, under: number | null = null): KeywordLink => ({ id, keywordId, linkId, role, under, position })

// 키워드 1: 홈(줄 10) 아래 내비 둘(12 · 13) · 저장한 링크(11, 키워드 2 · 3도 씀 — 3은 휴지통). 키워드 2: 저장한 링크(20)
const t: LinkTables = {
  links: [link(1, 'https://example.com/', 'Example'), link(2, 'https://example.org/a', 'A'), link(3, 'https://example.com/docs'), link(4, 'https://example.com/blog')],
  keywordLinks: [kl(10, 1, 1, 'home'), kl(11, 1, 2, 'saved'), kl(12, 1, 3, 'nav', 0, 10), kl(13, 1, 4, 'nav', 1, 10), kl(20, 2, 2, 'saved'), kl(30, 3, 2, 'repo')],
}
const live = new Set([1, 2]) // 키워드 3은 휴지통

describe('sharedWith — 다른 살아 있는 키워드 수', () => {
  it('휴지통 키워드는 세지 않는다', () => {
    expect(sharedWith(t, 2, 1, live)).toBe(1)
    expect(sharedWith(t, 2, 1, new Set([1, 2, 3]))).toBe(2)
    expect(sharedWith(t, 1, 1, live)).toBe(0)
  })
})

describe('cascaded — 홈페이지와 함께 떼질 내비게이션', () => {
  it('고친 것이 없으면 없다', () => expect([...cascaded(t, 1, {})]).toEqual([]))
  it('홈을 떼면 아래 내비 둘', () => expect([...cascaded(t, 1, { 10: { detach: true } })].sort()).toEqual([12, 13]))
  it('홈을 다른 역할로 바꿔도', () => expect([...cascaded(t, 1, { 10: { role: 'repo' } })].sort()).toEqual([12, 13]))
  it('홈 그대로 이름만 고치면 없다', () => expect([...cascaded(t, 1, { 10: { label: 'X', role: 'home' } })]).toEqual([]))
  it('저장한 링크를 떼는 것은 내비와 상관없다', () => expect([...cascaded(t, 1, { 11: { detach: true } })]).toEqual([]))
})

describe('planSave', () => {
  it('바뀐 것 없음 → 빈 계획', () => {
    const p = planSave(t, 1, { 11: { label: 'A', url: 'https://example.org/a ' } }, [])
    expect(planSize(p)).toBe(0)
  })
  it('이름 · 주소 고침은 링크 줄 PATCH 하나로 (앞뒤 빈칸 지움)', () => {
    const p = planSave(t, 1, { 11: { label: ' B ', url: 'https://example.org/b' } }, [])
    expect(p.linkPatches).toEqual([{ linkId: 2, patch: { label: 'B', url: 'https://example.org/b' } }])
  })
  it('떼기는 그 줄 하나 — 고친 칸은 보내지 않는다', () => {
    const p = planSave(t, 1, { 11: { detach: true, label: 'Z' } }, [])
    expect(p.detaches).toEqual([11])
    expect(p.linkPatches).toEqual([])
  })
  it('홈 떼기: 내비는 서버가 함께 떼므로 따로 보내지 않는다 (내비를 고친 것도 뺌)', () => {
    const p = planSave(t, 1, { 10: { detach: true }, 12: { label: '문서' }, 13: { detach: true } }, [])
    expect(p.detaches).toEqual([10])
    expect(p.linkPatches).toEqual([])
    expect(planSummary(p, cascaded(t, 1, { 10: { detach: true } }).size)).toBe('뗌 3 (내비게이션 2 함께)')
  })
  it('역할 바꾸기 · 내비 역할은 바꾸지 않음', () => {
    const p = planSave(t, 1, { 11: { role: 'repo' }, 12: { role: 'home' } }, [])
    expect(p.roleChanges).toEqual([{ klId: 11, role: 'repo' }])
  })
  it('다른 키워드의 줄은 보지 않는다', () => {
    const p = planSave(t, 1, { 20: { detach: true } }, [])
    expect(planSize(p)).toBe(0)
  })
  it('붙일 내비게이션은 홈이 남을 때만', () => {
    const pend = [
      { key: 1, url: 'https://example.com/about', label: '', role: 'nav' as const, under: 10 },
      { key: 2, url: 'https://example.net/', label: '', role: 'saved' as const },
    ]
    expect(planSave(t, 1, {}, pend).attaches.map((a) => a.key)).toEqual([1, 2])
    expect(planSave(t, 1, { 10: { role: 'saved' } }, pend).attaches.map((a) => a.key)).toEqual([2])
  })
})

describe('주소 검사', () => {
  // #75: 서버와 같은 판정 함수의 까닭 글 (주소 글은 싣지 않는다). 앱 링크 사례 표는 app-links.test.ts
  it('http · https · 허용한 앱 링크만', () => {
    expect(urlProblem('https://example.com')).toBe(null)
    expect(urlProblem('obsidian://open?vault=mock-vault&file=Home')).toBe(null)
    expect(urlProblem('  ')).toBe('주소는 비울 수 없다')
    expect(urlProblem('javascript:alert(1)')).toBe('받지 않는 주소 (javascript:) — http · https · 허용한 앱 링크만')
    expect(urlProblem('example')).toBe('주소가 아니다 (http · https · 허용한 앱 링크만)')
  })
  it('뗄 줄의 주소는 보지 않는다', () => {
    expect(problemsOf(t, 1, { 11: { url: 'nope' } })).toEqual(['주소가 아니다 (http · https · 허용한 앱 링크만)'])
    expect(problemsOf(t, 1, { 11: { url: 'nope', detach: true } })).toEqual([])
    expect(problemsOf(t, 1, { 10: { detach: true }, 12: { url: '' } })).toEqual([])
  })
})

describe('linksOf — 차례 · 아래', () => {
  it('내비는 홈 줄 아래 차례대로', () => expect(linksOf(t, 1, 'nav', 10).map((x) => x.kl.id)).toEqual([12, 13]))
})
