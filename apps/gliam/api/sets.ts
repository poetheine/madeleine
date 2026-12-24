// 세트 (이슈 #85 걸음 1 · 2, docs/plan/plan-character-set.md 11-1절): GET /api/sets · GET /api/sets/:name — 읽기, 모델 없음.
// 쓰기는 둘: POST /api/sets/:name/interviews (걸음 2, 핫시팅 인터뷰 노트를 새로 만듦 — 덮어쓰기 없음, sets/interview.ts)
//   · PATCH /api/sets/:name/notes (걸음 3, 카드 노트 하나의 앞머리 칸만 고침 — 겹치면 409, 지우기 없음, sets/edit.ts).
// 세트 목록은 저장소 밖 ~/.gliam/sets.json ([{ name, path }]), 없으면 빈 목록. 세트 하나 = Obsidian 볼트 폴더 하나 (마크다운 + YAML 앞머리, sets/read.ts).
// 원고와의 선 (정한 것 3): 세트 코드는 원고 경로를 요청에서 받지 않는다 — 막을 원고 자리는 아래 상수(설정)뿐이고, 그 폴더를 열거나 읽지 않는다.
// 세트 폴더가 원고 자리 안이거나 원고 자리를 품으면 403 + 까닭 한 줄. 응답에 절대 경로를 싣지 않는다 (세트 이름 · 볼트 안 상대 경로만)
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { bookPlaces, manuscriptRoots } from '@madeleine/db/book-places'
import { userDir } from '@madeleine/db/user-dir'
import type { Road } from '@madeleine/gate'
import { guardOf, readSetFolder } from './sets/folder.ts'
import { parseNotePatch, patchNote } from './sets/edit.ts'
import { MAX_REQUEST_BYTES, parseInterviewRequest, writeInterview, WriteError } from './sets/interview.ts'
import { buildSet } from './sets/read.ts'
import { setWriteDenyReason } from './switch.ts'
import type { InterviewCreated, NoteFile, NotePatched, SetDetail, SetList, SetSummary } from './sets/types.ts'

// ── 설정 (한 곳) ──
const HOME = homedir()
const expand = (p: string) => (p === '~' ? HOME : p.startsWith('~/') ? join(HOME, p.slice(2)) : p)
export const SETS_FILE = join(userDir(), 'sets.json')
// 알려진 원고 자리 둘(원고 폴더 · Spring): 책 읽기와 같은 함수가 짓는다 (docs/security/security-first-book.md FB2). 책 모듈은 들여오지 않는다 — 세트 읽기와 원고 읽기를 다른 모듈로 (기획안 4절 "저장")
export const MANUSCRIPT_ROOTS: string[] = manuscriptRoots(bookPlaces())
// 세트 이름: core-api vault-search.ts의 볼트 이름과 같은 규칙 (점 · / · 빈칸 안 됨)
export const SET_NAME_RE = /^[A-Za-z0-9_가-힣][A-Za-z0-9_가-힣-]{0,40}$/

export type SetEntry = { name: string; dir: string }

// 앱이 만든 세트의 줄은 sets/<이름> — 이 꼴 하나만 목록 파일의 폴더에서 푼다 (FB16: 절대 경로면 폴더를 옮긴 뒤에도 옛 폴더를 고친다)
const ownDir = (file: string, path: string) => (path.startsWith('sets/') && SET_NAME_RE.test(path.slice(5)) ? join(dirname(file), 'sets', path.slice(5)) : path)

// 목록 파일 읽기. 틀린 이름 · 겹친 이름(대소문자 무시) · 절대 경로도 sets/<이름>도 아닌 줄은 버린다
export function readSetList(file: string): { from: SetList['from']; entries: SetEntry[]; dropped: number } {
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  } catch (e) {
    return { from: (e as NodeJS.ErrnoException)?.code === 'ENOENT' ? 'none' : 'broken', entries: [], dropped: 0 }
  }
  if (!Array.isArray(raw)) return { from: 'broken', entries: [], dropped: 0 }
  const seen = new Set<string>()
  const entries: SetEntry[] = []
  for (const item of raw) {
    const name = typeof item?.name === 'string' ? item.name.normalize('NFC') : ''
    const path = typeof item?.path === 'string' ? ownDir(file, expand(item.path.trim())) : ''
    if (!SET_NAME_RE.test(name) || seen.has(name.toLowerCase()) || !path || !isAbsolute(path)) continue
    seen.add(name.toLowerCase())
    entries.push({ name, dir: resolve(path) })
  }
  return { from: 'file', entries, dropped: raw.length - entries.length }
}

