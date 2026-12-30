// 메모의 규칙 (docs/security/security-memos.md M4 · M5 · M7). 순수 파일이다 — 화면도 '@madeleine/db/memo'로 같은 것을 쓴다.
// 까닭 글에는 칸 이름과 한도만 적고 받은 값을 되풀이하지 않는다 (M6)

import { isFreePageId } from '../../../schemas/my-persona-schema.ts'
import { looksLikeSituation } from '../../../schemas/situation-schema.ts'

export const MEMO_TEXT_MAX = 100_000 // 코드 포인트로 센다 — DB의 char_length와 같은 셈
export const MEMO_BODY_MAX = 640 * 1024 // 10만 자가 JSON으로 가장 클 때 600,114바이트
export const MEMO_MOVE_BODY_MAX = 1024 // 휴지통으로 · 되살리기의 본문은 base 하나뿐
export const MEMO_LIST_MAX = 200
export const MEMO_LIST_BYTES = 8 * 1024 * 1024
const REV_MAX = 2147483647 // DB의 정수 칸

const UID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isMemoUid = (v: unknown): v is string => typeof v === 'string' && UID_RE.test(v)

const PERSONA_RE = /^[a-z][a-z0-9-]{0,31}$/ // $는 m 없이 글의 끝만. 끝의 줄바꿈도 걸린다
// 상황 id는 메모의 주인이 될 수 없다 — 상황에서 남긴 메모는 공통 메모다 (security-situations.md SI8). 자유 페이지의 id도 — 거기서 남긴 메모는 주인 페르소나의 것이다 (security-free-pages.md FP9)
export const isMemoPersona = (v: unknown): v is string => typeof v === 'string' && PERSONA_RE.test(v) && !looksLikeSituation(v) && !isFreePageId(v)

export type MemoPut = { persona: string | null; text: string; createdAt: Date; updatedAt: Date; base: number | null }
export type Checked<T> = { ok: true; value: T } | { ok: false; why: string }
const no = (why: string) => ({ ok: false, why }) as const

// 앞뒤 빈칸 · 줄바꿈 · 탭 · 이모지는 그대로 받는다. 거절은 DB가 담을 수 없는 둘(U+0000 · 짝이 깨진 글자 반쪽)과 길이뿐이다
export function memoTextProblem(text: unknown): string | null {
  if (typeof text !== 'string') return 'text는 글'
  if (text === '') return '빈 글은 받지 않는다'
  if (text.length > MEMO_TEXT_MAX && (text.length > MEMO_TEXT_MAX * 2 || [...text].length > MEMO_TEXT_MAX)) return `너무 길다 (${MEMO_TEXT_MAX.toLocaleString('en-US')}자까지)`
  if (text.includes('\0')) return '저장할 수 없는 글자(U+0000)가 있다'
  if (/\p{Surrogate}/u.test(text)) return '짝이 깨진 글자가 있다'
  return null
}

const ISO_RE = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,6})?Z$/
const OLDEST = Date.UTC(2000, 0, 1)
// 2000년부터. 앞날이면 지금으로 (브라우저의 시계가 앞설 수 있다)
export function memoTime(v: unknown, now: Date): Date | null {
  if (typeof v !== 'string' || !ISO_RE.test(v)) return null
  const at = Date.parse(v)
  return Number.isNaN(at) || at < OLDEST ? null : new Date(Math.min(at, now.getTime()))
}

const isRev = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= REV_MAX

const PUT_KEYS = ['persona', 'text', 'createdAt', 'updatedAt', 'base']
const objectOf = (body: unknown) => (body !== null && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : null)

// PUT의 본문. 아는 칸은 다섯뿐이고 모두 있어야 한다 — 빠진 persona가 말없이 공통 메모가 되지 않게
export function parseMemoPut(body: unknown, now = new Date()): Checked<MemoPut> {
  const b = objectOf(body)
  if (!b || Object.keys(b).length !== PUT_KEYS.length || !PUT_KEYS.every((k) => Object.hasOwn(b, k))) return no(`본문의 칸은 ${PUT_KEYS.join(' · ')}`)
  if (b.persona !== null && !isMemoPersona(b.persona)) return no('persona는 비움(null)이거나 페르소나 id')
  const why = memoTextProblem(b.text)
  if (why) return no(why)
  const createdAt = memoTime(b.createdAt, now)
  const updatedAt = memoTime(b.updatedAt, now)
  if (!createdAt || !updatedAt) return no('createdAt · updatedAt은 2000년부터의 때(ISO)')
  if (b.base !== null && !isRev(b.base)) return no('base는 비움(null)이거나 1 이상의 정수')
  return { ok: true, value: { persona: b.persona, text: b.text as string, createdAt, updatedAt, base: b.base } }
}

// 휴지통으로 · 되살리기의 본문: { base } 하나. 비움(null) = 어느 rev인지 모른다 — 옮기지 않고 지금 줄을 준다
export function parseMemoMove(body: unknown): Checked<number | null> {
  const b = objectOf(body)
  if (!b || Object.keys(b).length !== 1 || !(b.base === null || isRev(b.base))) return no('본문은 base 하나 (비움이거나 1 이상의 정수)')
  return { ok: true, value: b.base }
}

// 화면으로 나가는 한 줄. 409의 답도 이 칸뿐이다 (M8)
export type MemoView = { uid: string; persona: string | null; text: string; rev: number; createdAt: string; updatedAt: string; deletedAt: string | null }
// live · trash = 그 페르소나의 것 모두의 이름과 rev (items는 최근 것만). rev로 브라우저의 사본이 표보다 새것인지 가린다. more = items에 다 싣지 못했다
export type MemoMark = { uid: string; rev: number }
export type MemoList = { items: MemoView[]; more: boolean; live: MemoMark[]; trash: MemoMark[] }

export function isMemoView(v: unknown): v is MemoView {
  const r = objectOf(v)
  return !!r && isMemoUid(r.uid) && (r.persona === null || isMemoPersona(r.persona)) && typeof r.text === 'string' && r.text !== '' && isRev(r.rev) && [r.createdAt, r.updatedAt].every((t) => typeof t === 'string' && ISO_RE.test(t)) && (r.deletedAt === null || typeof r.deletedAt === 'string')
}
// 꼴이 조금이라도 다르면 믿지 않는다 — 브라우저의 사본을 걷을지가 이 답에 달려 있다 (M12)
export function isMemoList(v: unknown, persona: string | null): v is MemoList {
  const r = objectOf(v)
  if (!r || typeof r.more !== 'boolean' || ![r.items, r.live, r.trash].every(Array.isArray)) return false
  const marks = [...(r.live as unknown[]), ...(r.trash as unknown[])].map(objectOf)
  if (!marks.every((m) => m && isMemoUid(m.uid) && isRev(m.rev)) || new Set(marks.map((m) => m!.uid)).size !== marks.length) return false
  const live = new Set((r.live as MemoMark[]).map((m) => m.uid))
  return (r.items as unknown[]).every((m) => isMemoView(m) && m.persona === persona && m.deletedAt === null && live.has(m.uid))
}
