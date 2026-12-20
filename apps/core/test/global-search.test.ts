// 글로벌 검색의 세기 · 맞추기 · 보이는 범위 · 주소 시험 (docs/plan/plan-top-header.md 4절 · plan-input-assist.md 6절). 돌리는 길은 related.test.ts와 같다
// 키워드 · 주소는 목업이다
import { countTyped, settled } from '../src/entities/keyword/model/count'
import { findKeywords, findLinks, pastedAddress, safeHref, savedAt, scopeTo } from '../src/entities/keyword/model/find'
import type { Keyword, KeywordLink, Link } from '../src/entities/keyword/model/types'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (v: unknown) => { toBe: (x: unknown) => void; toEqual: (x: unknown) => void }

const kw = (id: number, term: string, more: Partial<Keyword> = {}): Keyword => ({ id, term, expansion: '', searchWith: '', aliases: [], note: '', lens: [], updatedAt: '2026-11-25T00:00:00Z', ...more })
const link = (id: number, url: string, label = ''): Link => ({ id, url, label, origin: 'hand', fetchedAt: null })
const on = (keywordId: number, linkId: number): KeywordLink => ({ id: keywordId * 100 + linkId, keywordId, linkId, role: 'saved', under: null, position: 0 })
const count = (s: string, composing = false) => countTyped(settled(s, composing))

describe('글자 세기', () => {
  it('기획안 6절 표', () => {
    expect(count('P')).toBe(1)
    expect(count('ㄷ', true)).toBe(0)
    expect(count('벡ㅌ', true)).toBe(1)
    expect(count('벡터', true)).toBe(2)
    expect(count('dm')).toBe(2)
    expect(count('임')).toBe(1)
  })
  it('낱자모는 어디에 있든 0, 빈칸 0, 그림 글자 1', () => {
    expect(count('ㅋㅋㅋ')).toBe(0)
    expect(count('ㄱㅏ')).toBe(0)
    expect(count('ㄱ벡ㅌ')).toBe(1)
    expect(count(' 벡 \t터 ')).toBe(2)
    expect(count('🙂')).toBe(1)
    expect(count('ﾡ')).toBe(0)
  })
  it('풀어 쓴 한글(NFD)도 음절로', () => expect(count('벡터'.normalize('NFD'))).toBe(2))
  it('조합 중인 끝 글자는 낱자모일 때만 뺀다', () => {
    expect(settled('벡ㅌ', true)).toBe('벡')
    expect(settled('벡터', true)).toBe('벡터')
    expect(settled('벡ㅌ', false)).toBe('벡ㅌ')
  })
})

describe('키워드 맞추기', () => {
  const list = [kw(1, '벡터 검색'), kw(2, 'R', { aliases: ['알'] }), kw(3, 'RAG', { expansion: 'Retrieval' }), kw(4, '뇌'), kw(5, '뇌파', { note: '비밀메모' })]
  const ids = (q: string) => findKeywords(q, list).map((m) => m.keyword.id)
  it('모자라면 똑같은 키워드만', () => {
    expect(ids('r')).toEqual([2])
    expect(ids('뇌')).toEqual([4])
    expect(ids('알')).toEqual([2])
    expect(ids('벡')).toEqual([])
    expect(ids('')).toEqual([])
  })
  it('2자부터 들어 있음까지, 변형 · 풀어 쓴 말도', () => {
    expect(ids('검색')).toEqual([1])
    expect(ids('ra')).toEqual([3])
    expect(ids('retr')).toEqual([3])
  })
  it('메모 칸은 찾지 않는다', () => expect(ids('비밀메모')).toEqual([]))
})

describe('보이는 범위 (lens)', () => {
  const t = {
    keywords: [kw(1, '모두'), kw(2, '시이오', { lens: ['ceo'] }), kw(3, '작가', { lens: ['writer', 'ceo'] })],
    links: [link(1, 'https://a.example/'), link(2, 'https://b.example/'), link(3, 'https://c.example/'), link(4, 'https://d.example/'), link(5, 'javascript:alert(1)'), link(6, 'https://e.example/')],
    keywordLinks: [on(1, 1), on(2, 2), on(2, 3), on(3, 3), on(99, 6)],
  }
  const see = (p: string) => {
    const s = scopeTo(t, p)
    return [s.keywords.map((k) => k.id), s.links.map((l) => l.link.id), s.links.map((l) => l.keywords.map((k) => k.id))]
  }
  it('lens가 비면 모두, 있으면 그 페르소나만. 링크는 붙은 키워드를 따른다', () => {
    expect(see('writer')).toEqual([[1, 3], [1, 3, 4], [[1], [3], []]])
    expect(see('parent')).toEqual([[1], [1, 4], [[1], []]])
    expect(see('ceo')).toEqual([[1, 2, 3], [1, 2, 3, 4], [[1], [2], [2, 3], []]])
  })
})

