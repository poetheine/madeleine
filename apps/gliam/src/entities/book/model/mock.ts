import { loremSlug, loremTitle, MOCK_ROOT, mockDate, mockVersion, rngFor } from '@madeleine/foundry/lib'
import type { BookList } from './types'

// 책 목록 목업 (화면 표시만): 제목 · 경로 · 판 · 들여온 시각 · 매니페스트 파일 이름 · 원고 저장소 위치. id(주소에 쓰임)는 그대로
export function mockBookList(list: BookList, seed: number): BookList {
  return {
    ...list,
    root: MOCK_ROOT,
    ...(list.places && { places: list.places.map((p) => ({ ...p, root: MOCK_ROOT })) }),
    ...(list.settings && { settings: MOCK_ROOT }),
    books: list.books.map((b) => {
      const r = rngFor(seed, 'book', b.id)
      return {
        ...b,
        title: loremTitle(r, 1, 3),
        path: `/books/${loremSlug(r)}`,
        version: mockVersion(r),
        importedAt: b.importedAt ? mockDate(r) : null,
        manifest: b.manifest ? `${loremSlug(r)}.json` : b.manifest, // 매니페스트 파일 이름 — 책 이름 꼴일 수 있다 (갈무리 보기)
      }
    }),
  }
}
