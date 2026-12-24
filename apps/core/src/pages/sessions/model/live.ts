import type { ComponentType } from 'react'
import type { SessionAsk } from './address'

// 세션 이력에 끼우는 것 (이슈 #59 걸음 2, docs/spec/spec-message-input.md 6절): 고른 세션을 여기서 이어 열거나 새로 열고 글을 보낸다.
// 그리는 것은 웹 터미널을 가진 묶음(app/parts/agents.tsx)이 건넨다. 건네지 않았거나(공개판) 이 사이트에서 닫혀 있으면 이 화면은 보기만이다
type Go = {
  nameOf: (id: string) => string | null // null = 기록이 목록에 없는 세션
  onSession: (id: string) => void // 목록에 있는 그 세션으로
}
export interface SessionLive {
  useMine: (off: boolean) => (id: string) => boolean // 이 브라우저에서 열어 둔 세션인가 → 머리의 "보기만"을 뺀다
  // 본문의 끝: 열려 있으면 아래에 붙는 판([data-docked]), 아니면 한 줄과 단추. 그릴 것이 없으면 아무것도 두지 않는다
  Dock: ComponentType<Go & { session: SessionAsk; writing: boolean; onSent: () => void }> // writing = 기록이 방금까지 쓰였다 (1분)
  Head: ComponentType<{ onNew: () => void }> // 목록 칸의 머리: 열린 수 · 새 세션
  Row: ComponentType<{ id: string }> // 목록의 한 줄 아래: 상태 · 끝내기
  Loose: ComponentType<Go & { listed: ReadonlySet<string>; onOpen: (term: string) => void }> // 목록에 줄이 없는 터미널
  Fresh: ComponentType<Go & { term: string | null; onTerm: (term: string | null) => void; onSent: () => void }> // 본문 자리의 새 세션. term = 이미 열어 둔 것. onTerm = 새로 뜬 번호 · 끝났다(null)
}

const Nothing = () => null
export const NO_LIVE: SessionLive = { useMine: () => () => false, Dock: Nothing, Head: Nothing, Row: Nothing, Loose: Nothing, Fresh: Nothing }
