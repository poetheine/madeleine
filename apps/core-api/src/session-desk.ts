// 세션 폴더의 길 (이슈 #138, docs/plan/plan-persona-sessions.md 4절 · docs/security/security-session-folders.md SF1 ~ SF12).
//   GET  /api/agents/session-desk          폴더 · 지운 id · 저장소마다 들어갈 폴더 · 세션 표시
//   POST /api/agents/session-desk/<동작>    DESK_ACTIONS 여덟만 — 폴더 만들기(저장소까지 한 번에) · 이름 · 페르소나 · 지우기, 저장소의 폴더, 세션 옮기기 · 상태, 되돌리기
// 규칙은 @madeleine/db/session-desk의 순수 함수(화면도 같은 것을 쓴다), DB는 @madeleine/db의 전용 함수 둘. 여기는 문 · 본문의 꼴 · 있는 세션인지 · 되돌리기 표.
// 쓰기의 문은 앞(parts/session-desk.ts의 선언)과 길 안에서 두 번: 엄한 판정(이 화면에서 누른 것만) + 쓰는 사이트인지 직접 본다. MADELEINE_DB_WRITE로 열리지 않는다 (SF1).
// 세션 목록(/agents/sessions)은 이 길을 부르지 않는다 — DB가 멎어도 목록은 뜬다 (SF9).
// 오류는 여기서 모두 잡아 까닭 낱말만 준다. 폴더 이름 · 세션 id · DB 오류 글을 응답 · 콘솔에 옮기지 않는다 — 이 파일에는 console이 없다 (SF12).
// 기록 파일에는 쓰지 않는다. 있는 세션인지는 파일 이름만 본다.
// 저장소(세션 자리)의 이름 · 경로는 세션 목록과 같은 곳(session-source.ts의 sessionSource)에서 부를 때마다 받는다 — 판마다 다른 것은 그 파일 하나다.
// 세션 기록이 꺼져 있으면(받은 사람의 판에서 config.json에 sessions 칸이 없음) 모든 길이 꺼짐(404)이다
import { randomBytes, randomInt } from 'node:crypto'
import { changeSessionDesk, readSessionDesk, type Db } from '@madeleine/db'
import {
  changeDesk,
  DESK_ACTIONS,
  DESK_SESSIONS_MAX,
  DeskProblem,
  keyOf,
  sameDesk,
  SESSION_ID,
  type DeskAction,
  type DeskAnswer,
  type DeskChange,
  type DeskProblemBody,
  type SessionDesk,
  type SessionKey,
} from '@madeleine/db/session-desk'
import type { Context } from 'hono'
import type { Road } from '@madeleine/gate'
import { readCapped } from './gate/read-capped.ts'
import { strictDenyReason } from './gate/same-screen.ts'
import { dbErrorOf, hasDbCode, readWithin, within, WRITE_TIMEOUT, type DbFail } from './common/db-deadline.ts'
import { sessionIds, type SessionPlaces, type SessionSource } from './sessions.ts'
import type { Site } from './site.ts'

// ── 문 (SF1 · SF2) ──

export const DESK_PATH = '/api/agents/session-desk'
const DESK_WRITE_RE = new RegExp(`^${DESK_PATH}/(?:${DESK_ACTIONS.join('|')})$`)
export const isDeskWrite = (method: string, path: string) => method.toUpperCase() === 'POST' && DESK_WRITE_RE.test(path)
export const DESK_TEAM_REASON = '세션 폴더 고치기는 쓰는 사이트에서만 — 개발 사이트는 늘 거절한다 (MADELEINE_DB_WRITE로 열리지 않음)'
export const deskDenyReason = (site: Site, secFetchSite: string | undefined, origin: string | undefined, origins: Set<string>): string | null =>
  strictDenyReason(secFetchSite, origin, origins) ?? (site.id === 'author' ? null : DESK_TEAM_REASON)

// ── 저장소 ──

type Change<T> = T & { before: SessionDesk; desk: SessionDesk }
export interface DeskStore {
  read: (roots: readonly string[], deadline: number) => Promise<SessionDesk>
  // decide가 던지면 아무것도 바꾸지 않고 그대로 던진다
  change: <T extends { desk: SessionDesk }>(roots: readonly string[], decide: (now: SessionDesk) => T, deadline: number) => Promise<Change<T>>
}
export const dbDeskStore = (db: Db): DeskStore => ({
  read: (roots, deadline) => readSessionDesk(db, roots, deadline),
  change: (roots, decide, deadline) => changeSessionDesk(db, roots, decide, deadline),
})

// ── 본문의 꼴 (SF2 · SF7): 모르는 칸 · 빠진 칸 · 다른 형은 400. 값의 규칙은 changeDesk가 본다 ──

