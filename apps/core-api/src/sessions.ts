// Claude Code 세션 기록 읽기 (docs/spec/spec-conversation-viewers.md 7-2 ㉯-서버의 계약): 읽기만.
// Claude Code는 세션마다 ~/.claude/projects/<작업 폴더 경로의 글자 · 숫자 밖을 '-'로 바꾼 이름>/<세션 id>.jsonl 에 한 줄 한 사건을 쌓는다.
// 등록된 폴더의 것만, 이름(root)으로만 고른다 — 화면은 경로를 보내지도 받지도 않는다. 어느 폴더가 등록되었나는 판마다 다르다(session-source.ts).
// 비밀처럼 보이는 자리는 보내기 전에 가린다(@madeleine/db/secrets — 화면이 한 번 더 가린다).
// 지킬 것: 세션의 글 · 파일 경로를 서버 기록 · 오류 응답에 싣지 않는다 (까닭 낱말만). 30MB 파일을 통째로 올리지 않고 줄 단위로 흘려 읽는다
import { constants, createReadStream } from 'node:fs'
import { type FileHandle, lstat, open, readdir, realpath, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { hasBadChar } from '@madeleine/db/links'
import { maskSecrets } from '@madeleine/db/secrets'
import type { SessionsConfig } from '@madeleine/db/session-places'
import type { Road } from '@madeleine/gate'

export const PROJECTS = join(homedir(), '.claude', 'projects')
const ID = /^[A-Za-z0-9-]{1,80}$/
const NAME_MAX = 80 // 목록의 세션 이름 (자)
const MAX_PART = 20_000 // 조각 하나의 글 (자)
const MAX_LINE_BYTES = 16 * 1024 * 1024 // 이보다 긴 줄은 모으지 않고 건너뜀 (요청 덩어리 줄은 1MB 남짓)
const HEAD_BYTES = 256 * 1024 // 목록의 처음 때: 앞에서 이만큼만
const TAIL_BYTES = 1024 * 1024 // 목록의 마지막 때: 끝에서 이만큼만
const TALK = new Set(['user', 'assistant', 'system'])
const LOOKBACK = 200 // 겹침(같은 id)을 가를 때 앞으로 되돌아보는 파일 줄 수
// 줄에 있으면 그대로 실어 주는 표시 (화면이 접거나 가를 때). 참일 때만 싣는다
const FLAGS = ['isSidechain', 'isMeta', 'isCompactSummary', 'isVisibleInTranscriptOnly', 'isApiErrorMessage'] as const

// 작업 폴더 경로 → 프로젝트 폴더 이름. 이 PC에서 본 것: /Users/…/repos/blog → -Users-…-repos-blog
export const slug = (dir: string) => dir.replace(/[^A-Za-z0-9]/g, '-')
const WORKTREE = '--claude-worktrees-'
const WORKTREE_NAME = /^[A-Za-z0-9-]+$/

// 프로젝트 폴더 이름이 이 slug의 것인가: 꼭 같거나, 워크트리(<slug>--claude-worktrees-<글자 · 숫자 · 붙임표>) (plan-session-list 11-3 정한 것 2)
function belongsTo(name: string, s: string): boolean {
  if (name === s) return true
  return name.startsWith(s + WORKTREE) && WORKTREE_NAME.test(name.slice(s.length + WORKTREE.length))
}

// 등록 폴더(root) 하나가 읽는 프로젝트 폴더들의 realpath: 이름이 꼭 같은 폴더 + 그 워크트리 폴더 (11-3).
// 목록과 열기가 모두 이 함수로만 폴더를 고른다 (docs/security/security-session-worktrees.md 꼭 1).
// 지킴: 워크트리 폴더는 진짜 폴더만(심볼릭 링크 아님, Dirent로) · 모든 폴더의 realpath가 projects의 realpath 바로 아래 (꼭 3).
// 한 이름이 두 root에 맞으면(등록 폴더 하나가 다른 하나의 워크트리 자리) 더 긴 slug의 root 것만 — 섞이지 않게 (꼭 2).
// 건너뛴 폴더는 기록하지 않는다 (꼭 7). 시험에서 뿌리를 바꿔 끼울 수 있게 projects · roots를 받는다 — 환경 변수 길은 두지 않는다 (꼭 8)
export async function sessionDirs(projects: string, roots: Record<string, string>, root: string): Promise<string[]> {
  if (!Object.hasOwn(roots, root)) return []
  const mine = slug(roots[root])
  const slugs = Object.values(roots).map(slug)
  const owner = (name: string) => slugs.filter((s) => belongsTo(name, s)).sort((a, b) => b.length - a.length)[0]
  let names: string[]
  try {
    names = (await readdir(projects, { withFileTypes: true }))
      .filter((ent) => belongsTo(ent.name, mine) && owner(ent.name) === mine)
      // 꼭 같은 이름의 폴더는 지금처럼 받는다(링크면 아래 realpath 검사로), 워크트리 폴더는 진짜 폴더만
      .filter((ent) => (ent.name === mine ? ent.isDirectory() || ent.isSymbolicLink() : ent.isDirectory()))
      .map((ent) => ent.name)
  } catch {
    return []
  }
  let realProjects: string
  try {
    realProjects = await realpath(projects)
  } catch {
    return []
  }
  const out: string[] = []
  for (const name of names) {
    try {
      const real = await realpath(join(projects, name))
      if (dirname(real) !== realProjects || !(await stat(real)).isDirectory()) continue
      if (!out.includes(real)) out.push(real) // 꼭 같은 이름의 링크가 워크트리 폴더를 가리켜도 한 번만
    } catch {
      // 읽지 못한 폴더는 건너뜀
    }
  }
  return out
}

interface Picked {
  file: string // realpath
  size: number
  mtimeMs: number
}

// 고른 폴더(realDir, sessionDirs의 결과) 바로 안의 <id>.jsonl 하나를 확인한다 (꼭 4):
// lstat으로 링크가 아닌 보통 파일 · dirname(realpath(파일)) === realDir. 없으면 null, 거절이면 [400, 까닭 낱말]
async function checkFile(realDir: string, id: string): Promise<Picked | [400, string] | null> {
  const file = join(realDir, `${id}.jsonl`)
  let st
  try {
    st = await lstat(file)
  } catch {
    return null
  }
  if (st.isSymbolicLink()) {
    const real = await realpath(file).catch(() => null)
    return [400, real !== null && dirname(real) === realDir ? '파일이 아님' : '폴더 밖']
  }
  if (!st.isFile()) return [400, '파일이 아님']
  const real = await realpath(file)
  if (dirname(real) !== realDir) return [400, '폴더 밖']
  return { file: real, size: st.size, mtimeMs: st.mtimeMs }
}

// 같은 id가 여러 폴더에 있으면 나중에 고쳐진 하나 (11-3 정한 것 5, 꼭 5). 같은 때면 sessionDirs 차례의 앞 것 — 목록과 열기가 같은 규칙
const later = (a: Picked | undefined, b: Picked) => (!a || b.mtimeMs > a.mtimeMs ? b : a)

export interface SessionInfo {
  root: string
  id: string
  first: string // 처음 때 (ISO, 못 찾으면 고친 때)
  last: string // 마지막 때
  size: number // 바이트
  mtime: string // 파일을 고친 때
  name: string | null // 사람이 붙인 이름 → 없으면 역할 이름 → 없으면 null (nameOf)
}

export interface SessionPart {
  kind: 'text' | 'thinking' | 'tool_use' | 'tool_result' | 'image' | 'other'
  text?: string // image에는 없다. other는 원래 종류 이름만
  truncated?: true
  length?: number // 잘렸을 때 원래 길이 (자)
  name?: string // tool_use: 도구 이름
  id?: string // tool_use: 부름 id
  toolUseId?: string // tool_result: 어느 부름의 결과인지
  isError?: true // tool_result: 도구가 실패로 돌려줌
  hidden?: number // 보내기 전에 가린 곳 수 (가렸을 때만)
}

export interface SessionLine {
  line: number // 파일의 몇째 줄 (0부터)
  type: 'user' | 'assistant' | 'system'
  ts: string | null
  subtype?: string // system 줄의 갈래 (turn_duration · compact_boundary …)
  parts: SessionPart[]
  // 에이전트가 일하는 도중에 들어온 글 (18절). human만 type 'user', 나머지는 'system'.
  // 턴 맨 앞의 사람 줄도 사람이 아니면 'system' + peer · task · other (plan-session-list 11-4 — 사람이면 칸 없음)
  queued?: 'human' | 'peer' | 'task' | 'other'
  isSidechain?: true
  isMeta?: true
  isCompactSummary?: true
  isVisibleInTranscriptOnly?: true
  isApiErrorMessage?: true
}

// ── 목록 ──

function tsOf(text: string, fromEnd: boolean): string | null {
  const lines = text.split('\n')
  if (fromEnd) lines.reverse()
  for (const line of lines) {
    if (!line.trim()) continue
    try {
      const t = (JSON.parse(line) as { timestamp?: unknown }).timestamp
      if (typeof t === 'string' && !Number.isNaN(Date.parse(t))) return t
    } catch {
      // 잘린 줄 · 깨진 줄
    }
  }
  return null
}

// 링크를 따라가지 않고 연다 (검사와 열기 사이의 바꿔치기를 줄임 — 보안 검토의 하면 좋음). Windows에는 O_NOFOLLOW가 없다
const READ_NOFOLLOW = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0)

