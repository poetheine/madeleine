// 작가가 고를 것을 읽는 길 (이슈 #212 걸음 1, docs/spec/spec-book-choices.md 2 · 3절, docs/security/security-book-dashboard.md BD16 ~ BD19 · BD23). 자료는 모두 지어낸 것
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LIMITS, parseDashboard, UNSEEN } from '../api/dashboard'
import { UNSEEN as UNSEEN_SCREEN } from '../src/entities/dashboard'
import { okOf, sample, sweep, world } from './dashboard-world'

afterEach(() => {
  sweep()
  vi.restoreAllMocks()
})
const w = () => world()
const raw = (): any => JSON.parse(readFileSync(join(w().dir, 'wind-map/desk/choices.json'), 'utf8'))
/** 예시의 고를 것만 고쳐 읽는다. 차례: 0 = Q5 정함 · 1 = Q9 · 2 = Q10 숨김 · 3 = Q8 · 4 = Q7 */
const tweak = (edit: (choices: any[], d: any) => void) => {
  const d = raw()
  edit(d.choices, d)
  return okOf(parseDashboard(JSON.stringify(d))).choices
}
const at = (edit: (choices: any[], d: any) => void) => {
  const c = tweak(edit)
  return c.state === 'bad' ? `${c.why} ${c.at}` : c.state
}
const many = (n: number, one: (i: number) => unknown) => Array.from({ length: n }, (_, i) => one(i))

describe('예시와 칸의 뜻', () => {
  it('책 폴더의 예시가 읽힌다. 칸이 없거나 null이면 없음, 빈 배열은 0개', () => {
    const c = okOf(w().read('wind-map', 'desk/choices.json')).choices
    if (c.state !== 'ok') throw new Error(JSON.stringify(c))
    expect(c.rows.map((r) => [r.id, r.hidden, r.state])).toEqual([['Q5', false, 'settled'], ['Q9', false, 'held'], ['Q10', true, 'waiting'], ['Q8', false, 'waiting'], ['Q7', false, 'waiting']])
    expect(c.rows[1]).toEqual({ hidden: false, id: 'Q9', title: '물결 그림을 넣을까', posts: [], state: 'held', why: '', options: [{ key: 'A', label: '넣는다' }, { key: 'B', label: '넣지 않는다' }], pick: null, pickWhy: '', must: false, answer: null })
    expect(c.leftover).toEqual([])
    expect(tweak((_, d) => delete d.choices)).toEqual({ state: 'none' })
    expect(tweak((_, d) => (d.choices = null))).toEqual({ state: 'none' })
    expect(tweak((_, d) => (d.choices = []))).toEqual({ state: 'ok', rows: [], leftover: [] })
  })
  it('postNotes · readPosts는 아직 읽지도 싣지도 않는다', () => {
    const d = { ...raw(), postNotes: [{ text: 'PLANTED' }], readPosts: 'PLANTED' }
    const got = okOf(parseDashboard(JSON.stringify(d)))
    expect([JSON.stringify(got).includes('PLANTED'), 'postNotes' in got, 'readPosts' in got]).toEqual([false, false, false])
  })
})

