import { getJson, patchJson } from '@madeleine/foundry/api'
import type { CheckValue, Edit, Manifest } from '../model/types'

const base = (bookId: string) => `/api/books/${encodeURIComponent(bookId)}`

export const getManifest = (bookId: string) => getJson<Manifest>(`${base(bookId)}/manifest`)
export const getEdits = (bookId: string) => getJson<Edit[]>(`${base(bookId)}/edits`)

export type PostPatch = { description?: string | null; checks?: { facts?: CheckValue; metaphor?: CheckValue } }
export const patchPost = (bookId: string, key: string, patch: PostPatch) =>
  patchJson<{ changed: number }>(`${base(bookId)}/posts/${encodeURIComponent(key)}`, patch)
export const patchGroup = (bookId: string, slug: string, include: boolean) =>
  patchJson<{ changed: number }>(`${base(bookId)}/groups/${encodeURIComponent(slug)}`, { include })
