// 세션 폴더의 형과 규칙 (이슈 #138, docs/plan/plan-persona-sessions.md 4절 · docs/security/security-session-folders.md SF4 ~ SF7 · SF11).
// 순수 함수만 — DB · Node를 부르지 않아 화면도 쓴다 ('@madeleine/db/session-desk'). 세션이 어느 폴더에 드는지 · 지울 때 어디로 가는지를 화면과 서버가 같은 것으로 셈한다.
// 폴더 = 사용자가 화면에서 만드는 묶음. root = 저장소의 등록 이름 (GET /api/agents/sessions의 root와 같은 낱말). 디스크의 세션 기록은 어디서도 건드리지 않는다.
// id · 이름으로 찾을 때는 Map · Set만 쓴다 — 'constructor' 같은 id가 있는 것처럼 읽히지 않게 (SF4)
import { hasBadChar } from './app-links.ts'

// ── 응답의 형: GET /api/agents/session-desk (SF11 — 이 칸들만) ──

export type SessionState = 'live' | 'archived'

export interface SessionFolder {
  id: string // 만들 때 정해지고 바뀌지도 다시 쓰이지도 않는다 → 주소 …/sessions/<id>
  name: string
  persona: string | null // 페르소나는 폴더에만 잇는다. 모르는 페르소나는 없는 것처럼 본다 (rowsOf의 known)
  position: number // 차례 = 만든 순서
}

export interface SessionRepo {
  name: string // 등록 이름 (= root)
  folder: string | null // 이 저장소의 세션이 저절로 들어가는 폴더
  listed: boolean // false = 목록에서 뺌 (빼기 · 더하기는 다음 조각)
}

export interface SessionKey {
  root: string
  id: string
}

// 사람이 바꾼 것만 남는 표시. 줄이 없는 세션 = 저장소의 폴더를 따름 + Live
export interface SessionMark extends SessionKey {
  folder: string | null // 따로 옮긴 폴더. null = 저장소를 따름
  state: SessionState
  archivedAt: string | null // 보관한 때 (서버 시계). Live면 null
}

export interface SessionDesk {
  folders: SessionFolder[] // 살아 있는 것만, 차례대로
  gone: string[] // 지운 폴더의 id (이름은 싣지 않는다 — SF6)
  repos: SessionRepo[]
  marks: SessionMark[]
  away?: number // 지금 세션 자리에 없는 이름의 표시 수 (설정에서 이름을 바꾸거나 지운 프로젝트). 0이면 칸이 없다. 이름 · id는 싣지 않는다
}

// ── 요청의 형: POST /api/agents/session-desk/<동작> (SF2). 모르는 칸은 400 ──

export interface DeskBodies {
  'folder-add': { name: string; persona?: string | null; id?: string; repos?: string[] } // id를 적지 않으면 16진수 두 자를 뽑는다. repos = 새 세션이 이 폴더로 들어올 저장소
  'folder-rename': { id: string; name: string }
  'folder-persona': { id: string; persona: string | null }
  'folder-remove': { id: string; to: string | null; repos: number; moved: number } // repos · moved = 화면에서 본 수 (contentsOf)
  'repo-folder': { root: string; folder: string | null }
  'session-move': { sessions: SessionKey[]; folder: string | null } // null = 저장소의 폴더로 돌려보냄
  'session-state': { sessions: SessionKey[]; state: SessionState }
  undo: { undo: string } // 앞 답이 준 표 하나 (SF8)
}
export type DeskAction = keyof DeskBodies
export const DESK_ACTIONS = ['folder-add', 'folder-rename', 'folder-persona', 'folder-remove', 'repo-folder', 'session-move', 'session-state', 'undo'] as const satisfies readonly DeskAction[]

// 쓰기의 답. desk = 쓴 뒤의 전부 (다시 읽지 않아도 된다)
export interface DeskAnswer {
  desk: SessionDesk
  made: string | null // folder-add가 만든 폴더의 id
  undo: string | null // 되돌리기 표. 바뀐 것이 없거나 되돌리기였으면 null
}
// 읽기 · 쓰기가 안 될 때의 답 (403 · 400 · 409 · 413 · 503)
export interface DeskProblemBody {
  detail: string
}

