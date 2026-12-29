// 이야기와 영상을 나란히 보는 모듈의 셈 (이슈 #117, docs/plan/plan-gliam-works.md 7절): 대본의 표에서 초 읽기 · 지금 보일 순간과 판 · 작품의 자료를 모듈의 모양으로. 대본은 지어낸 것
import { describe, expect, it } from 'vitest'
import type { OpenWork } from '../src/entities/work'
import { momentsOf, takesOf } from '../src/pages/works/model/moments'
import { lookAt, type Moment, type Take } from '../src/widgets/story-film'
import { fits, MOST, nextStart, partsOf, rowsAt, spansOf, type Timed } from '../src/widgets/story-film/model/script'

const SCRIPT = `# 지어낸 대본

앞의 글이다.

## 목소리

| 때 | 말 | 화면 |
|---|---|---|
| 0.4 ~ 2.0 | 첫 말 | 층계 \\| 난간 |
| **2.5** | 한 순간 | |
| 3.0 ~ 6.0 (90 ~ 180) | 겹친 말 | 배 |
| 5.0 ~ 7.0 · 9.0 ~ 9.5 | 두 번 나온다 | |
| 끝 | 초가 없다 | |

뒤의 글.

| 때 | 할 일 |
|---|---|
| 아침 | 숫자가 아니다 |
| 저녁 | 역시 |

\`\`\`
# 제목이 아니다
| 초 | 말 |
|---|---|
| 1.0 | 코드 |
\`\`\`
`
const tableIn = (text: string): Timed => partsOf(text).flatMap((p) => (p.kind === 'table' ? [p.table] : []))[0]

describe('대본의 표에서 초를 읽는다', () => {
  it('초의 꼴', () => {
    expect(spansOf('0.4 ~ 5.6')).toEqual([[0.4, 5.6]])
    expect(spansOf('0-3')).toEqual([[0, 3]])
    expect(spansOf('`1.6`')).toEqual([[1.6, null]])
    expect(spansOf('0.0 ~ 12.0 (0 ~ 359)')).toEqual([[0, 12]])
    expect(spansOf('0.0 ~ 4.2 · 27.0 ~ 30.0')).toEqual([[0, 4.2], [27, 30]])
    for (const none of ['', '끝', '약 3초', '5 ~ 2']) expect([none, spansOf(none)]).toEqual([none, []])
  })
  it('제목과 초가 적힌 표에서 끊고, 나머지 글은 한 글자도 바뀌지 않는다', () => {
    const parts = partsOf(SCRIPT)
    expect(parts.map((p) => (p.kind === 'table' ? `표 ${p.table.title}` : p.heading))).toEqual(['지어낸 대본', '목소리', '표 목소리', null])
    const rest = parts.at(-1)!
    expect(rest.kind === 'text' && [rest.text.includes('| 아침 | 숫자가 아니다 |'), rest.text.includes('# 제목이 아니다'), rest.text.includes('| 1.0 | 코드 |')]).toEqual([true, true, true])
    expect(partsOf('표가 없는 글\n둘째 줄')).toEqual([{ kind: 'text', heading: null, text: '표가 없는 글\n둘째 줄' }])
    expect(partsOf('')).toEqual([])
  })
  it('표의 줄: 때를 뺀 칸을 이름과 함께, 초를 읽지 못한 줄도 남는다', () => {
    const t = tableIn(SCRIPT)
    expect([t.rows.length, t.end, t.rows[0].cells, t.rows[1].when, t.rows[4].spans]).toEqual([5, 9.5, [{ name: '말', text: '첫 말' }, { name: '화면', text: '층계 | 난간' }], '2.5', []])
  })
  it('지금 나오는 줄 · 다음 줄 · 영상과 맞는가', () => {
    const t = tableIn(SCRIPT)
    expect([0, 0.4, 2.2, 2.7, 3, 5.5, 8, 9.2, 20].map((s) => rowsAt(t, s))).toEqual([[], [0], [], [1], [2], [2, 3], [], [3], []])
    expect([nextStart(t, 0), nextStart(t, 7.5), nextStart(t, 9.2)]).toEqual([0.4, 9, null])
    expect([fits(t, 9), fits(t, 8.9)]).toEqual([true, false])
  })
})