export function listSets(file: string, manuscripts: string[]): SetList {
  const { from, entries, dropped } = readSetList(file)
  const sets = entries.map(({ name, dir }): SetSummary => {
    const guard = guardOf(dir, manuscripts)
    if (guard.status !== 'ready') return { name, status: guard.status, reason: guard.reason, title: name, books: [], counts: null }
    try {
      const { set } = buildSet(name, readSetFolder(dir).notes)
      const counts = { characters: set.characters.length, places: set.places.length, scenes: set.scenes.length, facts: set.facts.length, sources: set.sources.length }
      return { name, status: 'ready', reason: '', title: set.title, books: set.books, counts }
    } catch {
      return { name, status: 'missing', reason: '세트 폴더를 읽지 못했다', title: name, books: [], counts: null }
    }
  })
  return { from, sets, dropped }
}

export type SetAnswer = { status: 200; body: SetDetail } | { status: 400 | 403 | 404; body: { detail: string } }

// writeOn = 이 사이트에서 세트 쓰기가 켜졌나 (part.ts가 switch.ts로 정해 mountSets에 넘긴 값 — 시험은 넘겨서, 안 넘기면 꺼짐)
export function getSet(file: string, manuscripts: string[], name: string, writeOn = false): SetAnswer {
  const found = findSet(file, name)
  if ('status' in found) return found
  const { entry } = found
  const guard = guardOf(entry.dir, manuscripts)
  if (guard.status === 'refused') return { status: 403, body: { detail: guard.reason } }
  if (guard.status === 'missing') return { status: 404, body: { detail: guard.reason } }
  try {
    const folder = readSetFolder(entry.dir)
    const built = buildSet(entry.name, folder.notes)
    const write = { enabled: writeOn, reason: setWriteDenyReason(writeOn) ?? '' }
    // 카드 노트마다 읽은 때의 고친 때 · 크기 (걸음 3 겹침 규칙) — 볼트 안 상대 경로만
    const meta = new Map(folder.notes.map((n) => [n.path, n]))
    const files: NoteFile[] = built.cards.map((c) => ({ ...c, mtimeMs: meta.get(c.path)?.mtimeMs ?? 0, size: meta.get(c.path)?.size ?? 0 }))
    return { status: 200, body: { name: entry.name, set: built.set, notes: built.notes, warnings: [...folder.warnings, ...built.warnings], write, files } }
  } catch {
    return { status: 404, body: { detail: '세트 폴더를 읽지 못했다' } }
  }
}

function findSet(file: string, name: string): { entry: SetEntry } | { status: 400 | 404; body: { detail: string } } {
  const n = name.normalize('NFC')
  if (!SET_NAME_RE.test(n)) return { status: 400, body: { detail: '세트 이름이 틀렸다' } }
  const entry = readSetList(file).entries.find((e) => e.name.toLowerCase() === n.toLowerCase())
  if (!entry) return { status: 404, body: { detail: '목록(sets.json)에 없는 세트' } }
  return { entry }
}

// ── 쓰기 (걸음 2): POST /api/sets/:name/interviews — 인터뷰 노트 하나를 새로 만든다 (sets/interview.ts) ──
// 앞 막이(part.ts의 선언)가 이 길만 DB 읽기 전용 막이 대신 세트 쓰기 스위치(MADELEINE_SET_WRITE)로 본다. Host · Origin 막이는 다른 쓰기와 같다
// 걸음 3: PATCH /api/sets/:name/notes 도 같은 스위치
export const isSetWrite = (method: string, path: string) =>
  (method.toUpperCase() === 'POST' && /^\/api\/sets\/[^/]+\/interviews$/.test(path)) || (method.toUpperCase() === 'PATCH' && /^\/api\/sets\/[^/]+\/notes$/.test(path))

export type InterviewAnswer = { status: 201; body: InterviewCreated } | { status: 400 | 403 | 404 | 409 | 413 | 415; body: { detail: string } }

