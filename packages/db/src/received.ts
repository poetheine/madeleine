// 받은 것(portal.received) 읽기 · 쓰기 — 이 기능의 전용 함수 (이슈 #43 덩이 3, docs/plan/plan-vps-relay.md 4-1-2 · 4-2 · 15-5 3).
// 이 표는 데이터 길(DATA_TABLES) 밖이다 — 읽기 · 쓰기는 여기와 전용 길(/api/received/…, 덩이 4)에서만. 공용 /trash는 휴지통 목록 API가 listReceivedTrash로 따로 붙인다.
// 칸 검사(3-1의 꼴 · 상한, id가 UUID인가, url이 http(s)://인가)는 가져오는 쪽(apps/core-api/src/relay/pull.ts, 4-1-1)이 넣기 전에 한다. 표의 check는 마지막 울타리.
// 오류 (docs/security/security-relay-pull.md R6): 이 파일의 모든 함수는 DB 오류를 잡아 SQLSTATE 낱말만 든 ReceivedDbError로 다시 던진다.
// 원래 오류를 cause로 붙이지 않는다 — drizzle의 DrizzleQueryError는 글에 params(받은 글 · 주소)를 싣고, console.error는 cause를 끝까지 찍는다.
// 부르는 쪽은 e.code(SQLSTATE 또는 연결 오류 이름)로 가른다. 받은 글 · 주소를 오류 글 · 기록에 옮기지 않는다 (4-3)
import { and, desc, eq, isNotNull, isNull } from 'drizzle-orm'
import type { Exec } from './client.ts'
import { received } from './tables/portal/received.ts'

export type ReceivedRow = typeof received.$inferSelect

// 넣을 한 건 (3-1의 맥이 받는 꼴을 칸 이름으로 옮긴 것). takenAt · deletedAt · movedTo는 넣지 않는다
export type ReceivedValues = {
  id: string
  text: string | null
  url: string | null
  title: string | null
  device: string
  sentAt: Date
  relayedAt: Date
}

// UUID 꼴 (8-4-4-4-12 열여섯 진수, 대소문자). 길의 :id도 이것만 받는다 (덩이 4)
export const RECEIVED_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isReceivedId = (id: unknown): id is string => typeof id === 'string' && RECEIVED_ID_RE.test(id)

// ── 오류: 값 없이 (R6) ──
// 글은 고정 + 낱말 하나. cause · detail · query · params를 두지 않는다
export class ReceivedDbError extends Error {
  readonly code: string
  constructor(code: string, table = 'portal.received') {
    super(`${table}: DB 오류 ${code}`)
    this.name = 'ReceivedDbError'
    this.code = code
  }
}

// SQLSTATE(다섯 글자) · 연결 오류 이름(ECONNREFUSED · CONNECT_TIMEOUT 같은 대문자 낱말)만 꺼낸다. 그 밖의 글자는 버림
const CODE_RE = /^(?:[0-9A-Z]{5}|[A-Z][A-Z0-9_]{2,39})$/
export function receivedErrorCode(e: unknown): string {
  for (let cur = e as { code?: unknown; cause?: unknown; errors?: unknown } | undefined, i = 0; cur && typeof cur === 'object' && i < 5; i++) {
    if (typeof cur.code === 'string' && CODE_RE.test(cur.code)) return cur.code
    if (cur.cause) cur = cur.cause as typeof cur
    else if (Array.isArray(cur.errors) && cur.errors.length) cur = cur.errors[0] as typeof cur
    else break
  }
  return 'unknown'
}

// 제안(proposals.ts)도 이 함수를 거친다 — table은 오류 글의 표 이름 (고정 글)
export async function safely<T>(run: () => Promise<T>, table?: string): Promise<T> {
  let code: string
  try {
    return await run()
  } catch (e) {
    if (e instanceof ReceivedDbError) throw e
    code = receivedErrorCode(e)
  }
  throw new ReceivedDbError(code, table) // catch 밖에서 — 원래 오류와 이어지지 않게
}

// 한 건만 거절하고 넘어갈 오류: check · not null 위반, 꼴 · 값 오류(22xxx — uuid 꼴 · 글자 인코딩 등) (R5)
const isRowRejection = (code: string) => code === '23514' || code === '23502' || code.startsWith('22')

// ── 넣기 (R5) ──
// 같은 id가 이미 있으면 건너뛴다 — on conflict (id) do nothing만 (do update 없음: 뚫린 VPS가 있는 줄 · 휴지통의 줄을 덮지 못하게).
// 먼저 한 묶음으로 넣고, 그것이 한 건 탓의 오류(isRowRejection)로 실패하면 한 건씩 다시 넣어 걸린 건만 뺀다 — 한 건이 50건을 막아 같은 쪽이 VPS에서 되풀이되지 않게.
// 넣기마다 따로 된 트랜잭션(부른 쪽이 트랜잭션 안이면 savepoint)이라 실패한 문장이 앞뒤를 깨뜨리지 않는다.
// 돌려주는 것 (id는 소문자): inserted 새로 들어감 · existing 이미 있었음 · rejected 거절됨. ack는 부르는 쪽이 inserted + existing에만 (R13)
export type ReceivedInsert = { inserted: string[]; existing: string[]; rejected: string[] }