// 되돌리기를 뺀, 규칙이 있는 동작
export type DeskChange = { [K in Exclude<DeskAction, 'undo'>]: { action: K; body: DeskBodies[K] } }[Exclude<DeskAction, 'undo'>]

// ── 꼴 (주소를 읽을 때 · 서버 · DB 제약이 같은 것을 본다 — tables/portal/session-desk.ts) ──

const TYPED_ID = /^[a-z][a-z0-9-]{0,23}$/
const DRAWN_ID = /^[0-9a-f]{2,3}$/
const RESERVED: ReadonlySet<string> = new Set(['manage', 'settings', 'new', 'archived']) // 앞으로 주소에 쓸 낱말
const PERSONA = /^[a-z0-9-]{1,40}$/
export const FOLDER_NAME_MAX = 40
export const DESK_SESSIONS_MAX = 500 // 한 번에 옮기는 · 바꾸는 세션
export const SESSION_ID = /^[A-Za-z0-9-]{1,80}$/ // apps/core-api/src/sessions.ts의 ID와 같음

export const isTypedFolderId = (v: unknown): v is string => typeof v === 'string' && TYPED_ID.test(v) && !RESERVED.has(v)
export const isFolderId = (v: unknown): v is string => isTypedFolderId(v) || (typeof v === 'string' && DRAWN_ID.test(v))
export const isPersonaId = (v: unknown): v is string => typeof v === 'string' && PERSONA.test(v)

// 거절. 글에 폴더 이름 · 세션 id를 싣지 않는다 (SF12). 400 = 요청이 틀림, 409 = 지금 있는 것과 부딪힘
export class DeskProblem extends Error {
  status: 400 | 409
  constructor(status: 400 | 409, message: string) {
    super(message)
    this.status = status
  }
}

// 이름 다듬기: 앞뒤 빈칸을 걷고 NFC로 (맥에서 붙여 넣은 풀린 자모가 다른 이름이 되지 않게)
export const tidyFolderName = (raw: string) => raw.trim().normalize('NFC')

// 이름의 문제 한 줄, 괜찮으면 null. self = 이름을 바꾸는 폴더 자신
export function folderNameProblem(desk: Pick<SessionDesk, 'folders'>, raw: string, self?: string): string | null {
  const shape = nameShape(raw)
  if (shape) return shape
  const name = tidyFolderName(raw)
  return desk.folders.some((f) => f.id !== self && f.name === name) ? SAME_NAME : null
}
const SAME_NAME = '같은 이름의 폴더가 있다'
function nameShape(raw: string): string | null {
  const name = tidyFolderName(raw)
  if (name === '') return '폴더 이름을 적는다'
  if ([...name].length > FOLDER_NAME_MAX) return `폴더 이름은 ${FOLDER_NAME_MAX}자까지`
  return hasBadChar(name) || /\p{Cs}/u.test(name) ? '폴더 이름에 쓸 수 없는 글자가 있다' : null
}

// ── 세션이 어느 폴더에 드나 ──

export const keyOf = (s: SessionKey) => `${s.root}/${s.id}`

export interface Placed {
  state: SessionState
  folder: string | null // 풀린 값: 옮긴 폴더 → 저장소의 폴더 → 없음
  persona: string | null // 그 폴더의 페르소나 (known에 없으면 null)
  moved: boolean // 저장소를 따르지 않고 따로 옮겨 둔 세션인가
  archivedAt: string | null
  reopened: boolean // 보관한 뒤에 새 줄이 생겼나
}

