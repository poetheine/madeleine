import type { SessionInfo } from '../model/types'

// 저절로 잇기의 되풀이 규칙 (spec-conversation-viewers 17절 — 이슈 #59 걸음 1). 값은 모두 여기. 순수 함수만

export const LIVE_MS = 60_000 // 파일을 고친 때(또는 새 줄을 받은 때)가 이 안이면 "쓰는 중"
export const TAIL_MS = 2_500 // 쓰는 중인 세션의 새 줄 읽기 간격
export const TAIL_MAX_MS = 30_000 // 실패가 이어질 때 가장 늦은 간격
export const LIST_MS = 10_000 // 목록(크기 · 때)을 다시 묻는 간격 — 멎었던 세션이 다시 쓰이는 것도 이것으로 안다
export const LIST_MAX_MS = 60_000
export const READ_TIMEOUT_MS = 20_000 // 이보다 오래 답이 없으면 실패로 친다

export const isLive = (s: Pick<SessionInfo, 'mtime'>, now: number) => now - Date.parse(s.mtime) < LIVE_MS

// 실패가 이어진 수만큼 두 배씩 늦춘다
export const backoff = (base: number, max: number, failures: number) => Math.min(max, base * 2 ** Math.min(failures, 10))

// 저절로 이어도 되는 창인가: 켜져 있고 · 화면이 보이고 · 끝까지 읽었다 ("처음부터" 읽는 중이면 아니다)
export const canFollow = (s: { auto: boolean; visible: boolean; next: number | null; end: number | null }) => s.auto && s.visible && s.next === null && s.end !== null

// 맨 아래를 보고 있나 (스크롤이 움직일 때마다). gap: 문서 끝까지 남은 px, moved: 움직인 px(아래로 +).
// 위로 움직였으면 조금이라도 놓아 준다. 아래로 움직여 끝에 닿으면 다시 따라간다
export const STICK_PX = 24
export function followAfterScroll(follow: boolean, moved: number, gap: number): boolean {
  if (moved < 0 && gap > 1) return false
  if (moved > 0 && gap <= STICK_PX) return true
  return follow
}
