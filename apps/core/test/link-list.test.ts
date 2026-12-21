// 링크 화면의 셈 (docs/plan/plan-keyword-link-ui.md 7절). 돌리는 길은 related.test.ts 머리 글과 같다. 주소 · 이름은 목업이다
import { byHost, findLinkRows, hostGroups, linkRows, looseKey, nameOf, shortPath } from '../src/entities/keyword/model/link-list'
import type { Link } from '../src/entities/keyword/model/types'
import { pageOf } from '../src/widgets/schema-views/paging'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (v: unknown) => { toBe: (x: unknown) => void; toEqual: (x: unknown) => void; toBeLessThanOrEqual: (x: number) => void }

const link = (id: number, url: string, label = ''): Link => ({ id, url, label, origin: 'hand', fetchedAt: null })

describe('shortPath — 가운데를 줄인다', () => {
  it('짧으면 그대로 (물음 · 조각까지), 첫 화면은 빈 글', () => {
    expect(shortPath('https://a.example/x/y?b=1#c', 40)).toBe('/x/y?b=1#c')
    expect(shortPath('https://a.example/', 40)).toBe('')
  })
  it('길면 앞 조각과 마지막 조각을 남긴다', () =>
    expect(shortPath('https://a.example/guide/v2/getting-started/with/many/pieces/last-page', 34)).toBe('/guide/v2/…/last-page'))
  it('물음은 개수로, 조각은 #만', () => {
    expect(shortPath(`https://a.example/search?a=1&b=2&c=${'x'.repeat(60)}`, 30)).toBe('/search ?3')
    expect(shortPath(`https://a.example/search?a=1#${'y'.repeat(60)}`, 30)).toBe('/search ?1 #')
  })
  it('마지막 조각이 길면 그 조각의 가운데를 줄인다 — 앞과 끝은 남는다', () => {
    const s = shortPath(`https://a.example/p/start-${'m'.repeat(80)}-end?x=1`, 30)
    expect(s.startsWith('/…/start')).toBe(true)
    expect(s.endsWith('-end ?1')).toBe(true)
    expect(s.length).toBeLessThanOrEqual(30)
  })
  it('어떤 주소도 정한 길이를 넘지 않는다', () => {
    const urls = [`https://a.example/${'q'.repeat(900)}?a=1`, `https://a.example/${'deep/'.repeat(50)}end`, `https://a.example/?${'a=b&'.repeat(50)}`, `글자뿐 ${'ㄱ'.repeat(200)}`, `https://a.example/%E0%A4%A/${'z'.repeat(99)}`]
    for (const u of urls) expect(shortPath(u, 44).length).toBeLessThanOrEqual(44)
  })
  it('경로 없이 물음만 길면 / 와 개수', () => expect(shortPath(`https://a.example/?q=${'x'.repeat(99)}`, 30)).toBe('/ ?1'))
})

describe('nameOf — 이름 자리', () => {
  it('이름 → 경로 끝 조각 → 호스트', () => {
    expect(nameOf(link(1, 'https://a.example/x/last/', ' 이름 '))).toBe('이름')
    expect(nameOf(link(1, 'https://a.example/x/%EA%B0%80/'))).toBe('가')
    expect(nameOf(link(1, 'https://www.a.example/'))).toBe('a.example')
    expect(nameOf(link(1, '주소 아님'))).toBe('주소 아님')
  })
})

describe('looseKey — 비슷한 주소', () => {
  const same = (a: string, b: string) => looseKey(a) === looseKey(b)
  it('프로토콜 · www · 끝 빗금 · 조각 · 꼬리표 · 물음 차례만 다르면 비슷하다', () => {
    const u = 'https://a.example/x?b=2&a=1'
    for (const v of ['http://a.example/x?b=2&a=1', 'https://www.a.example/x?b=2&a=1', 'https://a.example/x/?b=2&a=1', 'https://a.example/x?b=2&a=1#s', 'https://a.example/x?utm_source=n&b=2&a=1&fbclid=z', 'https://a.example/x?a=1&b=2'])
      expect(same(u, v)).toBe(true)
  })
  it('경로 · 남는 물음 · 포트가 다르면 다르다', () => {
    for (const v of ['https://a.example/y', 'https://a.example/x?b=2', 'https://a.example:8443/x']) expect(same('https://a.example/x', v)).toBe(false)
  })
  it('http(s)가 아니거나 주소가 아니면 글자 그대로', () => {
    expect(looseKey('javascript:alert(1)')).toBe('javascript:alert(1)')
    expect(looseKey('아무 글')).toBe('아무 글')
  })
})