// 목록의 줄(root · id · last)에 자리를 붙인다. 목록에서 뺀 저장소 · desk에 없는 저장소의 세션은 나오지 않는다
export function rowsOf<T extends SessionKey & { last: string }>(files: readonly T[], desk: SessionDesk, known?: ReadonlySet<string>): (T & Placed)[] {
  const repos = new Map(desk.repos.filter((r) => r.listed).map((r) => [r.name, r]))
  const folders = new Map(desk.folders.map((f) => [f.id, f]))
  const marks = new Map(desk.marks.map((m) => [keyOf(m), m]))
  const at = (id: string | null | undefined) => (id ? folders.get(id) : undefined)
  return files.flatMap((f) => {
    const repo = repos.get(f.root)
    if (!repo) return []
    const mark = marks.get(keyOf(f))
    const own = at(mark?.folder)
    const folder = own ?? at(repo.folder)
    const persona = folder?.persona ?? null
    const archivedAt = mark?.archivedAt ?? null
    return [
      {
        ...f,
        state: mark?.state ?? 'live',
        folder: folder?.id ?? null,
        persona: persona !== null && known && !known.has(persona) ? null : persona,
        moved: own !== undefined,
        archivedAt,
        reopened: mark?.state === 'archived' && archivedAt !== null && Date.parse(f.last) > Date.parse(archivedAt),
      },
    ]
  })
}

// 기록 파일이 사라진 표시 (목록에서 뺀 저장소의 것은 세지 않는다)
export function lostMarks(files: readonly SessionKey[], desk: SessionDesk): SessionMark[] {
  const have = new Set(files.map(keyOf))
  const listed = new Set(desk.repos.filter((r) => r.listed).map((r) => r.name))
  return desk.marks.filter((m) => listed.has(m.root) && !have.has(keyOf(m)))
}

// 폴더를 지울 때 옮겨질 것의 수: 저절로 들어오던 저장소 · 따로 옮겨 둔 세션. folder-remove의 본문에 그대로 싣는다 (SF6)
export function contentsOf(desk: SessionDesk, id: string): { repos: number; moved: number } {
  return { repos: desk.repos.filter((r) => r.folder === id).length, moved: desk.marks.filter((m) => m.folder === id).length }
}

// 저절로 뽑는 id: 쓰지 않은 두 자 가운데 하나, 두 자가 다 찼으면 세 자. used에는 지운 폴더도 든다. 고르기는 random(0 이상 n 미만의 정수)이 한다
export function drawFolderId(used: ReadonlySet<string>, random: (n: number) => number): string {
  for (const width of [2, 3]) {
    const free = Array.from({ length: 16 ** width }, (_, i) => i.toString(16).padStart(width, '0')).filter((id) => !used.has(id))
    if (free.length) return free[random(free.length)]
  }
  throw new DeskProblem(409, '뽑을 수 있는 폴더 id가 남지 않았다')
}

// ── 고치기: 앞의 desk → 뒤의 desk. 하나라도 틀리면 DeskProblem을 던지고 아무것도 바뀌지 않는다 ──

export interface DeskTools {
  now: string // ISO
  random: (n: number) => number
  exists?: (s: SessionKey) => boolean // 지금 있는 기록인가. 주면 "기록도 표시도 없는 세션"을 거절한다 (서버는 꼭 준다 — SF7)
}

export function changeDesk(desk: SessionDesk, change: DeskChange, tools: DeskTools): { desk: SessionDesk; made: string | null } {
  switch (change.action) {
    case 'folder-add':
      return addFolder(desk, change.body, tools)
    case 'folder-rename': {
      const { id, name } = change.body
      needFolder(desk, id)
      needName(desk, name, id)
      return only({ ...desk, folders: desk.folders.map((f) => (f.id === id ? { ...f, name: tidyFolderName(name) } : f)) })
    }
    case 'folder-persona': {
      const { id, persona } = change.body
      needFolder(desk, id)
      needPersona(persona)
      return only({ ...desk, folders: desk.folders.map((f) => (f.id === id ? { ...f, persona } : f)) })
    }
    case 'folder-remove':
      return only(removeFolder(desk, change.body))
    case 'repo-folder': {
      const { root, folder } = change.body
      needRepo(desk, root)
      if (folder !== null) needFolder(desk, folder)
      // 따라가던 세션만 옮겨 간다. 따로 옮긴 표시는 새 폴더와 같아져도 남긴다 — 저장소를 다시 바꿨을 때 사용자가 둔 자리에 있게
      return only({ ...desk, repos: desk.repos.map((r) => (r.name === root ? { ...r, folder } : r)) })
    }
    case 'session-move':
      if (change.body.folder !== null) needFolder(desk, change.body.folder)
      return only(markSessions(desk, change.body.sessions, { folder: change.body.folder }, tools))
    case 'session-state':
      return only(markSessions(desk, change.body.sessions, { state: change.body.state }, tools))
  }
}

