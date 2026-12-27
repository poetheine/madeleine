import { captureSeedNow, watchCapture } from '@madeleine/foundry/lib'
import { PAGE_LINES, type Mode, type SessionWindow } from './window'

// 접거나 떠난 기록의 읽은 글: 최근 넷까지 메모리에만 (docs/plan/plan-command-center.md 3-4절). 다시 펴면 바로 보이고 늘어난 만큼만 읽는다.
// - 화면 요소는 두지 않는다. 떠난 동안 따라 읽지 않는다
// - 끝까지 읽은 창만 둔다. 다시 펴면 끝에서 시작하므로 끝의 MOST_LINES줄이면 된다
// - 갈무리 보기를 켜면 버리고, 켠 동안에는 두지 않는다. 쓰던 글과 달리 다시 읽으면 되는 글이라 남겨서 얻을 것이 없다
const MOST = 4
const MOST_LINES = PAGE_LINES * 3 // 처음 열 때 읽는 가장 많은 줄과 같다

export interface Kept {
  win: SessionWindow
  ratio: number // 대화 줄 하나에 파일 줄이 몇 개쯤이었나
}
const kept = new Map<string, Kept>() // 나중에 둔 것이 뒤
let watching = false

const keyOf = (root: string, id: string) => `${root}/${id}`

export function keepWindow(root: string, id: string, win: SessionWindow | null, ratio: number) {
  if (!win || win.next !== null || win.end === null || captureSeedNow() !== null) return
  if (!watching) watchCapture(() => kept.clear())
  watching = true
  const cut = Math.max(0, win.lines.length - MOST_LINES)
  const lines = win.lines.slice(cut)
  const key = keyOf(root, id)
  kept.delete(key)
  kept.set(key, { win: { ...win, lines, head: cut ? lines[0].line : win.head, dropped: { front: win.dropped.front + cut, back: 0 } }, ratio })
  for (const old of kept.keys()) if (kept.size > MOST) kept.delete(old)
}
export function keptWindow(root: string, id: string, mode: Mode): Kept | null {
  const one = kept.get(keyOf(root, id))
  return one?.win.mode === mode ? one : null
}