describe('linkRows — 붙은 키워드 · 비슷한 주소', () => {
  it('살아 있는 키워드만, 여러 역할로 붙어도 하나', () => {
    const rows = linkRows(
      [link(1, 'https://a.example/x', 'A'), link(2, 'https://a.example/x/#s'), link(3, 'https://b.example/')],
      [{ keywordId: 7, linkId: 1 }, { keywordId: 7, linkId: 1 }, { keywordId: 9, linkId: 1 }, { keywordId: 8, linkId: 3 }],
      [{ id: 7, term: '일곱' }, { id: 8, term: '여덟' }],
    )
    expect(rows.map((r) => r.keywords.map((k) => k.term))).toEqual([['일곱'], [], ['여덟']])
    expect(rows.map((r) => r.twins.map((t) => t.id))).toEqual([[2], [1], []])
    expect(rows.map((r) => r.named)).toEqual([true, false, false])
  })
})

describe('byHost · hostGroups — 묶음과 쪽', () => {
  const rows = linkRows([link(1, 'https://b.example/2', '나'), link(2, 'https://a.example/1', '다'), link(3, 'https://b.example/1', '가'), link(4, 'https://www.a.example/2', '가')], [], [])
  const ids = (r: { link: Link }[]) => r.map((x) => x.link.id)
  it('호스트(www 빼고) → 이름', () => expect(ids(byHost(rows, null))).toEqual([4, 2, 3, 1]))
  it('이름을 고쳐도 자리 그대로, 새 링크는 그 호스트의 맨 앞, 호스트를 고치면 그 묶음으로', () => {
    const before = byHost(rows, null)
    const now = linkRows([link(1, 'https://b.example/2', '가가'), link(2, 'https://b.example/9', '다'), link(3, 'https://b.example/1', '하'), link(4, 'https://www.a.example/2', '가'), link(5, 'https://a.example/new', '하')], [], [])
    expect(ids(byHost(now, before))).toEqual([5, 4, 2, 3, 1])
  })
  it('묶음이 쪽 경계를 넘으면 앞 · 뒤로 이어짐', () => {
    const all = byHost(linkRows([1, 2, 3, 4, 5].map((i) => link(i, `https://${i < 2 ? 'a' : 'b'}.example/${i}`, String(i))), [], []), null)
    const show = (n: number) => hostGroups(all, pageOf(all, n, 2)).map((g) => [g.host, g.total, ids(g.rows), g.before, g.after])
    expect(show(1)).toEqual([['a.example', 1, [1], false, false], ['b.example', 4, [2], false, true]])
    expect(show(2)).toEqual([['b.example', 4, [3, 4], true, true]])
    expect(show(3)).toEqual([['b.example', 4, [5], true, false]])
    expect(hostGroups([], pageOf([], 1, 2))).toEqual([])
  })
})

describe('findLinkRows — 링크 화면의 찾기 칸 (#64)', () => {
  const rows = linkRows(
    [
      link(1, 'https://docs.example.com/guide/start', '시작 안내'),
      link(2, 'https://www.git.example.org/team/notes', ''),
      link(3, 'https://blog.example.net/post/1', '팀 글'),
      link(4, 'https://a.example/x', '아무 줄'),
    ],
    [],
    [],
  )
  const notes: Record<number, string> = { 4: '팀 회의에서 본 것', 1: '' }
  const find = (q: string) => findLinkRows(q, rows, (r) => notes[r.link.id] ?? '').map((m) => [m.row.link.id, m.via, m.rank])
  it('이름 → 주소 → 메모 차례, 한 줄은 먼저 맞은 하나로', () => expect(find('팀')).toEqual([[3, 'label', 1], [4, 'note', 1]]))
  it('주소는 앞의 www. 를 빼고 호스트 + 경로로', () => {
    expect(find('team')).toEqual([[2, 'url', 2]])
    expect(find('git.example')).toEqual([[2, 'url', 1]])
    expect(find('guide/start')).toEqual([[1, 'url', 2]])
  })
  it('대소문자 · 전각 · 빈칸은 같게, 빈 말은 없음', () => {
    expect(find('DOCS')).toEqual([[1, 'url', 1]])
    expect(find('   ')).toEqual([])
  })
  it('한 글자는 같음 · 앞이 같음만 (들어 있음은 두 글자부터)', () => {
    expect(find('x')).toEqual([])
    expect(find('시')).toEqual([[1, 'label', 1]])
  })
  it('메모를 주지 않으면 이름 · 주소만', () => expect(findLinkRows('회의', rows).length).toBe(0))
})
