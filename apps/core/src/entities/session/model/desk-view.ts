import { rowsOf, type Placed, type SessionDesk, type SessionFolder } from '@madeleine/db/session-desk'
import type { SessionInfo, SessionRoot } from './types'

// 목록에 무엇을 어떤 묶음으로 보이나 (이슈 #139, docs/plan/plan-persona-sessions.md 5절). 순수 함수.
// 지킬 것: 보이는 수 + 빠진 수 = 전체 수 — 조용히 사라지는 세션이 없다 (security-session-folders SF9)

export type SessionRow = SessionInfo & Placed

export interface SessionGroup {
  key: string
  name: string
  kind: 'folder' | 'repo' // repo = 거르지 않을 때의 저장소 묶음
  rows: SessionRow[]
  missing?: true // 설정에 적었는데 그 폴더가 없다 (repo 묶음만)
}

export interface ListView {
  plain: 'down' | 'empty' | 'none' | null // 거르지 않고 저장소마다 모두 보이는 까닭: 폴더를 읽지 못함 · 폴더가 하나도 없음 · 이 판에 폴더가 없음
  only: SessionFolder | null // 폴더 하나만 보는 주소
  lost: 'gone' | 'none' | null // 주소의 폴더가 지워졌거나 없음 → 이 페르소나의 것을 모두 보인다
  live: SessionGroup[]
  archived: SessionGroup[]
  outside: number // 여기 보이지 않는 세션 수
  shut: 'unlinked' | 'down' | null // 이은 폴더만 보는 페르소나(linkedOnly)에서 목록 대신 안내만: 이 페르소나에 이은 폴더가 없음 · 폴더를 읽지 못함
}

const UNPLACED: Placed = { state: 'live', folder: null, persona: null, moved: false, archivedAt: null, reopened: false }
const byLatest = (a: SessionInfo, b: SessionInfo) => b.mtime.localeCompare(a.mtime)

export const allSessions = (roots: readonly SessionRoot[]) => roots.flatMap((r) => r.sessions)

// 모든 세션에 자리를 붙인 줄 (관리 탭 · 대화 위의 한 줄도 이것). known = 지금 있는 페르소나
export const placeAll = (roots: readonly SessionRoot[], desk: SessionDesk, known: ReadonlySet<string>): SessionRow[] => rowsOf(allSessions(roots), desk, known).sort(byLatest)

// noFolders = 이 판에는 폴더가 없다 (desk는 늘 null — 읽지 못한 것이 아니다).
// linkedOnly = 이 페르소나는 폴더가 없거나 못 읽어도 모두 보지 않는다 (판의 갈래 — app/edition.ts sessionsOpen). 이은 폴더가 없으면 목록 대신 안내
export function listView(roots: readonly SessionRoot[], desk: SessionDesk | null, at: { persona: string; folder: string | null; known: ReadonlySet<string>; noFolders?: boolean; linkedOnly?: boolean }): ListView {
  const total = allSessions(roots).length
  const plain = !desk ? (at.noFolders ? 'none' : 'down') : desk.folders.length === 0 ? 'empty' : null
  const shutView = (shut: 'unlinked' | 'down'): ListView => ({ plain, only: null, lost: null, live: [], archived: [], outside: total, shut })
  if (at.linkedOnly && !at.noFolders) {
    if (plain === 'down') return shutView('down')
    if (plain === 'empty' || (desk && !desk.folders.some((f) => f.persona === at.persona) && !desk.folders.some((f) => f.id === at.folder))) return shutView('unlinked')
  }
  if (!desk || plain) {
    const rows = desk ? placeAll(roots, desk, at.known) : []
    const live = roots.map((r): SessionGroup => ({ key: r.root, name: r.root, kind: 'repo', rows: desk ? rows.filter((s) => s.root === r.root) : r.sessions.map((s) => ({ ...s, ...UNPLACED })), ...(r.missing && { missing: true as const }) }))
    return { plain, only: null, lost: null, live, archived: [], outside: total - live.reduce((n, g) => n + g.rows.length, 0), shut: null }
  }
  const only = desk.folders.find((f) => f.id === at.folder) ?? null
  const folders = only ? [only] : desk.folders.filter((f) => f.persona === at.persona)
  const rows = placeAll(roots, desk, at.known)
  const groups = (state: SessionRow['state']) => folders.map((f): SessionGroup => ({ key: f.id, name: f.name, kind: 'folder', rows: rows.filter((r) => r.folder === f.id && r.state === state) }))
  const live = groups('live')
  const archived = groups('archived').filter((g) => g.rows.length)
  return {
    plain,
    only,
    lost: at.folder === null || only ? null : desk.gone.includes(at.folder) ? 'gone' : 'none',
    live,
    archived,
    outside: total - [...live, ...archived].reduce((n, g) => n + g.rows.length, 0),
    shut: null,
  }
}