describe('W5 · 긴 글이 화면을 멈추지 않는다 (GW17)', () => {
  const MB = 1024 * 1024
  const HEAD = '| 초 | 말 |\n|---|---|\n'
  const rows = (n: number) => HEAD + '| 1.0 | 말 |\n'.repeat(n)
  // 덜 바쁜 때의 값을 본다: 셋 가운데 가장 빠른 것
  const quick = (text: string) => {
    const took = [0, 0, 0].map(() => {
      const from = performance.now()
      for (const p of partsOf(text)) if (p.kind === 'table') rowsAt(p.table, 1)
      return performance.now() - from
    })
    return Math.min(...took)
  }
  // 앞의 둘과 줄 10,000은 지킬 것이 정한 300ms. 나머지는 바쁜 PC에서도 흔들리지 않게 넉넉히 — 고치기 전에는 11초이거나 던졌다
  const LONG: [string, string, number?][] = [
    ['여는 괄호 1MB인 제목', `# ${'('.repeat(MB)}`],
    ['여는 괄호 1MB인 때의 칸', `${HEAD}| 1.0 ${'('.repeat(MB)} | 말 |`],
    ['여는 괄호 1MB인 칸 이름', `| 초 | ${'('.repeat(MB)} |\n|---|---|\n| 1.0 | 말 |`],
    ['줄 10,000인 표', rows(10_000)],
    ['초가 아닌 줄 340,000', `| 가 |\n|---|\n${'|a\n'.repeat(340_000)}`, 3000],
    ['칸 120,000인 표', `| 초 |${' a |'.repeat(120_000)}\n|---|\n${'| 1 | 말 |\n'.repeat(1000)}`, 3000],
    ['초 500,000인 칸', `${HEAD}| ${'1·'.repeat(500_000)} | 말 |`, 3000],
  ]
  for (const [what, text, limit = 300] of LONG) it(what, () => expect(quick(text)).toBeLessThan(limit), 20_000)
  it('한도까지는 초를 읽고, 넘는 표는 글로만. 글은 한 글자도 잃지 않는다', () => {
    const kinds = (text: string) => partsOf(text).map((p) => p.kind)
    expect([kinds(rows(MOST)), kinds(rows(MOST + 1)), kinds(`${rows(600)}\n${rows(600)}`)]).toEqual([['table'], ['text'], ['table', 'text']])
    const long = rows(MOST + 1)
    expect(partsOf(long)).toEqual([{ kind: 'text', heading: null, text: long }])
    const many = '# 제목\n글\n'.repeat(MOST + 500)
    const parts = partsOf(many)
    expect([parts.length, parts.map((p) => (p.kind === 'text' ? p.text : '')).join('\n')]).toEqual([MOST + 1, many])
  })
  it('겹친 괄호는 안쪽만 뺀다', () => expect(spansOf('1.0 ~ 2.0 (3 (4) 5)')).toEqual([[1, 2]]))
})

describe('지금 보일 순간과 판', () => {
  const takes: Take[] = ['a', 'b', 'gone'].map((id) => ({ id, title: id, kind: 'film', fps: 30, ...(id === 'gone' && { shut: '파일 없음' }) }))
  const moments: Moment[] = [
    { id: '1', title: '첫', stories: [], builds: [{ take: 'gone' }, { take: 'a' }, { take: 'b' }] },
    { id: '2', title: '둘', stories: [], builds: [{ take: 'gone' }] },
  ]
  it('고른 판이 없거나 그 순간의 것이 아니거나 파일이 없으면 열 수 있는 첫 판', () => {
    const at = (moment: string, take?: string) => {
      const l = lookAt(moments, takes, { moment, take })
      return [l.moment.id, l.take?.id]
    }
    expect([at('1'), at('1', 'b'), at('1', 'gone'), at('1', 'x'), at('2'), at('9')]).toEqual([['1', 'a'], ['1', 'b'], ['1', 'a'], ['1', 'a'], ['2', undefined], ['1', 'a']])
  })
})

describe('작품의 자료 → 모듈의 모양', () => {
  const work: OpenWork = {
    id: 'mock', broken: false, title: '지어낸 작품', genre: '', status: null, size: {}, others: 0, skipped: 0,
    cuts: [{ title: '첫 컷', docs: ['d1'] }, { title: '둘째 컷', docs: [] }],
    takes: [
      { id: 'old', cut: 0, title: '옛 판', kind: 'film', fps: null, ask: '', file: { at: 1, size: 1 } },
      { id: 'none', cut: 0, title: '없는 판', kind: 'film', fps: 24, ask: '', file: null },
      { id: 'new', cut: 0, title: '새 판', kind: 'image', fps: null, ask: '어때?', file: { at: 2, size: 1 } },
    ],
    docs: [{ key: 'd1', title: '대본' }],
    stories: [{ key: 'd1', title: '통째' }, { key: 's1', title: '이야기' }, { key: null, title: '제목만' }],
  }
  it('순간의 이름은 1부터의 차례, 새 판이 먼저, 글은 컷의 것 다음에 작품의 것', () => {
    const moments = momentsOf(work, { d1: { text: '글' } })
    expect(moments.map((m) => [m.id, m.title, m.builds.map((b) => b.take), m.stories])).toEqual([
      ['1', '첫 컷', ['new', 'old', 'none'], [{ id: 'd1', title: '대본', text: '글' }, { id: 's1', title: '이야기', text: null }]],
      ['2', '둘째 컷', [], [{ id: 'd1', title: '대본', text: '글' }, { id: 's1', title: '이야기', text: null }]],
    ])
    expect(takesOf(work).map((t) => [t.id, t.fps, t.mark, t.shut])).toEqual([['old', 30, undefined, undefined], ['none', 24, undefined, '파일 없음'], ['new', 30, '작가 차례', undefined]])
  })
  it('컷이 없으면 이야기만으로 순간 하나, 이야기도 없으면 순간이 없다', () => {
    expect(momentsOf({ ...work, cuts: [], takes: [] }, {}).map((m) => [m.id, m.title, m.stories.length, m.builds])).toEqual([['1', '지어낸 작품', 2, []]])
    expect(momentsOf({ ...work, cuts: [], takes: [], stories: [{ key: null, title: '제목만' }] }, {})).toEqual([])
  })
})
