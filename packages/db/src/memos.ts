// 메모(portal.memos) 읽기 · 쓰기 — 이 기능의 전용 함수 (이슈 #170, docs/plan/plan-memo-cue.md 5절, docs/security/security-memos.md).
// 데이터 길(DATA_TABLES) 밖이고 portal.edits에 아무것도 남기지 않는다 (M2). 값은 memo-rules.ts를 지난 것만 받는다 (M5).
// 오류는 모두 safely가 SQLSTATE 낱말만 든 것으로 바꿔 던진다 — 원래 오류에는 넣은 글이 실린다 (M6)
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import type { Exec } from './client.ts'
import { MEMO_LIST_BYTES, MEMO_LIST_MAX, type MemoList, type MemoPut, type MemoView } from './memo-rules.ts'
import { safely } from './received.ts'
import { memos } from './tables/portal/memos.ts'

const TABLE = 'portal.memos'
const COLUMNS = { uid: memos.uid, persona: memos.persona, text: memos.text, rev: memos.rev, createdAt: memos.createdAt, updatedAt: memos.updatedAt, deletedAt: memos.deletedAt }
type Row = { uid: string; persona: string | null; text: string; rev: number; createdAt: Date; updatedAt: Date; deletedAt: Date | null }
const viewOf = (r: Row): MemoView => ({ ...r, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString(), deletedAt: r.deletedAt?.toISOString() ?? null })

export type MemoSaved = { state: 'saved'; rev: number } | { state: 'conflict'; row: MemoView }
export type MemoMoved = MemoSaved | { state: 'none' }

const TRIES = 3 // 읽고 쓰는 사이에 남이 바꾸면 다시 읽는다
const changedTooFast = (row: Row | undefined): MemoMoved => (row ? { state: 'conflict', row: viewOf(row) } : { state: 'none' })
const readOne = async (db: Exec, uid: string): Promise<Row | undefined> => (await db.select(COLUMNS).from(memos).where(eq(memos.uid, uid)))[0]

// 넣기와 고치기. 차례는 security-memos.md 4-1절 끝의 표 그대로다.
// 먼저 읽어 어느 줄인지 정하되, 쓰는 문장이 제 조건을 다시 갖는다 — 읽은 뒤 남이 바꿨으면 0줄이 되어 처음부터 다시 본다 (M7)
export function putMemo(db: Exec, uidAsked: string, put: MemoPut): Promise<MemoSaved> {
  const uid = uidAsked.toLowerCase()
  const { persona, text, createdAt, updatedAt, base } = put
  return safely(async () => {
    let row: Row | undefined
    for (let i = 0; i < TRIES; i++) {
      row = await readOne(db, uid)
      if (!row) {
        const made = await db.insert(memos).values({ uid, persona, text, createdAt, updatedAt }).onConflictDoNothing({ target: memos.uid }).returning({ rev: memos.rev })
        if (made.length) return { state: 'saved', rev: made[0].rev }
        continue
      }
      if (row.persona !== persona || row.deletedAt) break
      if (row.text === text) return { state: 'saved', rev: row.rev }
      if (row.rev !== base) break
      const changed = await db
        .update(memos)
        .set({ text, updatedAt, rev: sql`${memos.rev} + 1` })
        .where(and(eq(memos.uid, uid), eq(memos.rev, base), isNull(memos.deletedAt)))
        .returning({ rev: memos.rev })
      if (changed.length) return { state: 'saved', rev: changed[0].rev }
    }
    if (!row) throw new Error('넣지도 읽지도 못함')
    return { state: 'conflict', row: viewOf(row) }
  }, TABLE)
}

// 휴지통으로 · 되살리기. 그사이 다른 곳에서 고친 글이면(rev가 다르면) 옮기지 않고 지금 줄을 준다. 이미 휴지통이면 바꾸지 않고 성공.
// 되살리기는 rev를 하나 올린다 (이미 살아 있어도): 길에서 늦어진 앞의 지우기가 되돌린 메모를 다시 휴지통에 넣지 않게
function moveMemo(db: Exec, uidAsked: string, base: number | null, deleted: boolean): Promise<MemoMoved> {
  const uid = uidAsked.toLowerCase()
  return safely(async () => {
    let row: Row | undefined
    for (let i = 0; i < TRIES; i++) {
      if (base === null) {
        row = await readOne(db, uid)
        return row ? { state: 'conflict', row: viewOf(row) } : { state: 'none' }
      }
      const moved = await db
        .update(memos)
        .set(deleted ? { deletedAt: sql`now()` } : { deletedAt: null, rev: sql`${memos.rev} + 1` })
        .where(and(eq(memos.uid, uid), eq(memos.rev, base), deleted ? isNull(memos.deletedAt) : undefined))
        .returning({ rev: memos.rev })
      if (moved.length) return { state: 'saved', rev: moved[0].rev }
      row = await readOne(db, uid)
      if (!row) return { state: 'none' }
      if (row.rev !== base) break
      if (deleted && row.deletedAt !== null) return { state: 'saved', rev: row.rev }
    }
    return changedTooFast(row)
  }, TABLE)
}
export const trashMemo = (db: Exec, uid: string, base: number | null) => moveMemo(db, uid, base, true)
export const restoreMemo = (db: Exec, uid: string, base: number | null) => moveMemo(db, uid, base, false)

// 한 페르소나(null = 공통)의 메모. 고친 때 최근 것부터 200줄 · 8MB까지이고, 넘치면 more (M20).
// 크기를 먼저 재고 실을 것만 읽는다 — 200줄이 모두 길면 60MB다
export function listMemos(db: Exec, persona: string | null, { rows = MEMO_LIST_MAX, bytes = MEMO_LIST_BYTES } = {}): Promise<MemoList> {
  return safely(async () => {
    const all = await db
      .select({ uid: memos.uid, rev: memos.rev, deletedAt: memos.deletedAt, size: sql<number>`octet_length(${memos.text})`.mapWith(Number) })
      .from(memos)
      .where(persona === null ? isNull(memos.persona) : eq(memos.persona, persona))
      .orderBy(desc(memos.updatedAt), desc(memos.id))
    const marks = (rows: typeof all) => rows.map(({ uid, rev }) => ({ uid, rev }))
    const live = all.filter((r) => r.deletedAt === null)
    const picked: string[] = []
    let left = bytes
    for (const r of live) {
      if (picked.length >= rows || (picked.length > 0 && r.size > left)) break
      left -= r.size
      picked.push(r.uid)
    }
    const found = picked.length ? await db.select(COLUMNS).from(memos).where(and(inArray(memos.uid, picked), isNull(memos.deletedAt))) : []
    const byUid = new Map(found.map((r) => [r.uid, viewOf(r)]))
    const items: MemoView[] = []
    left = bytes
    for (const uid of picked) {
      const item = byUid.get(uid)
      if (!item || item.persona !== persona) continue // 두 문장 사이에 휴지통으로 갔다
      const size = Buffer.byteLength(JSON.stringify(item))
      if (items.length > 0 && size > left) break // 글자를 풀어 쓰면 더 커질 수 있다
      left -= size
      items.push(item)
    }
    return { items, more: items.length < live.length, live: marks(live), trash: marks(all.filter((r) => r.deletedAt !== null)) }
  }, TABLE)
}

// 메모가 하나라도 있었나 (휴지통의 것도). 개수도 글도 말하지 않는다
export const anyMemo = (db: Exec): Promise<boolean> => safely(async () => (await db.select({ id: memos.id }).from(memos).limit(1)).length > 0, TABLE)