export async function insertReceived(db: Exec, items: readonly ReceivedValues[]): Promise<ReceivedInsert> {
  // 한 묶음 안에서 같은 id가 겹치면 앞의 것만 (대소문자는 같은 id). 아는 칸만 새 객체로
  const seen = new Set<string>()
  const rows: ReceivedValues[] = []
  for (const { id, text, url, title, device, sentAt, relayedAt } of items) {
    const key = id.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    rows.push({ id: key, text, url, title, device, sentAt, relayedAt })
  }
  const out: ReceivedInsert = { inserted: [], existing: [], rejected: [] }
  if (rows.length === 0) return out

  const put = (part: ReceivedValues[]) =>
    safely(() => db.transaction((tx) => tx.insert(received).values(part).onConflictDoNothing({ target: received.id }).returning({ id: received.id })))
  const sort = (part: ReceivedValues[], got: { id: string }[]) => {
    const fresh = new Set(got.map((r) => r.id))
    for (const r of part) (fresh.has(r.id) ? out.inserted : out.existing).push(r.id)
  }

  try {
    sort(rows, await put(rows))
    return out
  } catch (e) {
    if (!(e instanceof ReceivedDbError && isRowRejection(e.code))) throw e // 연결 · 권한 · 표 없음 등은 묶음째 실패 (ack 없음)
    if (rows.length === 1) {
      out.rejected.push(rows[0].id)
      return out
    }
  }
  for (const r of rows) {
    try {
      sort([r], await put([r]))
    } catch (e) {
      if (e instanceof ReceivedDbError && isRowRejection(e.code)) out.rejected.push(r.id)
      else throw e
    }
  }
  return out
}

// 목록: 지우지 않은 것, VPS가 받은 때 최근 것부터 (같은 때면 id 차례로 — 차례가 흔들리지 않게)
export function listReceived(db: Exec): Promise<ReceivedRow[]> {
  return safely(() => db.select().from(received).where(isNull(received.deletedAt)).orderBy(desc(received.relayedAt), desc(received.id)))
}

// 한 건: 지우지 않은 그 id의 줄만 (없음 · 휴지통에 있음 · UUID 꼴이 아님은 null). n8n으로 보내기가 쓴다 (docs/security/security-received-n8n.md N2)
export function readReceived(db: Exec, id: string): Promise<ReceivedRow | null> {
  if (!isReceivedId(id)) return Promise.resolve(null)
  const key = id.toLowerCase()
  return safely(async () => {
    const [row] = await db
      .select()
      .from(received)
      .where(and(eq(received.id, key), isNull(received.deletedAt)))
      .limit(1)
    return row ?? null
  })
}

// 휴지통 목록: 지운 것, 최근에 지운 것부터 (공용 listTrash와 같은 차례)
export function listReceivedTrash(db: Exec): Promise<ReceivedRow[]> {
  return safely(() => db.select().from(received).where(isNotNull(received.deletedAt)).orderBy(desc(received.deletedAt), desc(received.id)))
}

// 휴지통으로 · 되살리기. found: 그 id의 줄이 있나 (없거나 UUID 꼴이 아니면 false — 길은 404) · changed: 이번에 바뀐 줄 수 (이미 그 처지면 0)
// 이력은 남기지 않는다 — portal.edits의 row_id는 정수라 uuid가 들어가지 않는다 (표 정의 머리 주석, R3)
export type ReceivedMove = { found: boolean; changed: 0 | 1 }

function setDeleted(db: Exec, id: string, deleted: boolean): Promise<ReceivedMove> {
  if (!isReceivedId(id)) return Promise.resolve({ found: false, changed: 0 })
  const key = id.toLowerCase()
  return safely(async () => {
    const changed = await db
      .update(received)
      .set({ deletedAt: deleted ? new Date() : null })
      .where(and(eq(received.id, key), deleted ? isNull(received.deletedAt) : isNotNull(received.deletedAt)))
      .returning({ id: received.id })
    if (changed.length > 0) return { found: true, changed: 1 } as const
    const [had] = await db.select({ id: received.id }).from(received).where(eq(received.id, key))
    return { found: !!had, changed: 0 } as const
  })
}

export const trashReceived = (db: Exec, id: string) => setDeleted(db, id, true)
export const restoreReceived = (db: Exec, id: string) => setDeleted(db, id, false)
