import { valueAt } from './select'
import type { CharacterSet, SceneOrder } from './types'

// 관계도 (이슈 #85 걸음 2): 인물 노트의 rel.<인물>[@장면] 칸을 장면 시점으로 — 순수 함수 (그림 좌표까지). 그리는 쪽은 pages/set/ui/RelationsView

export type RelationEdge = {
  from: string
  to: string
  label: string
  since: SceneOrder
  sources: string[]
  /** 이 장면에서 값이 바뀌었나 (장면 1의 첫 값은 "바뀜"이 아니다) */
  changed: boolean
  /** 바로 앞 장면의 값 (없으면 null = 이번에 처음 생긴 관계) */
  before: string | null
}

/** 이 시점의 관계 줄 모두 (from · to 순) */
export function relationEdgesAt(set: CharacterSet, order: SceneOrder): RelationEdge[] {
  const out: RelationEdge[] = []
  for (const r of set.relations) {
    const now = valueAt(r.label, order)
    if (!now) continue
    const changed = now.since === order && order > 1
    const prev = changed ? valueAt(r.label, order - 1) : null
    out.push({ from: r.from, to: r.to, label: now.value, since: now.since, sources: now.sources, changed, before: prev ? prev.value : null })
  }
  const rank = new Map(set.characters.map((c, i) => [c.id, i]))
  const at = (id: string) => rank.get(id) ?? Number.MAX_SAFE_INTEGER
  return out.sort((a, b) => at(a.from) - at(b.from) || at(a.to) - at(b.to))
}

export type Point = { x: number; y: number }

/** 인물을 원 위에 고르게 (맨 위부터 시계 방향) */
export function circleLayout(ids: string[], cx: number, cy: number, r: number): Map<string, Point> {
  const map = new Map<string, Point>()
  const n = ids.length
  ids.forEach((id, i) => {
    if (n === 1) return map.set(id, { x: cx, y: cy })
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n
    map.set(id, { x: Math.round((cx + r * Math.cos(a)) * 10) / 10, y: Math.round((cy + r * Math.sin(a)) * 10) / 10 })
  })
  return map
}

/** a → b 굽은 선 (2차 곡선). 방향이 반대인 줄은 반대쪽으로 휜다 — 서로 보는 두 줄이 겹치지 않게. 끝은 마디 반지름 + gap만큼 줄인다.
 *  d = SVG 경로, mid = 곡선 가운데 (글자 자리) */
export function edgePath(a: Point, b: Point, nodeR: number, bend = 0.18): { d: string; mid: Point } {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy) || 1
  // 왼쪽 수직 방향으로 휜 조절점
  const c = { x: (a.x + b.x) / 2 - (dy / len) * len * bend, y: (a.y + b.y) / 2 + (dx / len) * len * bend }
  const trim = (p: Point, toward: Point) => {
    const vx = toward.x - p.x
    const vy = toward.y - p.y
    const l = Math.hypot(vx, vy) || 1
    return { x: p.x + (vx / l) * nodeR, y: p.y + (vy / l) * nodeR }
  }
  const s = trim(a, c)
  const e = trim(b, c)
  const r1 = (v: number) => Math.round(v * 10) / 10
  const mid = { x: r1(0.25 * s.x + 0.5 * c.x + 0.25 * e.x), y: r1(0.25 * s.y + 0.5 * c.y + 0.25 * e.y) }
  return { d: `M ${r1(s.x)} ${r1(s.y)} Q ${r1(c.x)} ${r1(c.y)} ${r1(e.x)} ${r1(e.y)}`, mid }
}
