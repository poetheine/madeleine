import { isFolderId } from '@madeleine/db/session-desk'
import type { SessionInfo, SessionRoot } from './types'

// 세션 하나가 바로 열리는 주소 (이슈 #86, docs/plan/plan-session-list.md 11-5): <페르소나 바탕>/sessions/<등록 이름>/<세션 id>
// (쿼리가 아니라 경로 칸). <페르소나 바탕>/sessions는 고르지 않은 첫 화면
// - 주소가 하는 일은 고르기 · 읽기(GET)뿐. 읽는 자리(끝에서부터 · 처음부터)는 주소에 넣지 않는다 (11-5 정한 것 4)
// - 칸이 하나면 폴더 하나 (<페르소나 바탕>/sessions/<폴더 id> — 이슈 #139). 지운 · 없는 폴더인지는 폴더를 읽은 뒤에 안다 (model/desk-view)
// - 칸의 꼴이 깨졌으면(칸 수 · 글자) 조용히 첫 화면으로 갈아 끼운다. 꼴은 맞는데 목록에 없으면 "찾지 못했다" (정한 것 3)
// - 쿼리는 읽지도 지우지도 않는다 (#80이 나중에 at · h를 더한다)
// - 이 주소를 GitHub에 올리지 않는다 — 세션 id가 맥 밖으로 나간다 (plan-issue-session-links 10절)

const NAME = /^[A-Za-z0-9-]{1,80}$/ // 세션 id 꼴 (API의 ID와 같음). 등록 이름도 이 꼴 안에 든다

export interface SessionAsk {
  root: string
  id: string
}

export type PathAsk = { kind: 'none' } | { kind: 'ask'; ask: SessionAsk } | { kind: 'folder'; id: string } | { kind: 'broken' }

const decoded = (s: string) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return null
  }
}

// <바탕>/sessions 뒤의 경로(주소에 적힌 그대로 — 인코딩된 채)를 읽는다. '' · '/'는 첫 화면, 칸 하나고 폴더 id 꼴이면 폴더, 칸 둘이고 꼴이 맞으면 고른 세션, 그 밖은 깨짐
export function readSessionPath(tail: string): PathAsk {
  if (tail === '' || tail === '/') return { kind: 'none' }
  if (!tail.startsWith('/')) return { kind: 'broken' }
  const parts = tail.slice(1).replace(/\/$/, '').split('/')
  if (parts.length === 1) {
    const id = decoded(parts[0])
    return isFolderId(id) ? { kind: 'folder', id } : { kind: 'broken' }
  }
  if (parts.length !== 2) return { kind: 'broken' }
  const [root, id] = parts.map(decoded)
  if (root === null || id === null || !NAME.test(root) || !NAME.test(id)) return { kind: 'broken' }
  return { kind: 'ask', ask: { root, id } }
}

// 세션 하나의 주소 (경로만 — 쿼리는 부르는 쪽이 그대로 잇는다)
export function sessionPath(base: string, s: SessionAsk) {
  return `${base}/sessions/${encodeURIComponent(s.root)}/${encodeURIComponent(s.id)}`
}

// 폴더 하나의 주소. 이름을 바꿔도 그대로다
export const folderPath = (base: string, id: string) => `${base}/sessions/${id}`

// 폴더 하나만 보다가 세션을 열면 그 거르기를 이력 상태로 넘긴다 — 세션 주소의 꼴은 그대로. 뒤로 · 앞으로 가기 · 새로 고침에 남고, 주소만 붙여 연 새 창에는 없다.
// id만 넘긴다 (이름은 사람이 쓴 글이다)
export const keepFolder = (id: string | null) => (id === null ? null : { sessionFolder: id })
export function keptFolder(state: unknown): string | null {
  const id = typeof state === 'object' && state !== null ? (state as { sessionFolder?: unknown }).sessionFolder : null
  return isFolderId(id) ? id : null
}

export function sameAsk(a: SessionAsk | null, b: SessionAsk | null) {
  return a === b || (a !== null && b !== null && a.root === b.root && a.id === b.id)
}

export type AskResult =
  | { state: 'none' } // 주소에 고른 세션이 없음
  | { state: 'waiting' } // 목록이 아직 오지 않음
  | { state: 'found'; session: SessionInfo }
  | { state: 'missing' } // 꼴은 맞는데 목록에 없음

// 목록에서 주소의 세션을 찾는다. 등록 이름은 목록에 있는 것만 (객체 키로 찾지 않는다 — toString 같은 이름이 걸리지 않게)
export function findAsked(roots: SessionRoot[] | null, ask: SessionAsk | null): AskResult {
  if (!ask) return { state: 'none' }
  if (!roots) return { state: 'waiting' }
  const session = roots.find((r) => r.root === ask.root)?.sessions.find((s) => s.id === ask.id)
  return session ? { state: 'found', session } : { state: 'missing' }
}