async function readSlice(file: string, start: number, length: number): Promise<string> {
  const fh = await open(file, READ_NOFOLLOW)
  try {
    const buf = Buffer.alloc(length)
    const { bytesRead } = await fh.read(buf, 0, length, start)
    return buf.subarray(0, bytesRead).toString('utf-8')
  } finally {
    await fh.close()
  }
}

// ── 세션 이름 (docs/security/security-session-folders.md SF10) ──
// Claude Code가 적는 줄: custom-title = 사람이 붙인 이름(claude -n · /rename), agent-name = 에이전트 이름, ai-title = 대화에서 지은 제목.
// 줄의 꼴은 내부 형식이다 — 칸 이름은 실제 기록으로 확인한 것이 아니고, 틀리거나 바뀌면 이름이 비고 id가 보일 뿐
const NAME_FIELD = { 'custom-title': 'customTitle', 'agent-name': 'agentName', 'ai-title': 'aiTitle' } as const
type NameType = keyof typeof NAME_FIELD
const NAME_NEEDLES = ['-title"', '-name"'] // 세 type의 끝 글자 — 글에 드문 '-'로 시작해야 빨리 훑는다

// 읽어 둔 조각에서 이름 줄의 글을 나온 차례대로 모은다. 글자 찾기는 거르기만 — 줄을 풀어 맨 위 칸의 type이 맞는 것만 (대화에 같은 글자가 들 수 있다)
function namesIn(slices: string[]): Record<NameType, string[]> {
  const out: Record<NameType, string[]> = { 'custom-title': [], 'agent-name': [], 'ai-title': [] }
  for (const text of slices)
    for (const needle of NAME_NEEDLES) {
      for (let at = text.indexOf(needle); at !== -1; ) {
        const start = text.lastIndexOf('\n', at) + 1
        const stop = text.indexOf('\n', at)
        const end = stop === -1 ? text.length : stop
        try {
          const o = JSON.parse(text.slice(start, end)) as Record<string, unknown> | null
          const type = o?.type
          if (o && typeof type === 'string' && Object.hasOwn(NAME_FIELD, type)) {
            const v = o[NAME_FIELD[type as NameType]]
            if (typeof v === 'string') out[type as NameType].push(v)
          }
        } catch {
          // 잘린 줄 · 깨진 줄
        }
        at = text.indexOf(needle, end)
      }
    }
  return out
}