// raw = 요청 본문 글 그대로, contentType = Content-Type 머리. 원고 경로 · 볼트 경로는 받지 않는다 (세트 이름 · 인물 id · 장면 순서 · 글만)
export function postInterview(file: string, manuscripts: string[], name: string, raw: string, contentType: string | undefined, writeOn: boolean, now = new Date()): InterviewAnswer {
  const off = setWriteDenyReason(writeOn)
  if (off) return { status: 403, body: { detail: off } }
  if (!/^application\/json(\s*;|$)/i.test(String(contentType ?? '').trim())) return { status: 415, body: { detail: '본문은 application/json' } }
  if (Buffer.byteLength(raw) > MAX_REQUEST_BYTES) return { status: 413, body: { detail: `본문은 ${MAX_REQUEST_BYTES / 1024}KB까지` } }
  const found = findSet(file, name)
  if ('status' in found) return found
  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    return { status: 400, body: { detail: '본문이 JSON이 아니다' } }
  }
  try {
    const request = parseInterviewRequest(body)
    return { status: 201, body: writeInterview(found.entry.name, found.entry.dir, manuscripts, request, now) }
  } catch (e) {
    if (e instanceof WriteError) return { status: e.status, body: { detail: e.message } }
    return { status: 403, body: { detail: '세트 볼트에 쓰지 못했다' } } // 까닭(절대 경로가 든 시스템 오류)은 응답에 싣지 않는다
  }
}

// ── 고치기 (걸음 3): PATCH /api/sets/:name/notes — 카드 노트 하나의 앞머리 칸만 (sets/edit.ts) ──
export type PatchAnswer = { status: 200; body: NotePatched } | { status: 400 | 403 | 404 | 409 | 413 | 415; body: { detail: string } }

// raw = 요청 본문 글 그대로. 받는 경로는 볼트 안 상대 경로뿐 (원고 경로 · 절대 경로는 받지 않는다)
export function patchSetNote(file: string, manuscripts: string[], name: string, raw: string, contentType: string | undefined, writeOn: boolean): PatchAnswer {
  const off = setWriteDenyReason(writeOn)
  if (off) return { status: 403, body: { detail: off } }
  if (!/^application\/json(\s*;|$)/i.test(String(contentType ?? '').trim())) return { status: 415, body: { detail: '본문은 application/json' } }
  if (Buffer.byteLength(raw) > MAX_REQUEST_BYTES) return { status: 413, body: { detail: `본문은 ${MAX_REQUEST_BYTES / 1024}KB까지` } }
  const found = findSet(file, name)
  if ('status' in found) return found
  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    return { status: 400, body: { detail: '본문이 JSON이 아니다' } }
  }
  try {
    return { status: 200, body: patchNote(found.entry.dir, manuscripts, parseNotePatch(body)) }
  } catch (e) {
    if (e instanceof WriteError) return { status: e.status, body: { detail: e.message } }
    return { status: 403, body: { detail: '세트 볼트에 쓰지 못했다' } } // 시스템 오류의 글(절대 경로)은 싣지 않는다
  }
}

// writeOn = 이 사이트의 세트 쓰기 스위치 (part.ts가 core-api에서 받은 사이트의 이름으로 정한다)
export function mountSets(app: Road, writeOn: boolean) {
  app.get('/sets', (c) => c.json(listSets(SETS_FILE, MANUSCRIPT_ROOTS)))
  app.get('/sets/:name', (c) => {
    const answer = getSet(SETS_FILE, MANUSCRIPT_ROOTS, c.req.param('name'), writeOn)
    return c.json(answer.body, answer.status)
  })
  app.post('/sets/:name/interviews', async (c) => {
    // 본문을 다 읽기 전에 길이 머리로 한 번 거른다 (머리가 없거나 틀리면 읽은 뒤 postInterview가 다시 잰다)
    const length = Number(c.req.header('content-length') ?? '0')
    if (length > MAX_REQUEST_BYTES) return c.json({ detail: `본문은 ${MAX_REQUEST_BYTES / 1024}KB까지` }, 413)
    const answer = postInterview(SETS_FILE, MANUSCRIPT_ROOTS, c.req.param('name'), await c.req.text(), c.req.header('content-type'), writeOn)
    return c.json(answer.body, answer.status)
  })
  app.patch('/sets/:name/notes', async (c) => {
    const length = Number(c.req.header('content-length') ?? '0')
    if (length > MAX_REQUEST_BYTES) return c.json({ detail: `본문은 ${MAX_REQUEST_BYTES / 1024}KB까지` }, 413)
    const answer = patchSetNote(SETS_FILE, MANUSCRIPT_ROOTS, c.req.param('name'), await c.req.text(), c.req.header('content-type'), writeOn)
    return c.json(answer.body, answer.status)
  })
}
