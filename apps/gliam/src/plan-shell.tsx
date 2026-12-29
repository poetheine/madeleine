import type { ReactNode } from 'react'
import { MOCK_ROOT } from '@madeleine/foundry/lib'
import { BooksFixed, type Book, type BookList } from './entities/book'

// 시안 공간의 더미 껍데기가 빌리는 작가 자료 (docs/spec/spec-team.md 8-7, 이슈 #2 · docs/plan/plan-gliam-app.md 6-4절). 선언의 조각 planShell로 core에 내려 준다.
// 손으로 쓴 고정 자료 — 실제 원고 제목 · 실명 · /api를 쓰지 않는다. 한 방향: 실제 화면의 데이터 코드(entities/book)는 이 파일을 모른다

const book = (id: string, title: string, status: Book['status'], hasManifest: boolean): Book => ({
  id,
  title,
  status,
  version: '0.1.0',
  path: `/books/${id}`,
  hasDashboard: false,
  hasManifest,
  importedAt: null,
  fresh: null,
  pendingEdits: 0,
  differs: 0,
})

// 옆 패널의 책 목록 · 상태바의 "writing: …" (root)
export const PLAN_SHELL_BOOKS: BookList = {
  root: MOCK_ROOT,
  source: 'books.json (시안 목업)',
  books: [
    book('lorem-ipsum', 'Lorem Ipsum Dolor', 'drafting', true),
    book('consectetur', 'Consectetur Adipiscing', 'drafting', false),
    book('magna-aliqua', 'Magna Aliqua', 'seed', false),
    book('tempor', 'Tempor Incididunt', 'published', true),
  ],
}

// 책 목록(BooksProvider의 GET /api/books) 대신 고정 목록
export function PlanShellBooks({ children }: { children: ReactNode }) {
  return <BooksFixed list={PLAN_SHELL_BOOKS}>{children}</BooksFixed>
}
