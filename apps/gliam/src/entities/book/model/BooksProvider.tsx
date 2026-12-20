import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { useFetch, type FetchState } from '@madeleine/foundry/api'
import { useMock } from '@madeleine/foundry/lib'
import { getBooks } from '../api/getBooks'
import { mockBookList } from './mock'
import type { BookList } from './types'

// 책 목록은 옆 패널 · 책 목록 화면 · 상태바가 같이 쓴다 → 한 번만 읽는다. 다시 읽기는 "새로 보기"로만
// 목업 표시 중이면 여기서 한 번 바꿔서 내준다 (옆 패널 · 상태바까지 같이 바뀌게)
type Value = { state: FetchState<BookList>; reload: () => void }
const BooksContext = createContext<Value | null>(null)

// paused: 아직 읽지 않는다 — 풀리면 그때 (집중 모드로 시작한 홈, shared/persona/focus.ts)
export function BooksProvider({ children, paused = false }: { children: ReactNode; paused?: boolean }) {
  const { state, reload } = useFetch(() => (paused ? new Promise<BookList>(() => undefined) : getBooks()), [paused])
  const { seed } = useMock()
  const value = useMemo<Value>(
    () => ({ state: seed !== null && state.status === 'ready' ? { status: 'ready', data: mockBookList(state.data, seed) } : state, reload }),
    [state, reload, seed],
  )
  return <BooksContext.Provider value={value}>{children}</BooksContext.Provider>
}

// 고정 목록: 읽지 않고 받은 목록을 그대로 내준다 (시안용 더미 껍데기, docs/spec/spec-team.md 8-7).
// 목업 가면도 씌우지 않는다 — 받는 쪽이 이미 목업 자료. "새로 보기"(reload)는 아무 일 없음
export function BooksFixed({ list, children }: { list: BookList; children: ReactNode }) {
  const value = useMemo<Value>(() => ({ state: { status: 'ready', data: list }, reload: () => undefined }), [list])
  return <BooksContext.Provider value={value}>{children}</BooksContext.Provider>
}

export function useBooks(): Value {
  const value = useContext(BooksContext)
  if (!value) throw new Error('useBooks는 BooksProvider 안에서만')
  return value
}
