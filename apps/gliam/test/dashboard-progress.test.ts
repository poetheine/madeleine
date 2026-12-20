// 진척 셈 (이슈 #162 걸음 2). 책 저장소 대시보드의 progress.ts와 같은 입력에서 같은 값인지 — 아래 old는 그 규칙을 시험에 옮겨 적은 것(그 저장소를 부르지 않는다). 자료는 지어낸 것
import { describe, expect, it } from 'vitest'
import { parseDashboard } from '../api/dashboard'
import { postRows, summarize, type DashItem, type Step } from '../src/entities/dashboard'
import { okOf, sample } from './dashboard-world'

const STEPS: Step[] = ['found', 'source', 'fact', 'pick', 'fix'].map((key) => ({ key, label: key }))
type V = number | null
const item = (values: V[], over: Partial<DashItem> = {}): DashItem => ({ title: '거리', type: '숫자', posts: [1], issue: null, values, ...over })

// ── 저쪽의 규칙 그대로 ──
const avg = (l: number[]) => (l.length ? Math.round(l.reduce((a, b) => a + b, 0) / l.length) : 0)
const nums = (l: V[]) => l.filter((v): v is number => typeof v === 'number')
function old(items: DashItem[]) {
  const rows = items.map((i) => ({ ...i, p: avg(nums(i.values)) }))
  const started = (r: DashItem) => r.values.slice(1).some((v) => (v ?? 0) > 0)
  const types = [...new Set(rows.map((r) => r.type))]
  return {
    overall: avg(rows.map((r) => r.p)),
    total: rows.length,
    done: rows.filter((r) => r.p === 100).length,
    doing: rows.filter((r) => r.p < 100 && started(r)).length,
    waiting: rows.filter((r) => !started(r)).length,
    bySteps: STEPS.map((s, i) => ({ name: s.label, count: nums(rows.map((r) => r.values[i])).length, progress: avg(nums(rows.map((r) => r.values[i]))) })),
    byTypes: types.map((name) => ({ name, count: rows.filter((r) => r.type === name).length, progress: avg(rows.filter((r) => r.type === name).map((r) => r.p)) })),
  }
}
const oldCounts = (mine: DashItem[]) => ({
  fact: { done: mine.filter((i) => nums([i.values[1], i.values[2]]).every((v) => v === 100)).length, total: mine.length },
  fix: { done: mine.filter((i) => i.values[4] === 100).length, total: mine.length },
  open: mine.filter((i) => avg(nums(i.values)) < 100).length,
})

// 씨앗이 정해진 난수로 지은 거리
function made(seed: number, values: V[]) {
  let a = seed
  const next = (n: number) => (a = (a * 48271) % 2147483647) % n
  return Array.from({ length: 30 }, () => item([100, ...Array.from({ length: 4 }, () => values[next(values.length)])], { type: ['숫자', '출처', '용어'][next(3)], posts: [next(4) + 1, next(4) + 5] }))
}

describe('본뜬 셈과 같은 값', () => {
  it('규칙이 갈리지 않는 거리에서는 모두 같다 (지어낸 거리 30개 × 40벌)', () => {
    for (let seed = 1; seed <= 40; seed++) {
      // 첫 단계만 있는 거리(①)와 보는 단계가 모두 null인 거리(②)만 뺀다
      const items = made(seed, [0, 18, 50, 100, 100, null]).filter((i) => nums([i.values[1], i.values[2]]).length && i.values[4] !== null)
      const { none, ...now } = summarize(items, STEPS)
      expect([seed, none, now]).toEqual([seed, 0, old(items)])
      const posts = Array.from({ length: 8 }, (_, n) => ({ seq: n, order: '', series: '', title: '글', post: n + 1, key: null, issue: null, values: [null, null] }))
      const rows = postRows(posts, [{ key: 'fact', label: '', from: 'items', provisional: false }, { key: 'fix', label: '', from: 'items', provisional: false }], items, STEPS)
      for (const r of rows) {
        const mine = items.filter((i) => i.posts.includes(r.post!))
        const was = oldCounts(mine)
        expect([r.cells.map((c) => c?.counted ?? null), r.open]).toEqual([mine.length ? [was.fact, was.fix] : [null, null], was.open])
      }
    }
  })
})

describe('일부러 다르게 센 것', () => {
  it('첫 단계만 있고 100인 거리는 끝남으로만 — 끝남 + 진행 중 + 시작 전 = 전체', () => {
    const only = item([100, null, null, null, null])
    const s = summarize([only, item([100, 0, 0, 0, 0]), item([100, 50, 0, 0, 0])], STEPS)
    expect([s.total, s.done, s.doing, s.waiting]).toEqual([3, 1, 1, 1])
    expect(old([only])).toMatchObject({ total: 1, done: 1, waiting: 1 }) // 저쪽은 양쪽에 든다
    for (let seed = 1; seed <= 40; seed++) {
      const t = summarize(made(seed, [0, 100, null, null]), STEPS)
      expect([seed, t.done + t.doing + t.waiting + t.none]).toEqual([seed, 30])
      expect(t.done + t.doing + t.waiting).toBe(t.total)
    }
  })
  it('모든 단계가 null인 거리는 전체 · 평균 · 갈래에서 빠지고 따로 센다', () => {
    const s = summarize([item([100, 100, 100, 100, 100]), item([null, null, null, null, null], { type: '용어' })], STEPS)
    expect([s.overall, s.total, s.done, s.none, s.byTypes.map((g) => g.name)]).toEqual([100, 1, 1, 1, ['숫자']])
    expect(summarize([], STEPS)).toMatchObject({ overall: null, total: 0, none: 0 })
  })
  it('글 줄: 점검 단계가 모두 null인 거리는 분모에서 빠진다, 남는 거리가 없으면 해당 없음', () => {
    const d = okOf(parseDashboard(JSON.stringify(sample())))
    const rows = postRows(d.posts, d.postSteps, d.items, d.steps)
    const fact = rows.map((r) => r.cells[1])
    expect(fact).toEqual([null, null, { percent: 50, counted: { done: 1, total: 2 } }, { percent: 0, counted: { done: 0, total: 2 } }, { percent: 0, counted: { done: 0, total: 1 } }, { percent: 0, counted: { done: 0, total: 1 } }, null, null])
    expect(rows.map((r) => r.open)).toEqual([0, 0, 1, 2, 1, 1, 0, 0])
    expect([rows[0].issues, rows[2].issues]).toEqual([[16], [21, 22]])
  })
  it('임시 값은 그 칸 말고 어디에도 들지 않는다 — 바꿔도 다른 값이 그대로', () => {
    const [a, b] = [sample(), sample()]
    for (const p of b.posts) for (const k of ['collect', 'metaphor', 'layout']) p.tasks[k] = 99
    const of = (v: unknown) => {
      const d = okOf(parseDashboard(JSON.stringify(v)))
      return { sum: summarize(d.items, d.steps), rows: postRows(d.posts, d.postSteps, d.items, d.steps).map(({ cells, values: _, ...r }) => ({ ...r, cells: cells.filter((_c, i) => !d.postSteps[i].provisional) })) }
    }
    expect(of(b)).toEqual(of(a))
  })
  it('거리에서 세라는 단계가 거리 쪽에 없으면 해당 없음', () => {
    const [row] = postRows([{ seq: 1, order: '', series: '', title: '글', post: 1, key: null, issue: null, values: [50] }], [{ key: 'nowhere', label: '', from: 'items', provisional: false }], [item([100])], STEPS)
    expect(row.cells).toEqual([null])
  })
})
