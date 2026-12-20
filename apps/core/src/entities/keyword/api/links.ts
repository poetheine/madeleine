import { getJson, patchJson, postJson } from '@madeleine/foundry/api'
import type { HandRole } from '../model/link-edit'
import type { KeywordLink, Link, LinkRole } from '../model/types'

// 링크 표 둘 읽기 (데이터 길 GET /api/data/:table — 지운 링크는 빠진다) · 붙이기 (POST /api/data/portal.keywords/:id/links)
export const getLinks = () => getJson<Link[]>('/api/data/portal.links')
export const getKeywordLinks = () => getJson<KeywordLink[]>('/api/data/portal.keyword_links?order=position')

export type AttachInput = { url: string; label?: string; role: LinkRole; under?: number }
export const attachLink = (keywordId: number, input: AttachInput) =>
  postJson<{ link: Link; keywordLink: KeywordLink }>(`/api/data/portal.keywords/${keywordId}/links`, input)

// 링크 이름 · 주소 고치기 (20-4 정한 것 5): 데이터 길 PATCH — 페이지 스키마 schemas/pages/ceo/links.json의 칸(url · label)만 받는다.
// 링크 줄을 고치므로 그 링크를 쓰는 모든 키워드에 보인다. 같은 주소의 다른 링크가 있으면 409 "같은 주소의 링크가 이미 있다"
export const patchLink = (linkId: number, patch: { url?: string; label?: string }) =>
  patchJson<{ row: Link; changed: number }>(`/api/data/portal.links/${linkId}`, patch)

// 역할 바꾸기 (잇는 줄의 role): 대표 홈페이지에서 다른 역할로 바꾸면 그 아래 내비게이션도 함께 떼진다 (detached)
export const changeLinkRole = (keywordId: number, klId: number, role: HandRole) =>
  patchJson<{ keywordLink: KeywordLink; detached: number[] }>(`/api/data/portal.keywords/${keywordId}/links/${klId}`, { role })

// 떼기: 잇는 줄만 지운다 (링크는 남는다). 대표 홈페이지면 그 아래 내비게이션도 함께. detached = 지운 잇는 줄 id
export const detachLink = (keywordId: number, klId: number) =>
  postJson<{ detached: number[] }>(`/api/data/portal.keywords/${keywordId}/links/${klId}/detach`, {})