export const DESK_BODY_MAX = 64 * 1024
const UNDO_RE = /^[0-9a-f]{32}$/

const bad = (why: string) => new DeskProblem(400, why)
type Raw = Record<string, unknown>
const isRaw = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v)
const isText = (v: unknown): v is string => typeof v === 'string'
const isTextOrNull = (v: unknown): v is string | null => v === null || typeof v === 'string'
const isCount = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0
const isNames = (v: unknown) => Array.isArray(v) && v.every(isText) && new Set(v).size === v.length
const isState = (v: unknown) => v === 'live' || v === 'archived'

type Check = (v: unknown) => boolean
const FIELDS: Record<DeskAction, { needs: Record<string, Check>; may?: Record<string, Check> }> = {
  'folder-add': { needs: { name: isText }, may: { persona: isTextOrNull, id: isText, repos: isNames } },
  'folder-rename': { needs: { id: isText, name: isText } },
  'folder-persona': { needs: { id: isText, persona: isTextOrNull } },
  'folder-remove': { needs: { id: isText, to: isTextOrNull, repos: isCount, moved: isCount } },
  'repo-folder': { needs: { root: isText, folder: isTextOrNull } },
  'session-move': { needs: { sessions: Array.isArray, folder: isTextOrNull } },
  'session-state': { needs: { sessions: Array.isArray, state: isState } },
  undo: { needs: { undo: (v) => isText(v) && UNDO_RE.test(v) } },
}

function checkSessions(list: unknown[]) {
  if (!list.length) throw bad('고른 세션이 없다')
  if (list.length > DESK_SESSIONS_MAX) throw bad(`한 번에 ${DESK_SESSIONS_MAX}개까지`)
  const seen = new Set<string>()
  for (const s of list) {
    if (!isRaw(s) || Object.keys(s).length !== 2 || !isText(s.root) || !isText(s.id) || !SESSION_ID.test(s.id)) throw bad('세션은 root · id 둘로 적는다')
    const key = keyOf({ root: s.root, id: s.id })
    if (seen.has(key)) throw bad('같은 세션이 두 번 들어 있다')
    seen.add(key)
  }
}

export function parseDeskBody(action: DeskAction, text: string): DeskChange | { action: 'undo'; body: { undo: string } } {
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    throw bad('본문이 JSON이 아니다')
  }
  if (!isRaw(body)) throw bad('본문은 객체 하나다')
  const { needs, may = {} } = FIELDS[action]
  for (const key of Object.keys(body)) if (!Object.hasOwn(needs, key) && !Object.hasOwn(may, key)) throw bad('모르는 칸이 있다')
  for (const [key, ok] of Object.entries(needs)) if (!Object.hasOwn(body, key) || !ok(body[key])) throw bad(`${key} 칸이 없거나 꼴이 다르다`)
  for (const [key, ok] of Object.entries(may)) if (Object.hasOwn(body, key) && !ok(body[key])) throw bad(`${key} 칸의 꼴이 다르다`)
  if (action === 'session-move' || action === 'session-state') checkSessions(body.sessions as unknown[])
  return { action, body } as unknown as ReturnType<typeof parseDeskBody> // 칸마다 위에서 봤다
}

// ── 길 ──

export const DESK_READ_MS = 1500 // 화면의 한도 2초 안에 답한다 (SF9)
export const UNDO_MS = 10 * 60_000

type Deps = {
  site: Site
  origins: Set<string>
  store: DeskStore
  source: SessionSource // 세션 자리 (parts/session-desk.ts가 sessionSource()를 넘긴다, 시험은 지어낸 것 — SF14)
  now?: () => number
  readMs?: number
  writeMs?: number
}

export const DESK_OFF = '세션 기록이 꺼져 있다'
// 자리의 이름 차례: 읽은 것 · 적었는데 없는 것 (세션 목록과 같은 차례). 없는 폴더의 줄도 남는다 — 폴더 설정을 지우지 않는다
const rootsOf = (p: SessionPlaces) => [...new Set([...Object.keys(p.roots), ...p.missing])]

const failWords = (f: DbFail) => (f.kind === 'missing' ? '세션 폴더 표가 아직 없다 (마이그레이션 전)' : f.kind === 'down' ? 'DB에 닿지 못했다' : `DB가 거절했다 (${f.why})`)

