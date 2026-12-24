import { getJson, patchJson } from '@madeleine/foundry/api'
import type { CheckValue, Edit, Manifest } from '../model/types'

const base = (bookId: string) => `/api/books/${encodeURIComponent(bookId)}`

export const getManifest = (bookId: string) => getJson<Manifest>(`${base(bookId)}/manifest`)
export const getEdits = (bookId: string) => getJson<Edit[]>(`${base(bookId)}/edits`)

// was = 읽었던 메모. 보내면 그사이 다른 데서 고친 메모를 덮지 않고 409로 멈춘다 (답의 now = 지금 메모)
export type PostPatch = { description?: string | null; was?: { description: string | null }; checks?: { facts?: CheckValue; metaphor?: CheckValue } }
export const patchPost = (bookId: string, key: string, patch: PostPatch) =>
  patchJson<{ changed: number }>(`${base(bookId)}/posts/${encodeURIComponent(key)}`, patch)
export const patchGroup = (bookId: string, slug: string, include: boolean) =>
  patchJson<{ changed: number }>(`${base(bookId)}/groups/${encodeURIComponent(slug)}`, { include })
