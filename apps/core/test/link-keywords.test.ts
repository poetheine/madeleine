// 링크 쪽에서 키워드 붙이기 · 떼기의 셈 (docs/plan/plan-keyword-link-ui.md 맨 끝 절, #64). 돌리는 길은 related.test.ts 머리 글과 같다
// 주소 · 낱말은 목업이다
import { attachChoices, attachedTo, attachProblem } from '../src/entities/keyword/model/link-keywords'
import type { Keyword, KeywordLink } from '../src/entities/keyword/model/types'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (v: unknown) => { toBe: (x: unknown) => void; toEqual: (x: unknown) => void }

const kw = (id: number, term: string, more: Partial<Keyword> = {}): Keyword => ({ id, term, expansion: '', searchWith: '', aliases: [], note: '', lens: [], updatedAt: '', ...more })
const kl = (id: number, keywordId: number, linkId: number, role: KeywordLink['role']): KeywordLink => ({ id, keywordId, linkId, role, under: null, position: 0 })

const keywords = [kw(1, 'MCK', { expansion: 'Mock Concept Kit', aliases: ['목업꾸러미'] }), kw(2, 'MCK2'), kw(3, '가나다')]

describe('attachedTo — 이 링크에 붙은 키워드', () => {
  it('여러 역할로 붙어도 하나, 뗄 줄은 저장한 링크의 id', () =>
    expect(attachedTo(7, [kl(10, 1, 7, 'home'), kl(11, 1, 7, 'saved'), kl(12, 1, 7, 'nav')], keywords)).toEqual([{ id: 1, term: 'MCK', saved: 11, others: ['home', 'nav'] }]))
  it('저장한 링크가 아니면 뗄 것이 없다', () => expect(attachedTo(7, [kl(10, 1, 7, 'repo')], keywords)).toEqual([{ id: 1, term: 'MCK', saved: null, others: ['repo'] }]))
  it('다른 링크의 줄 · 휴지통의 키워드는 빠진다, 차례는 들어온 대로', () =>
    expect(attachedTo(7, [kl(10, 3, 7, 'saved'), kl(11, 1, 8, 'saved'), kl(12, 99, 7, 'saved'), kl(13, 2, 7, 'saved')], keywords).map((a) => [a.id, a.saved])).toEqual([
      [3, 10],
      [2, 13],
    ]))
})

describe('attachChoices — 치면 걸러지는 목록', () => {
  const on = attachedTo(7, [kl(10, 1, 7, 'home')], keywords)
  const found = (q: string) => attachChoices(q, keywords, on).map((c) => [c.keyword.id, c.via, !!c.on])
  it('빈 칸이면 없다', () => expect(found('  ')).toEqual([]))
  it('이미 붙은 것도 제자리(같음이 맨 위)에 표시와 함께 남는다', () =>
    expect(found('mck')).toEqual([
      [1, 'term', true],
      [2, 'term', false],
    ]))
  it('풀어 쓴 말 · 변형으로도', () => {
    expect(found('concept')).toEqual([[1, 'expansion', true]])
    expect(found('목업꾸')).toEqual([[1, 'alias', true]])
  })
  it('맞는 것 없음', () => expect(found('없는말')).toEqual([]))
})

describe('attachProblem — 이 링크의 주소로 붙일 수 있나', () => {
  it('웹 주소는 된다', () => expect(attachProblem({ url: 'https://mock.example/a?b=1#c' })).toBe(null))
  it('막힌 주소는 까닭', () => expect(typeof attachProblem({ url: 'javascript:alert(1)' })).toBe('string'))
  it('앱 링크는 다시 짠 글 그대로일 때만 — 아니면 서버가 새 링크를 만든다', () => {
    expect(attachProblem({ url: 'obsidian://open?vault=Mock&file=Note' })).toBe(null)
    expect(typeof attachProblem({ url: 'obsidian://open?file=Note&vault=Mock' })).toBe('string')
  })
  it('앞뒤 빈칸이 남은 옛 줄도 열지 않는다', () => expect(typeof attachProblem({ url: ' https://mock.example/a' })).toBe('string'))
})