// 나쁜 글자(제어 · 방향 · 폭 없는 글자 · 짝 없는 대리 글자)는 빈칸으로, 80자까지. 남는 것이 없으면 null
function cleanName(raw: string): string | null {
  const text = Array.from(raw.slice(0, 1000), (ch) => (hasBadChar(ch) || /\p{Cs}/u.test(ch) ? ' ' : ch)).join('').trim()
  return Array.from(text).slice(0, NAME_MAX).join('').trimEnd() || null
}

// 가장 나중의 custom-title → 없으면 agent-name. 지은 제목(ai-title)은 싣지 않고, 그것과 같은 custom-title도 버린다.
// agent-name은 그 저장소의 역할 이름일 때만 — 다른 것이 들 수 있다
export function nameOf(slices: string[], roles: readonly string[]): string | null {
  const found = namesIn(slices)
  // 같은 제목이 수백 번 적힌다 — 다듬기는 하나씩만
  const made = new Set([...new Set(found['ai-title'])].map(cleanName))
  const mine = found['custom-title'].map(cleanName).filter((n) => n !== null && !made.has(n))
  const role = found['agent-name'].filter((n) => roles.includes(n)).map(cleanName)
  return mine.at(-1) ?? role.at(-1) ?? null
}

// 등록 폴더 하나의 세션 파일들 — 그 root의 프로젝트 폴더들(sessionDirs)을 합친다. 파일은 열지 않는다.
// 파일마다 열기와 같은 검사(checkFile)를 거친 것만, 같은 id는 열기와 같은 규칙(later)으로 하나만 (꼭 4 · 5)
async function findSessions(projects: string, roots: Record<string, string>, root: string): Promise<Map<string, Picked>> {
  const found = new Map<string, Picked>()
  for (const dir of await sessionDirs(projects, roots, root)) {
    let ents
    try {
      ents = await readdir(dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const ent of ents) {
      // .jsonl 파일만 (링크 파일은 Dirent.isFile이 거짓) — 하위 폴더(하위 에이전트 기록 · 도구 결과)는 들어가지 않는다
      if (!ent.isFile() || !ent.name.endsWith('.jsonl')) continue
      const id = ent.name.slice(0, -'.jsonl'.length)
      if (!ID.test(id)) continue
      try {
        const picked = await checkFile(dir, id)
        if (picked && !Array.isArray(picked)) found.set(id, later(found.get(id), picked))
      } catch {
        // 읽지 못한 파일은 건너뜀
      }
    }
  }
  return found
}

// 지금 있는 세션의 id (세션 폴더의 쓰기가 "있는 기록인가"를 볼 때 — 목록과 같은 것, session-desk.ts)
export const sessionIds = async (projects: string, roots: Record<string, string>, root: string): Promise<Set<string>> => new Set((await findSessions(projects, roots, root)).keys())

// 등록 폴더 하나의 세션 목록. 이름은 이미 읽은 앞뒤 조각에서만 찾는다 — 파일을 더 읽지 않는다. roles = 그 저장소의 역할 이름.
// 응답 칸은 일곱 (SF11 — 폴더 이름 · 경로 · 이름이 어느 줄에서 왔는지는 싣지 않는다)
export async function listSessions(projects: string, roots: Record<string, string>, root: string, roles: readonly string[] = []): Promise<SessionInfo[]> {
  const out: SessionInfo[] = []
  for (const [id, { file, size, mtimeMs }] of await findSessions(projects, roots, root)) {
    try {
      const mtime = new Date(mtimeMs).toISOString()
      const head = await readSlice(file, 0, Math.min(HEAD_BYTES, size))
      const tailStart = Math.max(0, size - TAIL_BYTES)
      let tail = await readSlice(file, tailStart, size - tailStart)
      if (tailStart > 0) tail = tail.slice(tail.indexOf('\n') + 1) // 잘린 첫 줄 버림
      out.push({ root, id, first: tsOf(head, false) ?? mtime, last: tsOf(tail, true) ?? mtime, size, mtime, name: nameOf(tailStart > 0 ? [head, tail] : [tail], roles) })
    } catch {
      // 읽지 못한 파일은 건너뜀
    }
  }
  return out.sort((a, b) => b.mtime.localeCompare(a.mtime))
}

// ── 한 세션 읽기 ──

function cut(text: string): Pick<SessionPart, 'text' | 'truncated' | 'length'> {
  if (text.length <= MAX_PART) return { text }
  return { text: text.slice(0, MAX_PART), truncated: true, length: text.length }
}

type Block = { type?: unknown; [k: string]: unknown }

function partsOf(content: unknown): SessionPart[] {
  if (typeof content === 'string') return [{ kind: 'text', ...cut(content) }]
  if (!Array.isArray(content)) return []
  const out: SessionPart[] = []
  for (const b of content as Block[]) {
    if (!b || typeof b !== 'object') continue
    switch (b.type) {
      case 'text':
        out.push({ kind: 'text', ...cut(String(b.text ?? '')) })
        break
      case 'thinking':
        out.push({ kind: 'thinking', ...cut(String(b.thinking ?? '')) })
        break
      case 'tool_use': {
        const name = String(b.name ?? '')
        let input = ''
        try {
          input = JSON.stringify(b.input ?? {}, null, 2)
        } catch {
          input = '(입력을 글로 못 바꿈)'
        }
        out.push({ kind: 'tool_use', name, id: typeof b.id === 'string' ? b.id : undefined, ...cut(`${name}\n${input}`) })
        break
      }
      case 'tool_result': {
        // 결과가 배열이면 글 조각을 잇고, 그 안의 그림은 따로 그림 조각으로 (글은 싣지 않음)
        const inner = b.content
        const texts: string[] = []
        const extra: SessionPart[] = []
        if (typeof inner === 'string') texts.push(inner)
        else if (Array.isArray(inner))
          for (const x of inner as Block[]) {
            if (x?.type === 'text') texts.push(String(x.text ?? ''))
            else if (x?.type === 'image') extra.push({ kind: 'image' })
            else extra.push({ kind: 'other', text: String(x?.type ?? '?').slice(0, 40) })
          }
        out.push({
          kind: 'tool_result',
          toolUseId: typeof b.tool_use_id === 'string' ? b.tool_use_id : undefined,
          ...(b.is_error === true ? { isError: true as const } : {}),
          ...cut(texts.join('\n')),
        })
        out.push(...extra)
        break
      }
      case 'image':
        out.push({ kind: 'image' })
        break
      default:
        out.push({ kind: 'other', text: String(b.type ?? '?').slice(0, 40) })
    }
  }
  return out
}

type Queued = Record<string, unknown>

// 도중에 들어온 글이 담긴 칸 (attachment의 queued_command만)
function queuedOf(o: Record<string, unknown>): Queued | null {
  const a = o.type === 'attachment' ? (o.attachment as Queued | null | undefined) : null
  return a && typeof a === 'object' && a.type === 'queued_command' ? a : null
}

// 확실히 사람인 것만 사람. 나머지는 시스템 쪽
function queuedKind(o: Record<string, unknown>, a: Queued): NonNullable<SessionLine['queued']> {
  const from = (a.origin as { kind?: unknown } | null | undefined)?.kind
  if (from === 'peer') return 'peer'
  if (a.commandMode === 'task-notification' || from === 'task-notification') return 'task'
  return a.commandMode === 'prompt' && from === 'human' && !a.isMeta && a.humanTurn !== false && !FLAGS.some((f) => o[f]) ? 'human' : 'other'
}

// 글과 때만 내보낸다 (attachment의 다른 칸은 싣지 않는다). 때는 보낸 때 — 자리(파일 차례)보다 앞설 수 있다
function toQueued(no: number, o: Record<string, unknown>, a: Queued): SessionLine | null {
  const parts = partsOf(a.prompt)
  if (parts.length === 0) return null
  const queued = queuedKind(o, a)
  const ts = [a.timestamp, o.timestamp].find((t): t is string => typeof t === 'string' && !Number.isNaN(Date.parse(t)))
  return { line: no, type: queued === 'human' ? 'user' : 'system', ts: ts ?? null, queued, parts }
}

// 같은 글인지 가르는 id: 도중 글은 source_uuid, user 줄은 uuid
function sameId(o: Record<string, unknown>): { id: string; queued: boolean } | null {
  const a = queuedOf(o)
  const id = a ? a.source_uuid : o.type === 'user' ? o.uuid : undefined
  return typeof id === 'string' && id ? { id, queued: a !== null } : null
}

// 사람 줄에 origin 칸을 적는 판 (2.1.234에 이미 있다 — 칸 이름 · 개수만 셈).
// 이보다 앞선 판 · 판이 없는 줄은 origin 없이 와도 사람의 글일 수 있어 지금처럼 사람으로 둔다
const ORIGIN_SINCE = [2, 1, 234]
function writesOrigin(version: unknown): boolean {
  if (typeof version !== 'string') return false
  const v = version.split('.').map((x) => Number.parseInt(x, 10))
  if (v.length < 3 || v.some((x) => Number.isNaN(x))) return false
  for (let i = 0; i < 3; i++) if (v[i] !== ORIGIN_SINCE[i]) return v[i] > ORIGIN_SINCE[i]
  return true
}

// origin 없이 와도 사람이 친 꼴: `!` 셸 명령의 입력 · 사람이 부른 로컬 슬래시 명령 (글 머리 꼬리표 이름으로만 가른다)
const TYPED = /^\s*<(bash-input|command-name)>/

// 턴 맨 앞의 사람 줄 가르기 (plan-session-list 11-4): 확실히 사람인 것만 사람. undefined면 지금처럼 그대로
function userKind(o: Record<string, unknown>, parts: SessionPart[]): SessionLine['queued'] {
  if (parts.some((p) => p.kind === 'tool_result')) return undefined // 도구 결과 줄은 그대로
  const origin = o.origin
  if (origin !== undefined && origin !== null) {
    const from = typeof origin === 'object' ? (origin as { kind?: unknown }).kind : undefined
    if (from === 'human') return undefined
    if (from === 'peer') return 'peer'
    if (from === 'task-notification') return 'task'
    return 'other'
  }
  if (!writesOrigin(o.version)) return undefined // 옛 기록
  if (o.isMeta === true || o.isCompactSummary === true) return undefined // 화면이 이미 시스템 쪽에 둔다 (메타 · 요약 꼬리표)
  const first = parts.find((p) => p.kind === 'text')?.text ?? ''
  return TYPED.test(first) ? undefined : 'other'
}

function toLine(no: number, o: Record<string, unknown>): SessionLine | null {
  const a = queuedOf(o)
  if (a) return toQueued(no, o, a)
  const type = o.type
  if (typeof type !== 'string' || !TALK.has(type)) return null
  const message = o.message as { content?: unknown } | undefined
  // 사람 · 어시스턴트는 message.content에, 시스템은 줄의 content(글자)에 담긴다 (없는 갈래도 있다 — 조각 0개)
  const parts = partsOf(type === 'system' ? o.content : message?.content)
  const queued = type === 'user' ? userKind(o, parts) : undefined
  const out: SessionLine = { line: no, type: queued ? 'system' : (type as SessionLine['type']), ts: typeof o.timestamp === 'string' ? o.timestamp : null, parts }
  if (queued) out.queued = queued
  if (type === 'system' && typeof o.subtype === 'string') out.subtype = o.subtype.slice(0, 40)
  for (const f of FLAGS) if (o[f] === true) out[f] = true
  return out
}

// 줄 단위로 흘려 읽기. from 앞의 줄은 줄바꿈만 세고 모으지 않는다. MAX_LINE_BYTES보다 긴 줄도 모으지 않는다 (buf: null)
async function* readLines(file: string | FileHandle, from: number) {
  // 열린 파일(FileHandle)이면 그것으로 흘려 읽고 닫는 것은 연 쪽이 한다
  const stream = typeof file === 'string' ? createReadStream(file, { highWaterMark: 256 * 1024 }) : file.createReadStream({ highWaterMark: 256 * 1024, autoClose: false, start: 0 })
  let no = 0
  let pieces: Buffer[] = []
  let size = 0
  let over = false
  for await (const chunk of stream as AsyncIterable<Buffer>) {
    let start = 0
    while (start < chunk.length) {
      const nl = chunk.indexOf(10, start)
      const end = nl === -1 ? chunk.length : nl
      if (no >= from && !over && end > start) {
        if (size + (end - start) > MAX_LINE_BYTES) {
          over = true
          pieces = []
          size = 0
        } else {
          pieces.push(chunk.subarray(start, end))
          size += end - start
        }
      }
      if (nl === -1) break
      yield { no, buf: no >= from && !over ? Buffer.concat(pieces, size) : null, complete: true }
      no++
      pieces = []
      size = 0
      over = false
      start = nl + 1
    }
  }
  // 줄바꿈 없이 끝난 마지막 조각: 지금 쓰이는 중인 줄일 수 있다
  if (size > 0) yield { no, buf: Buffer.concat(pieces, size), complete: false }
}

export async function readSession(file: string | FileHandle, from: number, limit: number) {
  const lines: SessionLine[] = []
  let next: number | null = null
  let end = 0 // 끝까지 다 쓰인 줄 수 (덜 쓰인 마지막 줄은 빼고) — 도는 세션을 나중에 이어 읽을 자리
  const seen = new Map<string, boolean>() // id → 도중 글이었나. 도중 글과 user 줄이 같은 id면 먼저 온 것만
  for await (const { no, buf, complete } of readLines(file, Math.max(0, from - LOOKBACK))) {
    if (complete) end = no + 1
    if (!buf) continue
    if (no < from && !buf.includes('"queued_command"') && !buf.includes('"type":"user"')) continue
    let o: unknown
    try {
      o = JSON.parse(buf.toString('utf-8'))
    } catch {
      continue // 깨진 줄 · 덜 쓰인 줄
    }
    if (!o || typeof o !== 'object') continue
    const line = toLine(no, o as Record<string, unknown>)
    if (!line) continue
    const same = sameId(o as Record<string, unknown>)
    if (same) {
      const before = seen.get(same.id)
      if (before !== undefined && before !== same.queued) continue
      seen.set(same.id, same.queued)
    }
    if (no < from) continue
    lines.push(line)
    if (lines.length >= limit) {
      next = no + 1
      break
    }
  }
  return { lines, next, done: next === null, end: next === null ? end : null }
}

// 이름 → 실제 파일 경로. 실패면 [상태, 까닭 낱말]
// 그 root의 프로젝트 폴더들(sessionDirs)에서 <id>.jsonl을 찾는다. 여럿이면 나중에 고쳐진 하나 (11-3 정한 것 5 — 목록과 같은 규칙)
export async function sessionFile(projects: string, roots: Record<string, string>, root: string, id: string): Promise<string | [400 | 404, string]> {
  const bad = (v: string) => v.includes('..') || v.includes('/') || v.includes('\\') || /%2f|%5c|%2e/i.test(v)
  if (bad(root) || bad(id)) return [400, '잘못된 이름']
  if (!Object.hasOwn(roots, root)) return [404, '없는 root']
  if (!ID.test(id)) return [400, '잘못된 세션 id']
  // 폴더는 목록과 같은 함수로 열 때 다시 고르고(꼭 1 · 4①), 파일은 목록과 같은 검사 · 같은 고르기 (꼭 4② · 5)
  let best: Picked | undefined
  let refused: [400, string] | null = null
  for (const dir of await sessionDirs(projects, roots, root)) {
    const picked = await checkFile(dir, id)
    if (picked === null) continue
    if (Array.isArray(picked)) refused = picked
    else best = later(best, picked)
  }
  // 아무 폴더에도 없으면 어디서 못 찾았든 같은 낱말 (꼭 7)
  return best ? best.file : (refused ?? [404, '없는 세션'])
}

// 고른 파일을 링크를 따라가지 않고 열어, 연 것이 보통 파일인지 다시 본다 (하면 좋음: O_NOFOLLOW + fstat). 닫는 것은 부른 쪽
export async function openSession(file: string): Promise<FileHandle | null> {
  const fh = await open(file, READ_NOFOLLOW).catch(() => null)
  if (!fh) return null
  if ((await fh.stat()).isFile()) return fh
  await fh.close()
  return null
}


// ── 어디서 읽나 ──
// 판마다 다른 것은 session-source.ts 하나다: 이 저장소는 코드가 정한 폴더(fixedSource), 받은 사람의 판은 config.json의 sessions 칸(configSource).
// 시험은 함수 인자로만 바꿔 끼운다 — 환경 변수 길은 두지 않는다 (꼭 8)

export interface SessionPlaces {
  projects: string // 기록 폴더 (…/.claude/projects)
  roots: Record<string, string> // 이름 → 작업 폴더 경로 (slug를 지을 것)
  missing: readonly string[] // 적었는데 없는 폴더의 이름 — 목록에 빈 묶음으로 "찾지 못함"
}

export type SessionSource =
  | { kind: 'off'; why: string | null } // 꺼져 있음 (why = 설정을 틀리게 적었을 때의 까닭 낱말)
  | { kind: 'on'; from: 'code' | 'config'; places: () => Promise<SessionPlaces> }

export const fixedSource = (projects: string, roots: Record<string, string>): SessionSource => ({ kind: 'on', from: 'code', places: async () => ({ projects, roots, missing: [] }) })

const isDir = (p: string) => stat(p).then((s) => s.isDirectory(), () => false)

// "all"일 때 묶음의 이름: 프로젝트 폴더 이름(경로를 slug로 바꾼 것)에서 홈 폴더 앞머리를 뗀다 — 계정 이름이 화면에 가지 않게.
// slug는 되돌릴 수 없어(폴더 이름의 '-'와 경로의 '/'가 같은 글자) 남은 글자를 그대로 쓴다. 80자를 넘으면 끝의 80자
export function allRootName(project: string, home: string): string {
  const h = slug(home)
  const rest = project === h ? 'home' : project.startsWith(`${h}-`) ? project.slice(h.length + 1) : project
  const name = rest.replace(/^-+/, '').slice(-80).replace(/^-+/, '')
  return name || 'project'
}

// 기록 폴더의 모든 프로젝트 → 이름 → slug. 다른 프로젝트의 워크트리 폴더는 그 프로젝트에 든다 (sessionDirs가 모은다).
// slug를 다시 slug해도 같으므로 roots의 값으로 그대로 쓴다. 같은 이름은 뒤에 -2 · -3
export async function allRoots(projects: string, home: string): Promise<Record<string, string>> {
  let names: string[]
  try {
    names = (await readdir(projects, { withFileTypes: true })).filter((e) => (e.isDirectory() || e.isSymbolicLink()) && /^[A-Za-z0-9-]{1,240}$/.test(e.name)).map((e) => e.name)
  } catch {
    return {}
  }
  const tops = names.filter((n) => !names.some((o) => o !== n && belongsTo(n, o))).sort()
  const out: Record<string, string> = {}
  for (const project of tops) {
    const base = allRootName(project, home)
    let name = base
    for (let i = 2; Object.hasOwn(out, name); i++) name = `${base.slice(0, 80 - String(i).length - 1)}-${i}`
    out[name] = project
  }
  return out
}

// 받은 사람의 판: config.json의 sessions 칸. 폴더는 부를 때마다 다시 본다 — 켠 뒤에 만든 폴더 · 처음 연 프로젝트도 보이게
export function configSource(c: SessionsConfig, home: string): SessionSource {
  if (c.state !== 'on') return { kind: 'off', why: c.state === 'bad' ? c.why : null }
  const projects = join(c.claudeDir, 'projects')
  const { folders } = c
  return {
    kind: 'on',
    from: 'config',
    places: async () => {
      if (folders === 'all') return { projects, roots: await allRoots(projects, home), missing: [] }
      const roots: Record<string, string> = {}
      const missing: string[] = []
      for (const [name, path] of Object.entries(folders)) {
        // Claude Code는 링크를 푼 작업 폴더로 프로젝트 이름을 짓는다 (macOS의 /tmp → /private/tmp)
        const real = (await isDir(path)) ? await realpath(path).catch(() => null) : null
        if (real === null) missing.push(name)
        else roots[name] = real
      }
      return { projects, roots, missing }
    },
  }
}

// 응답에 싣기 전에 가린다: 조각의 글과 세션 이름. 가린 곳 수는 조각에 hidden으로 — 화면이 "가린 곳 N"을 그대로 보인다
export function maskPart(p: SessionPart): SessionPart {
  if (p.text === undefined || p.kind === 'image' || p.kind === 'other') return p
  const m = maskSecrets(p.text)
  return m.hidden ? { ...p, text: m.text, hidden: m.hidden } : p
}
export const maskLine = (l: SessionLine): SessionLine => ({ ...l, parts: l.parts.map(maskPart) })
const maskName = (name: string | null) => (name === null ? null : maskSecrets(name).text)

export type Roles = () => Map<string, string[]>
const NO_ROLES: Roles = () => new Map()

// source = 어디서 읽나 (session-source.ts), roles = 등록 폴더마다 역할 이름 (이 저장소에만)
export function mountSessions(app: Road, source: SessionSource, roles: Roles = NO_ROLES) {
  // 등록된 폴더마다 세션 목록 — 때 · 크기 · 이름만, 글은 싣지 않는다. DB를 부르지 않는다 (SF9 — 폴더는 session-desk.ts의 읽기로 따로).
  // 받은 사람의 판만 칸이 더 붙는다: off(꺼져 있음) · bad(설정을 틀리게 적음 — 까닭 낱말) · noClaude(기록 폴더가 없음) · from · 묶음마다 missing
  app.get('/agents/sessions', async (c) => {
    if (source.kind === 'off') return c.json({ roots: [], off: true, ...(source.why !== null && { bad: source.why }) })
    const { projects, roots: registered, missing } = await source.places()
    const config = source.from === 'config'
    if (config && !(await isDir(projects))) return c.json({ roots: [], noClaude: true, from: source.from })
    const names = roles()
    const order = config ? [...new Set([...Object.keys(registered), ...missing])] : Object.keys(registered)
    const roots = await Promise.all(
      order.map(async (root) => {
        if (missing.includes(root)) return { root, sessions: [] as SessionInfo[], missing: true as const }
        const sessions = await listSessions(projects, registered, root, names.get(root)).catch(() => [] as SessionInfo[])
        return { root, sessions: sessions.map((s) => ({ ...s, name: maskName(s.name) })) }
      }),
    )
    return c.json(config ? { roots, from: source.from } : { roots })
  })

  // 한 세션의 대화 줄 (사람 · 어시스턴트 · 시스템). from: 파일의 줄 번호부터, limit: 대화 줄 수
  app.get('/agents/sessions/:root/:id', async (c) => {
    if (source.kind === 'off') return c.json({ detail: '꺼져 있음' }, 404)
    const fromRaw = c.req.query('from')
    const from = fromRaw === undefined || fromRaw === '' ? 0 : Number(fromRaw)
    if (!Number.isSafeInteger(from) || from < 0) return c.json({ detail: '잘못된 from' }, 400)
    const limit = Math.min(500, Math.max(1, Math.trunc(Number(c.req.query('limit'))) || 200))
    const root = c.req.param('root')
    const id = c.req.param('id')
    try {
      const { projects, roots: registered } = await source.places()
      const file = await sessionFile(projects, registered, root, id)
      if (Array.isArray(file)) return c.json({ detail: file[1] }, file[0])
      // 검사 뒤에 링크로 바뀌었으면 열리지 않는다
      const fh = await openSession(file)
      if (!fh) return c.json({ detail: '파일이 아님' }, 400)
      try {
        const page = await readSession(fh, from, limit)
        return c.json({ root, id, from, limit, ...page, lines: page.lines.map(maskLine) })
      } finally {
        await fh.close().catch(() => {})
      }
    } catch {
      // 경로 · 글이 든 오류 글은 내보내지 않는다
      return c.json({ detail: '읽지 못함' }, 500)
    }
  })
}