describe('복사되는 칸은 고치지 않고 거절한다 (BD16)', () => {
  it('쪽의 글: @ · 줄바꿈 · 안 보이는 글자가 하나라도 있으면 틀림', () => {
    for (const code of [0x40, 0x0a, 0x0d, 0x09, 0x1b, 0x202e, 0x200b, 0xe0041, 0x2028, 0x2029, 0x3164, 0x2800, 0xfe0f, 0xe0100, 0xad, 0xfeff, 0xe000])
      expect([code.toString(16), at((c) => (c[4].options[1].label = `옮긴${String.fromCodePoint(code)}다`))]).toEqual([code.toString(16), 'shape choices[4].options[1].label'])
    expect(at((c) => (c[4].options[1].label = `옮긴\ud800다`))).toBe('shape choices[4].options[1].label') // 짝 없는 반쪽 글자
    for (const v of ['', '   ', '\u3000', null, 5, ['가']]) expect([v, at((c) => (c[4].options[0].label = v))]).toEqual([v, 'shape choices[4].options[0].label'])
    expect(at((c) => (c[4].options[0].label = '12 → 15, "그대로" 둔다 (둘째 장) — 끝.'))).toBe('ok')
  })
  it('두 쪽의 안 보이는 글자 식이 같다', () => expect(String(UNSEEN_SCREEN)).toBe(String(UNSEEN)))
  it('id · key의 꼴과 겹침, 없는 pick', () => {
    for (const v of ['', '-Q', 'Q 7', 'Q7\n', '큐7', 'Q'.repeat(25), 7, null]) expect([v, at((c) => (c[4].id = v))]).toEqual([v, 'shape choices[4].id'])
    expect(at((c) => (c[4].id = 'Q'.repeat(24)))).toBe('ok')
    expect(at((c) => (c[4].id = 'Q5'))).toBe('shape choices[4].id')
    expect(at((c) => (c[2].id = 'Q5'))).toBe('shape choices[2].id') // 숨긴 것과도 겹치지 않는다
    for (const v of ['', '가 ', '가)', '가'.normalize('NFD'), '가'.repeat(9), 1, null]) expect([v, at((c) => (c[4].options[0].key = v))]).toEqual([v, 'shape choices[4].options[0].key'])
    expect(at((c) => (c[4].options[2].key = '가'))).toBe('shape choices[4].options[2].key')
    for (const v of ['라', '', 1, ['가']]) expect([v, at((c) => (c[4].pick = v))]).toEqual([v, 'shape choices[4].pick'])
  })
})

describe('꼴과 한도 (BD18)', () => {
  it('한도는 되고 하나 더는 틀림', () => {
    const cases: [number, string, (c: any[], n: number, d: any) => void][] = [
      [LIMITS.choices, 'choices', (_, n, d) => (d.choices = many(n, (i) => ({ id: `Q${i}`, title: '물음', state: 'waiting', hidden: true })))],
      [LIMITS.options, 'choices[4].options', (c, n) => ((c[4].options = many(n, (i) => ({ key: `k${i}`, label: '쪽' }))), (c[4].pick = null))],
      [LIMITS.choicePosts, 'choices[4].posts', (c, n) => (c[4].posts = many(n, (i) => ({ post: i + 1, key: null })))],
      [LIMITS.label, 'choices[4].options[0].label', (c, n) => (c[4].options[0].label = '가'.repeat(n))],
      ...(['title', 'why', 'pickWhy'] as const).map((k): [number, string, (c: any[], n: number) => void] => [LIMITS.text, `choices[4].${k}`, (c, n) => (c[4][k] = '가'.repeat(n))]),
      [LIMITS.text, 'choices[0].answer.label', (c, n) => (c[0].answer.label = '가'.repeat(n))],
    ]
    expect([LIMITS.choices, LIMITS.options, LIMITS.choicePosts, LIMITS.label, LIMITS.text]).toEqual([200, 12, 200, 200, 500])
    for (const [max, where, set] of cases) expect([where, at((c, d) => set(c, max, d)), at((c, d) => set(c, max + 1, d))]).toEqual([where, 'ok', `many ${where}`])
  })
  it('꼭 있어야 하는 칸과 낱말', () => {
    const wrong: [string, (c: any[], d: any) => void][] = [
      ['choices', (_, d) => (d.choices = {})],
      ['choices[1]', (c) => (c[1] = 'Q9')],
      ['choices[4].title', (c) => delete c[4].title],
      ['choices[4].must', (c) => delete c[4].must],
      ['choices[4].must', (c) => (c[4].must = 'true')],
      ['choices[4].state', (c) => (c[4].state = 'done')],
      ['choices[4].state', (c) => delete c[4].state],
      ['choices[4].options', (c) => delete c[4].options],
      ['choices[4].options', (c) => ((c[4].options = []), (c[4].pick = null))],
      ['choices[4].posts[1]', (c) => (c[4].posts[1] = { post: null, key: null })],
      ['choices[4].posts[1]', (c) => (c[4].posts[1] = {})],
      ['choices[4].posts[0].post', (c) => (c[4].posts[0].post = 0)],
      ['choices[4].posts[0].key', (c) => (c[4].posts[0].key = 12)],
      ['choices[0].answer', (c) => (c[0].answer = '나')],
      ['choices[0].answer.label', (c) => delete c[0].answer.label],
      ['choices[0].answer.key', (c) => (c[0].answer.key = '나 나')],
      ...['2026-2-3', '2026-02-30', '2026-12-20T00:00:00Z', '', 20261220].map((v): [string, (c: any[]) => void] => ['choices[0].answer.date', (c) => (c[0].answer.date = v)]),
    ]
    for (const [where, edit] of wrong) expect(at(edit)).toBe(`shape ${where}`)
    for (const v of ['', '   ', '\u3000']) {
      expect([v, at((c) => (c[4].title = v)), at((c) => (c[2].title = v))]).toEqual([v, 'shape choices[4].title', 'shape choices[2].title']) // 숨긴 것도
      expect([v, at((c) => (c[0].answer.label = v))]).toEqual([v, 'shape choices[0].answer.label'])
    }
    expect(at((_, d) => (d.posts[0].title = ''))).toBe('ok') // 앞부터 있던 칸은 그대로
    // 답한 쪽은 지금의 쪽에 없어도 되고, 쪽에 없는 답이면 null이다
    for (const key of ['라', null]) expect(at((c) => (c[0].answer.key = key))).toBe('ok')
    expect(at((c) => (c[0].answer.date = null))).toBe('ok')
  })
})