export function mountSessionDesk(app: Road, d: Deps) {
  const source = d.source
  const now = d.now ?? Date.now
  // 마지막 쓰기 하나의 앞뒤. 메모리에만 — API를 다시 켜면 되돌릴 수 없다 (SF8)
  let last: { token: string; until: number; before: SessionDesk; after: SessionDesk } | null = null
  // 이 프로세스 안의 쓰기도 하나씩 — 표가 늘 가장 나중 쓰기의 것이게
  let line: Promise<unknown> = Promise.resolve()
  const inLine = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = line.then(fn, fn)
    line = run.catch(() => undefined)
    return run
  }

  const answer = (c: Context, body: SessionDesk | DeskAnswer | DeskProblemBody, status: 200 | 400 | 403 | 404 | 409 | 413 | 503 = 200) => {
    c.header('Cache-Control', 'no-store')
    return c.json(body, status)
  }
  const failed = (c: Context, e: unknown) => {
    if (e instanceof DeskProblem) return answer(c, { detail: e.message }, e.status)
    if (hasDbCode(e, '23505')) return answer(c, { detail: '그사이 바뀌었다 — 다시 읽는다' }, 409)
    if (hasDbCode(e, WRITE_TIMEOUT) || hasDbCode(e, '55P03') || hasDbCode(e, '57014')) return answer(c, { detail: '제때 끝나지 않았다 — 다시 읽어 확인한다' }, 503)
    return answer(c, { detail: failWords(dbErrorOf(e)) }, 503)
  }

  app.get('/agents/session-desk', async (c) => {
    if (source.kind !== 'on') return answer(c, { detail: DESK_OFF }, 404)
    const ms = d.readMs ?? DESK_READ_MS
    const r = await readWithin(async () => d.store.read(rootsOf(await source.places()), Date.now() + ms), ms)
    return r.kind === 'rows' ? answer(c, r.rows) : answer(c, { detail: failWords(r) }, 503)
  })

  // 고른 세션이 지금 있는 기록인가 — 닿는 저장소의 파일 이름만 모은다 (적었는데 없는 폴더의 세션은 없다)
  async function existing(p: SessionPlaces, sessions: readonly SessionKey[]): Promise<(s: SessionKey) => boolean> {
    const asked = new Set(sessions.map((s) => s.root))
    const ids = new Map(await Promise.all(Object.keys(p.roots).filter((r) => asked.has(r)).map(async (r) => [r, await sessionIds(p.projects, p.roots, r)] as const)))
    return (s) => ids.get(s.root)?.has(s.id) ?? false
  }

  async function write(p: SessionPlaces, parsed: ReturnType<typeof parseDeskBody>): Promise<DeskAnswer> {
    const roots = rootsOf(p)
    const save = <T extends { desk: SessionDesk }>(decide: (desk: SessionDesk) => T) => within((deadline) => d.store.change(roots, decide, deadline), d.writeMs)
    if (parsed.action === 'undo') {
      const held = last
      if (!held || held.token !== parsed.body.undo || now() > held.until) throw new DeskProblem(409, '되돌릴 수 없다 — 그 뒤에 바뀌었거나 시간이 지났다')
      const done = await save((desk) => {
        if (!sameDesk(desk, held.after)) throw new DeskProblem(409, '되돌릴 수 없다 — 그 뒤에 바뀌었거나 시간이 지났다')
        return { desk: held.before }
      })
      last = null
      return { desk: done.desk, made: null, undo: null }
    }
    const exists = 'sessions' in parsed.body ? await existing(p, parsed.body.sessions) : undefined
    const done = await save((desk) => changeDesk(desk, parsed, { now: new Date(now()).toISOString(), random: randomInt, exists }))
    if (sameDesk(done.before, done.desk)) return { desk: done.desk, made: null, undo: null } // 바뀐 것이 없으면 앞 표를 그대로 둔다
    last = { token: randomBytes(16).toString('hex'), until: now() + UNDO_MS, before: done.before, after: done.desk }
    return { desk: done.desk, made: done.made, undo: last.token }
  }

  for (const action of DESK_ACTIONS)
    app.post(`/agents/session-desk/${action}`, async (c) => {
      const denied = deskDenyReason(d.site, c.req.header('sec-fetch-site'), c.req.header('origin'), d.origins)
      if (denied) return answer(c, { detail: denied }, 403)
      if (source.kind !== 'on') return answer(c, { detail: DESK_OFF }, 404)
      try {
        if (!/^application\/json\s*(;|$)/i.test(c.req.header('content-type') ?? '')) throw bad('본문은 application/json으로 보낸다')
        const text = await readCapped(c.req.raw, DESK_BODY_MAX)
        if (text === null) return answer(c, { detail: '본문은 64KB까지' }, 413)
        const parsed = parseDeskBody(action, text)
        return answer(c, await inLine(async () => write(await source.places(), parsed)))
      } catch (e) {
        return failed(c, e)
      }
    })
}
