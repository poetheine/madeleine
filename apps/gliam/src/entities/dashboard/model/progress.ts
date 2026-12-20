import type { DashItem, DashPost, PostStep, Step, Values } from './types'

// 진척 셈 — 순수 함수. 책 저장소 대시보드의 progress.ts와 같은 규칙으로 새로 썼다 (docs/plan/plan-writing-environment.md 5-2절). 일부러 다르게 한 것 셋:
//   ① 첫 단계만 있고 100인 거리는 끝남으로만 센다 (저쪽은 시작 전에도 든다) — 끝남 + 진행 중 + 시작 전 = 전체
//   ② 보는 단계가 모두 null(해당 없음)인 거리는 분모에서 뺀다 (저쪽은 점검이 끝난 것으로 친다)
//   ③ 글마다의 "전체"는 세지 않는다 — 임시 값(provisional)이 섞이고, 글 줄이 책의 일부다. 임시 값이 드는 합은 어디에도 없다

const numbers = (values: Values) => values.filter((v): v is number => v !== null)
/** 해당 있는 값의 평균 (반올림). 하나도 없으면 null */
export const mean = (values: Values): number | null => {
  const list = numbers(values)
  return list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : null
}

export type Group = { name: string; count: number; progress: number | null }
export type ItemsSummary = {
  overall: number | null
  total: number // 해당 있는 단계가 하나라도 있는 거리
  done: number
  doing: number
  waiting: number
  none: number // 모든 단계가 해당 없음 — 위의 어디에도 들지 않는다
  bySteps: Group[]
  byTypes: Group[]
}

export function summarize(items: DashItem[], steps: Step[]): ItemsSummary {
  const all = items.map((item) => ({ ...item, progress: mean(item.values) }))
  const rows = all.filter((r) => r.progress !== null)
  const done = rows.filter((r) => r.progress === 100).length
  // 첫 단계("찾음")만 된 거리는 아직 시작 전: 그 뒤의 단계가 하나라도 0보다 커야 진행 중
  const doing = rows.filter((r) => r.progress !== 100 && r.values.slice(1).some((v) => (v ?? 0) > 0)).length
  const types = new Map<string, Values>()
  for (const r of rows) types.set(r.type, [...(types.get(r.type) ?? []), r.progress])
  return {
    overall: mean(rows.map((r) => r.progress)),
    total: rows.length,
    done,
    doing,
    waiting: rows.length - done - doing,
    none: all.length - rows.length,
    bySteps: steps.map((s, i) => ({ name: s.label, count: numbers(rows.map((r) => r.values[i])).length, progress: mean(rows.map((r) => r.values[i])) })),
    byTypes: [...types].map(([name, list]) => ({ name, count: list.length, progress: mean(list) })),
  }
}

/** 단계 하나의 값: 적힌 수(0 ~ 100) · 걸린 거리에서 센 것 · 해당 없음 */
export type Cell = { percent: number; counted?: { done: number; total: number } } | null
export type PostProgress = DashPost & { cells: Cell[]; open: number; issues: number[] }

// 거리에서 세는 글 단계가 보는 거리 단계. 'fact'는 출처 조사까지 끝나야 끝이다 (저쪽 checked와 같다). 그 밖은 같은 이름의 단계 하나
const COUNTED = new Map([['fact', ['source', 'fact']]])

export function postRows(posts: DashPost[], postSteps: PostStep[], items: DashItem[], steps: Step[]): PostProgress[] {
  const watched = postSteps.map((s) => (s.from === 'items' ? (COUNTED.get(s.key) ?? [s.key]).map((k) => steps.findIndex((x) => x.key === k)).filter((i) => i >= 0) : null))
  const linked = new Map<number, DashItem[]>()
  for (const item of items) for (const no of new Set(item.posts)) linked.set(no, [...(linked.get(no) ?? []), item])
  return posts.map((post) => {
    const mine = (post.post !== null && linked.get(post.post)) || []
    return {
      ...post,
      cells: watched.map((at, i): Cell => {
        if (!at) return post.values[i] === null ? null : { percent: post.values[i] }
        const seen = mine.map((item) => numbers(at.map((n) => item.values[n]))).filter((v) => v.length)
        const done = seen.filter((v) => v.every((n) => n === 100)).length
        return seen.length ? { percent: Math.round((done / seen.length) * 100), counted: { done, total: seen.length } } : null
      }),
      open: mine.filter((item) => (mean(item.values) ?? 100) < 100).length,
      issues: [...new Set([post.issue, ...mine.map((item) => item.issue)].filter((n) => n !== null))],
    }
  })
}
