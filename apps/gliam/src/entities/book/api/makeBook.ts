import { getJson, postJson } from '@madeleine/foundry/api'

// 책과 세트의 파일을 만들고 다시 들이는 길 (apps/gliam/api/make/mount.ts). 만든 것은 늘 Spring에 생긴다. 보내는 것은 제목 · 이름 하나뿐이다 — 파일의 자리는 서버가 정하고, 받은 자리를 되돌려 보내지 않는다
export type Made = {
  id: string
  made: string[] // 이번에 만든 파일의 자리 (홈은 ~). 손으로 고칠 파일이 맨 앞
  existed?: true // 이미 있던 책이라 새로 만든 파일이 없다
  imported?: boolean // 거짓이면 파일은 생겼고 들이기만 멈췄다
  detail?: string
}
export const makeExample = () => postJson<Made>('/api/books/example', {})
export const makeBook = (title: string) => postJson<Made>('/api/books', { title })
export const makeSet = (bookId: string, name: string) => postJson<Made>(`/api/books/${encodeURIComponent(bookId)}/sets`, { name })
// 고친 것을 파일에 적기 (apps/gliam/api/make/write-back.ts): 미리 보고, 본 것의 지문만 돌려준다 — 값은 보내지 않는다
export type WriteCell = { target: string; field: string; title: string | null; now: unknown; next: unknown; ids: number[]; seal: string; state: 'write' | 'same' | 'file' | 'clash' | 'gone'; adds?: string; back?: true; changed?: { what: 'title' | 'file' | 'no'; was: string | null; now: string | null }[] }
export type WritePreview = { place: 'shelf' | 'given'; file: string; cells: WriteCell[]; others?: { changed: boolean; before: number; after: number; added: number; gone: number; retitled: number }; seal?: string; stop?: string; candidate?: true; leftovers?: string[] }
export type Wrote = { file: string | null; backup: string | null; place: 'shelf' | 'given'; filed: number }
const at = (bookId: string) => `/api/books/${encodeURIComponent(bookId)}`
export const lookWrite = (bookId: string) => getJson<WritePreview>(`${at(bookId)}/write`)
export const writeBook = (bookId: string, seal: string) => postJson<Wrote>(`${at(bookId)}/write`, { seal })
export const dropEdit = (bookId: string, seal: string, ids: number[]) => postJson<{ dropped: number; preview: WritePreview }>(`${at(bookId)}/drop`, { seal, ids })
export const bringBook = (bookId: string) => postJson<{ groups: number; posts: number }>(`/api/books/${encodeURIComponent(bookId)}/import`, {})