const only = (desk: SessionDesk) => ({ desk, made: null })

function needFolder(desk: SessionDesk, id: string) {
  if (!desk.folders.some((f) => f.id === id)) throw new DeskProblem(400, desk.gone.includes(id) ? '지워진 폴더다' : '없는 폴더다')
}
function needRepo(desk: SessionDesk, root: string) {
  if (!desk.repos.some((r) => r.name === root)) throw new DeskProblem(400, '등록되지 않은 저장소다')
}
function needName(desk: SessionDesk, name: string, self?: string) {
  const why = folderNameProblem(desk, name, self)
  if (why) throw new DeskProblem(why === SAME_NAME ? 409 : 400, why)
}
function needPersona(persona: string | null) {
  if (persona !== null && !isPersonaId(persona)) throw new DeskProblem(400, '페르소나 id의 꼴이 아니다')
}

// 저장소를 함께 고르면 한 번의 쓰기로 이어진다 — 되돌리기도 하나
function addFolder(desk: SessionDesk, { name, persona = null, id, repos = [] }: DeskBodies['folder-add'], tools: DeskTools) {
  needName(desk, name)
  needPersona(persona)
  const used = new Set([...desk.folders.map((f) => f.id), ...desk.gone])
  if (id !== undefined && !isTypedFolderId(id)) throw new DeskProblem(400, '폴더 id는 영어 소문자로 시작하는 소문자 · 숫자 · 붙임표 24자까지 (manage · settings · new · archived는 안 됨)')
  if (id !== undefined && used.has(id)) throw new DeskProblem(409, '이미 있거나 전에 쓴 적 있는 폴더 id다')
  for (const root of repos) needRepo(desk, root)
  const made = id ?? drawFolderId(used, tools.random)
  return {
    desk: {
      ...desk,
      folders: [...desk.folders, { id: made, name: tidyFolderName(name), persona, position: nextPosition(desk) }],
      repos: desk.repos.map((r) => (repos.includes(r.name) ? { ...r, folder: made } : r)),
    },
    made,
  }
}
const nextPosition = (desk: SessionDesk) => desk.folders.reduce((max, f) => Math.max(max, f.position), 0) + 1

// to가 폴더면 안의 저장소 · 세션이 모두 그리로. null이면 옮겨 둔 세션은 자기 저장소의 폴더로 돌아가고, 저장소는 폴더 없음이 된다 (기획안 4-3절)
function removeFolder(desk: SessionDesk, { id, to, repos: sawRepos, moved: sawMoved }: DeskBodies['folder-remove']): SessionDesk {
  needFolder(desk, id)
  if (to === id) throw new DeskProblem(400, '지울 폴더로는 보낼 수 없다')
  if (to !== null) needFolder(desk, to)
  const now = contentsOf(desk, id)
  if (now.repos !== sawRepos || now.moved !== sawMoved) throw new DeskProblem(409, '그사이 바뀌었다 — 폴더 안의 수를 다시 본다')
  const repos = desk.repos.map((r) => (r.folder === id ? { ...r, folder: to } : r))
  const own = new Map(repos.map((r) => [r.name, r.folder]))
  const marks = desk.marks.map((m) => (m.folder === id ? { ...m, folder: to === own.get(m.root) ? null : to } : m)).filter(isKept)
  return { folders: desk.folders.filter((f) => f.id !== id), gone: [...desk.gone, id], repos, marks }
}

