// 책별 매니페스트 (writing/books/<id>/manifest.json). 매니페스트를 가진 첫 책의 모양이다
// 다른 책이 매니페스트를 갖게 되면 여기서 공통 모양을 다시 정한다

import { writerPath } from '../../../shared/lens'

export type Authorship = 'author' | 'ai' | 'ai-draft' | 'unknown' | (string & {})

export type ManifestPost = {
  key: string
  title: string | null
  episode: number | null
  brunch?: { no: number; url: string; published: string | null; fileName: string | null; fixed: boolean } | null
  file: string | null
  authorship: Authorship
  authorshipHint?: string | null
  authorParts?: string[] | null
  aiMarked?: boolean
  correction?: { approved?: string | null } | null
  checks?: { facts: string | null; metaphor: string | null } | null
  description?: string | null
  mockOf?: { no: number | null } // 목업 표시 중일 때만: 진짜 브런치 번호 (주소용)
}

export type ManifestGroup = {
  title: string | null
  kind: string
  slug: string | null
  url: string | null
  include: boolean | null
  description?: string | null
  posts: ManifestPost[]
}

export type Manifest = {
  title: string
  credit?: string
  description?: string
  source?: Record<string, string>
  groups: ManifestGroup[]
}

export const AUTHORSHIP_LABELS: Record<string, string> = {
  author: '작가',
  ai: 'AI',
  'ai-draft': 'AI 초안',
  unknown: '미정',
}

export const KIND_LABELS: Record<string, string> = {
  magazine: '매거진',
  brunchbook: '브런치북',
  none: '묶음 없음',
  unmatched: '맞추지 못함',
}

// 점검 값 (spec-gliam-forms 정할 것 5): DB에는 영어 코드, 화면에는 한글
export type CheckValue = null | 'agree' | 'disagree' | 'hold'
export const CHECK_LABELS: Record<string, string> = { none: '미점검', agree: '찬성', disagree: '반대', hold: '보류' }

// 화면에서 고친 기록 (writer.edits)
export type Edit = {
  id: number
  at: string
  bookId: string
  target: string
  field: string
  before: unknown
  after: unknown
  settledAt: string | null
  outcome: 'filed' | 'dropped' | null
  differs?: true // 파일과 다른 칸의 마지막 고침 (서버가 가른다, 이슈 #247)
}

// 글 화면 주소: <작가 앞머리>/books/<책>/posts/<출처>/<그 출처의 번호>
// - 브런치 글: /posts/brunch/382 (key가 brunch-382든 holding-queue-mixture든 브런치 번호로)
// - 출처 번호가 없는 글: /posts/key/<key>
export function postPath(bookId: string, post: Pick<ManifestPost, 'key' | 'brunch' | 'mockOf'>): string {
  const no = post.mockOf ? post.mockOf.no : post.brunch?.no // 목업 중이면 진짜 번호로
  const [source, id] = no != null ? ['brunch', String(no)] : ['key', post.key]
  return writerPath(`/books/${encodeURIComponent(bookId)}/posts/${source}/${encodeURIComponent(id)}`)
}

// 주소의 출처 · 번호로 글 찾기
export function matchPost(post: ManifestPost, source: string, id: string): boolean {
  if (source === 'brunch') return post.brunch?.no != null && String(post.brunch.no) === id
  if (source === 'key') return post.key === id
  return false
}

// 묶음 주소용 이름 (Brunch 작업 공간 /brunch/<이름>): slug가 있으면 slug, 없으면 종류-순번 (묶음 없음 · 맞추지 못함)
export const groupId = (group: Pick<ManifestGroup, 'slug' | 'kind'>, index: number) => group.slug ?? `${group.kind}-${index}`

// 작가가 쓴 글을 지킨다: ai-draft가 아니고 교정 승인이 없으면 잠김
export const isLocked = (post: ManifestPost) => post.authorship !== 'ai-draft' && !post.correction?.approved
