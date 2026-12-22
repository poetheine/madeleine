import { isToolResultOnly, type ViewLine } from './flow'

// 읽은 창의 모양과 "뒤에 붙이고 넘치면 앞을 버린다" 규칙 (순수 함수 — 시험: apps/core/test/session-follow.test.ts)

export const PAGE_LINES = 200 // 한 쪽 = 대화 줄 200개 (명세 — 한 번에 200줄)
export const MAX_LINES = PAGE_LINES * 5

export type Mode = 'start' | 'end'

export interface SessionWindow {
  lines: ViewLine[]
  head: number // 이 줄 번호 앞에는 아직 읽지 않은 줄이 있을 수 있다 (0이면 처음까지 읽음)
  next: number | null // 다음 쪽을 읽을 줄 번호 (null이면 끝까지 읽음)
  end: number | null // 끝까지 읽었을 때의 줄 수 — "새 줄 확인"과 저절로 잇기가 여기서 읽는다
  dropped: { front: number; back: number } // 창을 넘어 버린 줄 수 (알림용)
  added: number // 이 창을 연 뒤 끝에 새로 쓰인 글 수 (화면이 "새 글 n"을 센다)
  load: number // 처음 쪽을 읽을 때마다 하나씩 (화면이 "새로 연 창"을 가를 때)
  mode: Mode // 이 창을 연 방식
}

// 뒤에 붙이고 넘치면 앞을 버린다
export function append(cur: SessionWindow, add: ViewLine[], next: number | null, end: number | null): SessionWindow {
  let lines = add.length ? cur.lines.concat(add) : cur.lines
  let head = cur.head
  let front = cur.dropped.front
  if (lines.length > MAX_LINES) {
    const cut = lines.length - MAX_LINES
    lines = lines.slice(cut)
    head = lines[0].line // 버린 줄은 모두 이 줄 번호 앞에 있다
    front += cut
  }
  return { ...cur, lines, head, next, end, dropped: { front, back: cur.dropped.back } }
}

// "새 글"로 세는 줄: 화면에 그려지는 줄. 글이 없는 줄(시스템 줄 · 서명만 남은 생각)과 도구 결과뿐인 줄(부름에 딸린다)은 세지 않는다
export function countNew(lines: ViewLine[]): number {
  return lines.filter((l) => !isToolResultOnly(l) && l.parts.some((p) => p.kind !== 'thinking' || !!p.length || !!p.text?.trim())).length
}

// 끝에 새로 쓰인 줄 붙이기. protect: 위를 읽는 중이면 지금 보이는 첫 줄 번호 — 이 줄부터는 버리지 않는다 (null이면 따라가는 중).
// 앞을 다 버려도 자리가 모자라면 들어가는 데까지만 붙이고 나머지는 next에 남긴다 (끝까지 읽은 창이 아니게 되어 저절로 잇기가 쉰다)
export function appendNew(cur: SessionWindow, add: ViewLine[], next: number | null, end: number | null, protect: number | null): SessionWindow {
  const base = { ...cur, added: cur.added + countNew(add) }
  const over = cur.lines.length + add.length - MAX_LINES
  const limit = protect === null ? -1 : cur.lines.findIndex((l) => l.line >= protect)
  const spare = limit === -1 ? Infinity : limit
  if (over <= spare) return append(base, add, next, end)
  const fit = Math.max(0, add.length - (over - spare))
  return append(base, add.slice(0, fit), add[fit].line, null)
}