describe('링크 맞추기', () => {
  const { links } = scopeTo(
    { keywords: [kw(1, '전문 검색')], links: [link(1, 'https://www.docs.example.com/fts', '안내'), link(2, 'https://x.example.org/a', '전문 검색 글'), link(3, 'https://x.example.org/b')], keywordLinks: [on(1, 1)] },
    'ceo',
  )
  const hit = (q: string) => findLinks(q, links).map((m) => `${m.found.link.id}${m.via}`)
  it('이름 → 주소 → 붙은 키워드 차례', () => expect(hit('전문')).toEqual(['2label', '1keyword']))
  it('주소는 앞의 http:// · www. 를 빼고', () => {
    expect(hit('docs.ex')).toEqual(['1url'])
    expect(hit('https')).toEqual([])
    expect(hit('FTS')).toEqual(['1url'])
  })
  it('한 글자는 찾지 않는다', () => expect(hit('안')).toEqual([]))
})

// #72 (spec-top-header.md 7-2절): 붙은 키워드는 이름 + 변형으로 링크까지 닿는다. 풀어 쓴 말은 닿지 않는다
describe('키워드 변형으로 링크 맞추기', () => {
  const t = {
    keywords: [
      kw(1, 'Brunch', { aliases: ['브런치'], expansion: '글쓰기 플랫폼' }),
      kw(2, '숨은 말', { aliases: ['숨김변형'], lens: ['parent'] }),
      kw(3, '브런치 카페'),
    ],
    links: [link(1, 'https://b.example/'), link(2, 'https://hidden.example/'), link(3, 'https://cafe.example/')],
    keywordLinks: [on(1, 1), on(2, 2), on(3, 3), on(1, 3)],
  }
  const found = (q: string, persona = 'writer') => findLinks(q, scopeTo(t, persona).links).map((m) => `${m.found.link.id}${m.keyVia}:${m.matched}:${m.rank}`)
  it('(가) 변형 「브런치」로 키워드 Brunch에 붙은 링크가 걸린다', () => expect(found('브런치')).toEqual(['1alias:브런치:0', '3alias:브런치:0']))
  it('같은 세기면 이름이 이긴다, 더 센 맞음이 먼저', () => {
    // 링크 3: Brunch의 변형 「브런치」(같음 0) · 「브런치 카페」 이름(앞이 같음 1) → 변형 같음. 「브런치 카」면 이름만 맞는다
    expect(found('브런치 카')).toEqual(['3term:브런치 카페:1'])
    expect(found('brunch')).toEqual(['1term:Brunch:0', '3term:Brunch:0'])
    // 같은 세기(같음 0)의 변형과 이름이 한 링크에 → 이름. 키워드가 먼저 붙은 차례와 상관없이
    const tie = scopeTo({ keywords: [kw(1, 'Brunch', { aliases: ['브런치'] }), kw(4, '브런치')], links: [link(9, 'https://tie.example/')], keywordLinks: [on(1, 9), on(4, 9)] }, 'writer').links
    expect(findLinks('브런치', tie).map((m) => `${m.keyword?.id}${m.keyVia}`)).toEqual(['4term'])
  })
  it('풀어 쓴 말은 링크에 닿지 않는다', () => expect(found('글쓰기 플랫폼')).toEqual([]))
  it('(나) 지금 페르소나의 lens 밖 키워드에만 붙은 링크는 변형으로 쳐도 숨는다', () => {
    expect(found('숨김변형')).toEqual([])
    expect(found('숨김변형', 'parent')).toEqual(['2alias:숨김변형:0'])
  })
})

describe('주소', () => {
  it('http · https만 연다', () => {
    expect(safeHref('https://a.example/x')).toBe('https://a.example/x')
    expect(safeHref(' HTTP://A.example ')).toBe('http://a.example/')
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'file:///etc/hosts', '/ceo', 'a.example', '']) expect(safeHref(bad)).toBe(null)
  })
  it('붙여 넣은 주소는 http(s) 한 덩이일 때만', () => {
    expect(pastedAddress(' https://a.example/b?c=1 ')).toBe('https://a.example/b?c=1')
    expect(pastedAddress('https://a.example 글')).toBe(null)
    expect(pastedAddress('https://')).toBe(null)
    expect(pastedAddress('javascript:alert(1)//https://a.example')).toBe(null)
  })
  it('같은 주소 먼저 (끝의 / 같게), 그 주소로 시작하는 것은 뒤', () => {
    const { links } = scopeTo({ keywords: [], links: [link(1, 'https://a.example/b/c'), link(2, 'https://a.example/b/'), link(3, 'https://z.example/')], keywordLinks: [] }, 'ceo')
    const at = (u: string) => savedAt(u, links).map((x) => `${x.found.link.id}${x.same ? '같음' : ''}`)
    expect(at('https://a.example/b')).toEqual(['2같음', '1'])
    expect(at('https://q.example/')).toEqual([])
  })
})
