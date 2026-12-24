import type { Lane, StoryItem } from './types'

// 묶기: 처음 나온 차례대로 서고, 묶을 값이 없는 것은 맨 뒤에 none이라는 이름으로. 모두 값이 없으면 머리 없는 묶음 하나
export function lanesOf(items: StoryItem[], keyOf: (item: StoryItem) => { id: string; label: string } | null, none: string): Lane[] {
  const lanes = new Map<string, Lane>()
  const rest: StoryItem[] = []
  for (const item of items) {
    const key = keyOf(item)
    if (!key) {
      rest.push(item)
      continue
    }
    const lane = lanes.get(key.id) ?? { ...key, items: [] }
    lane.items.push(item)
    lanes.set(key.id, lane)
  }
  return [...lanes.values(), ...(rest.length ? [{ id: '', label: lanes.size ? none : '', items: rest }] : [])]
}

// 일어난 차례로. 차례를 모르는 것은 받은 차례 그대로 맨 뒤
export const byHappened = (items: StoryItem[]) =>
  [...items].sort((a, b) => (a.when.order ?? Infinity) - (b.when.order ?? Infinity) || a.read - b.read)

export type Box = { left: number; top: number; width: number; height: number }
const midX = (b: Box) => b.left + b.width / 2

// 화살표 키가 갈 카드. boxes는 화면에 선 차례 그대로다. ← → 앞뒤 카드 · ↑ ↓ 바로 윗줄 · 아랫줄에서 가로로 가장 가까운 카드. 갈 곳이 없으면 제자리
export function step(key: string, at: number, boxes: Box[]): number {
  const last = boxes.length - 1
  if (key === 'Home') return 0
  if (key === 'End') return last
  if (key === 'ArrowLeft') return Math.max(0, at - 1)
  if (key === 'ArrowRight') return Math.min(last, at + 1)
  if (key !== 'ArrowUp' && key !== 'ArrowDown') return at
  const from = boxes[at]
  const sign = key === 'ArrowDown' ? 1 : -1
  const gap = (b: Box) => (b.top - from.top) * sign
  const off = (b: Box) => Math.abs(midX(b) - midX(from))
  const SAME = 1 // 소수 픽셀만큼 어긋난 것은 같은 줄이다
  const beyond = boxes.map((_, i) => i).filter((i) => gap(boxes[i]) > SAME)
  if (!beyond.length) return at
  const near = Math.min(...beyond.map((i) => gap(boxes[i])))
  return beyond.filter((i) => gap(boxes[i]) <= near + SAME).reduce((a, b) => (off(boxes[b]) < off(boxes[a]) ? b : a))
}
