import { createContext, type ComponentType } from 'react'

// 책의 상세 맨 아래에 끼우는 조각 (이슈 #211 걸음 4). 책 정보 묶음이 준다 (app/parts/book-info.tsx, App.tsx가 내려 준다). 묶음이 없는 판에서는 null이고 책장은 그대로 선다.
// 조각이 받는 것은 책의 번호 · 제목 · ISBN뿐이고, 돌려주는 것은 사람이 고른 ISBN뿐이다. 저장은 책장이 있는 데이터 길로 한다
export type BookPieceProps = {
  book: { id: number; title: string; isbn: string }
  off: boolean // 책을 고치는 중 — 누르지 못한다
  onIsbn: (isbn: string, said: string) => Promise<void> // '' = 지우기. 못 하면 던진다
}
export type BookPiece = ComponentType<BookPieceProps>
export const BookPieceContext = createContext<BookPiece | null>(null)