// 기본값(저장소를 따름 + Live)과 같아진 표시는 남기지 않는다
const isKept = (m: SessionMark) => m.state === 'archived' || m.folder !== null

function markSessions(desk: SessionDesk, sessions: readonly SessionKey[], change: { folder?: string | null; state?: SessionState }, tools: DeskTools): SessionDesk {
  const own = new Map(desk.repos.map((r) => [r.name, r.folder]))
  const marks = new Map(desk.marks.map((m) => [keyOf(m), m]))
  for (const { root, id } of sessions) {
    needRepo(desk, root)
    const key = keyOf({ root, id })
    const old = marks.get(key)
    if (!old && tools.exists && !tools.exists({ root, id })) throw new DeskProblem(400, '없는 세션이 들어 있다')
    const state = change.state ?? old?.state ?? 'live'
    // 저장소와 같은 폴더를 고르면 따르는 것으로 본다
    const folder = change.folder === undefined ? (old?.folder ?? null) : change.folder === own.get(root) ? null : change.folder
    const next: SessionMark = { root, id, folder, state, archivedAt: state === 'live' ? null : (old?.archivedAt ?? tools.now) }
    if (isKept(next)) marks.set(key, next)
    else marks.delete(key)
  }
  return { ...desk, marks: [...marks.values()] }
}

// ── 견주기 ──

const by = <T>(key: (v: T) => string) => (a: T, b: T) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0)

// 차례를 맞춘 desk — 읽기 · 쓰기의 답이 늘 같은 차례로 나간다
export function sortedDesk(d: SessionDesk): SessionDesk {
  return {
    folders: [...d.folders].sort((a, b) => a.position - b.position || by<SessionFolder>((f) => f.id)(a, b)),
    gone: [...d.gone].sort(),
    repos: d.repos, // 등록한 차례 그대로
    marks: [...d.marks].sort(by(keyOf)),
    ...(d.away ? { away: d.away } : {}),
  }
}

const folderLine = (f: SessionFolder) => JSON.stringify([f.id, f.name, f.persona, f.position])
const repoLine = (r: SessionRepo) => JSON.stringify([r.name, r.folder, r.listed])
const markLine = (m: SessionMark) => JSON.stringify([m.root, m.id, m.folder, m.state, m.archivedAt])

export interface DeskDiff {
  saveFolders: SessionFolder[] // 새것 · 바뀐 것 · 되살린 것
  trashFolders: string[] // 지운 때를 적을 것
  dropFolders: string[] // 줄을 없앨 것 — 만들기를 되돌릴 때만
  saveRepos: SessionRepo[]
  saveMarks: SessionMark[]
  dropMarks: SessionMark[]
}

// 앞 → 뒤로 가려면 DB에서 바꿀 줄
export function diffDesk(from: SessionDesk, to: SessionDesk): DeskDiff {
  const had = { folders: new Set(from.folders.map(folderLine)), repos: new Set(from.repos.map(repoLine)), marks: new Set(from.marks.map(markLine)) }
  const live = new Set(to.folders.map((f) => f.id))
  const gone = new Set(to.gone)
  const left = new Set(to.marks.map(keyOf))
  const away = from.folders.map((f) => f.id).filter((id) => !live.has(id))
  return {
    saveFolders: to.folders.filter((f) => !had.folders.has(folderLine(f))),
    trashFolders: away.filter((id) => gone.has(id)),
    dropFolders: away.filter((id) => !gone.has(id)),
    saveRepos: to.repos.filter((r) => !had.repos.has(repoLine(r))),
    saveMarks: to.marks.filter((m) => !had.marks.has(markLine(m))),
    dropMarks: from.marks.filter((m) => !left.has(keyOf(m))),
  }
}

export const sameDesk = (a: SessionDesk, b: SessionDesk) => {
  const line = (d: SessionDesk) => JSON.stringify([d.folders.map(folderLine).sort(), [...d.gone].sort(), d.repos.map(repoLine).sort(), d.marks.map(markLine).sort()])
  return line(a) === line(b)
}