describe('저마다 따로 선다 (BD17)', () => {
  it('고를 것이 틀려도 나머지 답은 앞과 같고, 심은 값은 답과 터미널에 없다', () => {
    const said = (['log', 'warn', 'error', 'info'] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => undefined))
    const { choices: none, ...before } = okOf(parseDashboard(JSON.stringify(sample())))
    expect(none).toEqual({ state: 'none' })
    for (const [choices, where] of [['PLANTED', 'choices'], [[{ id: 'PLANTED!', title: 'PLANTED' }], 'choices[0].id'], [[{ id: 'Q1', title: 'PLANTED', state: 'PLANTED' }], 'choices[0].state']] as const) {
      const { choices: got, ...rest } = okOf(parseDashboard(JSON.stringify({ ...sample(), choices })))
      expect([got, JSON.stringify(rest) === JSON.stringify(before)]).toEqual([{ state: 'bad', why: 'shape', at: where }, true])
    }
    expect(said.flatMap((s) => s.mock.calls)).toEqual([])
  })
  it('앞부터 있던 칸이 틀리면 전처럼 전체가 틀림', () => {
    const d = raw()
    d.posts[0].title = 5
    expect(parseDashboard(JSON.stringify(d))).toEqual({ state: 'bad', why: 'shape', at: 'posts[0].title' })
  })
})

describe('숨긴 것은 API가 한 번 더 거른다 (BD19 · BD23)', () => {
  it('허락한 칸만 싣고, 남은 글이 있던 자리만 알린다', () => {
    const extra = { why: 'PLANTED', options: 'PLANTED', pick: 'PLANTED', pickWhy: ['PLANTED'], answer: { label: 'PLANTED' }, must: 'PLANTED', note: 'PLANTED', PLANTED: 1 }
    const got = tweak((c) => Object.assign(c[2], extra))
    if (got.state !== 'ok') throw new Error(JSON.stringify(got))
    expect(got.rows[2]).toEqual({ hidden: true, id: 'Q10', title: '다시 볼 대목', posts: [{ post: 15, key: 'letter-15' }], state: 'waiting' })
    expect(got.leftover).toEqual(['choices[2]'])
    expect(JSON.stringify(got)).not.toContain('PLANTED')
    const left = (edit: (c: any[]) => void) => {
      const a = tweak(edit)
      return a.state === 'ok' && a.leftover
    }
    expect(left((c) => (c[2].must = false))).toEqual(['choices[2]']) // 글이 아닌 값도 남은 것이다
    expect(left((c) => (c[2].posts[0].memo = 'PLANTED'))).toEqual(['choices[2]'])
    expect(left((c) => (c[2].why = null))).toEqual([])
  })
  it('hidden은 참 · 거짓 · 없음만', () => {
    for (const v of ['true', 1, 0, '', []]) expect([v, at((c) => (c[2].hidden = v))]).toEqual([v, 'shape choices[2].hidden'])
    for (const v of [false, null]) expect(at((c) => (c[4].hidden = v))).toBe('ok')
  })
})
