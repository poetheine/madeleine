// 내 로컬 서비스 등록 읽기 · 쓰기 (이슈 #120 걸음 ③ · ④, docs/spec/spec-services-db.md · docs/security/security-services-db.md 5절 · S2 · S5 · S9 · S13).
// 이 표는 데이터 길(DATA_TABLES) 밖이다 — 읽기 · 쓰기는 이 전용 함수에서만. 쓰기를 부르는 곳은 API의 등록 고치기 길(쓰는 사이트) 하나.
// 돌려주는 줄은 믿지 않는다: API(apps/core-api/src/services/source.ts · registry-write.ts)가 줄마다 entryOf로 다시 검사한다 (S5).
// 칸 검사 · 이력에 남길 꼴(cmd · cwd · env는 지문 · 열쇠 이름 — S13)은 API가 정해 넘긴다. 여기는 한 트랜잭션 안에서 줄 + 이력만.
// 오류는 그대로 던진다 — 부르는 쪽이 SQLSTATE로 가른다(표 없음 42P01 · 겹침 23505 · 연결 실패 · 그 밖). 오류 글 · detail은 응답에 옮기지 않는다 (S4)
import { and, asc, eq, sql } from 'drizzle-orm'
import type { ServiceKind } from '../../../schemas/service-kinds.ts'
import type { Db, Exec } from './client.ts'
import { beginWithin, checkDeadline } from './deadline.ts'
import { portalEdits } from './tables/portal/edits.ts'
import { localBuiltinOverrides, localMine, localServices } from './tables/portal/local-services.ts'

type Os = 'darwin' | 'win32'

// 칸은 ServiceEntry로 다시 맞출 것만 (id · note · version · updated_at은 걸음 ③의 읽기에 쓰지 않는다). 줄 차례 = id 차례
export type LocalServiceRow = {
  name: string
  label: string | null
  port: number
  cwd: string
  cmd: unknown
  health: string | null
  env: unknown
  autostart: unknown
  kind: string // 구분 (#151). 이 코드가 모르는 낱말일 수 있다 — 낱말을 늘린 뒤 옛 코드로 돌아간 때
}

export async function readLocalServices(db: Exec): Promise<{ services: LocalServiceRow[]; mine: string[]; builtins: LocalBuiltinOverrideRow[] | null }> {
  const services = await db
    .select({
      name: localServices.name,
      label: localServices.label,
      port: localServices.port,
      cwd: localServices.cwd,
      cmd: localServices.cmd,
      health: localServices.health,
      env: localServices.env,
      autostart: localServices.autostart,
      kind: localServices.kind,
    })
    .from(localServices)
    .orderBy(asc(localServices.id))
  const mine = await db.select({ name: localMine.name }).from(localMine).orderBy(asc(localMine.id))
  return { services, mine: mine.map((m) => m.name), builtins: await readLocalBuiltinOverrides(db) }
}

// ── 걸음 ④: 고치기 (쓰는 사이트의 API만 부른다) ──
// 고치기 위해 읽기 · 처지 판정 · 내보내기용: id · note · version까지
export type LocalServiceFull = LocalServiceRow & { id: number; note: string; version: number }
export async function readLocalServicesFull(db: Exec): Promise<{ services: LocalServiceFull[]; mine: { id: number; name: string }[]; builtins: LocalBuiltinOverrideRow[] | null }> {
  const services = await db
    .select({
      id: localServices.id,
      version: localServices.version,
      name: localServices.name,
      label: localServices.label,
      port: localServices.port,
      cwd: localServices.cwd,
      cmd: localServices.cmd,
      health: localServices.health,
      env: localServices.env,
      autostart: localServices.autostart,
      kind: localServices.kind,
      note: localServices.note,
    })
    .from(localServices)
    .orderBy(asc(localServices.id))
  const mine = await db.select({ id: localMine.id, name: localMine.name }).from(localMine).orderBy(asc(localMine.id))
  return { services, mine, builtins: await readLocalBuiltinOverrides(db) }
}

// ── 박힌 줄 덮어쓰기 (portal.local_builtin_overrides, 걸음 ④-나 — 정할 것 28) ──
// 줄은 믿지 않는다 — API(builtins.ts overrideOf)가 다시 검사 (S5). 표가 아직 없으면(0012 전) null: 등록 줄 · mine은 전처럼 읽고, 덮어쓰기만 "표 없음"
export type LocalBuiltinOverrideRow = { id: number; version: number; key: string; label: string | null; cwd: string | null; cmd: unknown; env: unknown; note: string | null }
export type LocalBuiltinOverrideValues = { key: string; label: string | null; cwd: string | null; cmd: Partial<Record<Os, string[]>> | null; env: Record<string, string> | null; note: string | null }

const codesOf = (e: unknown): string[] => {
  const out: string[] = []
  for (let v = e as { code?: unknown; cause?: unknown } | undefined, i = 0; v && typeof v === 'object' && i < 4; v = v.cause as typeof v, i++) if (typeof v.code === 'string') out.push(v.code)
  return out
}
export async function readLocalBuiltinOverrides(db: Exec): Promise<LocalBuiltinOverrideRow[] | null> {
  try {
    return await db
      .select({
        id: localBuiltinOverrides.id,
        version: localBuiltinOverrides.version,
        key: localBuiltinOverrides.key,
        label: localBuiltinOverrides.label,
        cwd: localBuiltinOverrides.cwd,
        cmd: localBuiltinOverrides.cmd,
        env: localBuiltinOverrides.env,
        note: localBuiltinOverrides.note,
      })
      .from(localBuiltinOverrides)
      .orderBy(asc(localBuiltinOverrides.id))
  } catch (e) {
    if (codesOf(e).includes('42P01')) return null
    throw e
  }
}

// 넣을 값 (API가 검사를 마친 것)
export type LocalServiceValues = {
  name: string
  label: string | null
  port: number
  cwd: string
  cmd: Partial<Record<Os, string[]>>
  health: string | null
  env: Record<string, string> | null
  autostart: Partial<Record<Os, string>> | null
  note: string
  kind: ServiceKind
}
// portal.edits 한 줄 — before · after는 API가 만든 꼴 그대로 (cmd · cwd · env 값은 들어오지 않는다, S13)
export type LocalServiceEdit = { table: 'portal.local_services' | 'portal.local_mine' | 'portal.local_builtin_overrides'; rowId: number; field: string; before: unknown; after: unknown }

async function logEdits(tx: Exec, logs: LocalServiceEdit[]) {
  if (!logs.length) return
  await tx.insert(portalEdits).values(logs.map((l) => ({ table: l.table, rowId: l.rowId, field: l.field, before: l.before ?? null, after: l.after ?? null })))
}

export async function insertLocalService(db: Db, v: LocalServiceValues, logs: (id: number) => LocalServiceEdit[], deadline: number): Promise<{ id: number; version: number }> {
  return db.transaction(async (tx) => {
    await beginWithin(tx, deadline)
    const [row] = await tx.insert(localServices).values(v).returning({ id: localServices.id, version: localServices.version })
    checkDeadline(deadline)
    await logEdits(tx, logs(row.id))
    checkDeadline(deadline)
    return row
  })
}

// where id = ? and version = ? — 바뀐 줄 0이면 null (S9). 이름은 API가 바꾸지 않게 막는다
export async function updateLocalService(db: Db, id: number, version: number, v: LocalServiceValues, logs: LocalServiceEdit[], deadline: number): Promise<number | null> {
  return db.transaction(async (tx) => {
    await beginWithin(tx, deadline)
    const done = await tx
      .update(localServices)
      .set({ ...v, version: sql`${localServices.version} + 1`, updatedAt: new Date() })
      .where(and(eq(localServices.id, id), eq(localServices.version, version)))
      .returning({ version: localServices.version })
    if (!done.length) return null
    checkDeadline(deadline)
    await logEdits(tx, logs)
    checkDeadline(deadline)
    return done[0].version
  })
}

export async function deleteLocalService(db: Db, id: number, version: number, logs: LocalServiceEdit[], deadline: number): Promise<boolean> {
  return db.transaction(async (tx) => {
    await beginWithin(tx, deadline)
    const done = await tx
      .delete(localServices)
      .where(and(eq(localServices.id, id), eq(localServices.version, version)))
      .returning({ id: localServices.id })
    if (!done.length) return false
    checkDeadline(deadline)
    await logEdits(tx, logs)
    checkDeadline(deadline)
    return true
  })
}

export async function insertLocalMine(db: Db, name: string, logs: (id: number) => LocalServiceEdit[], deadline: number): Promise<void> {
  await db.transaction(async (tx) => {
    await beginWithin(tx, deadline)
    const [row] = await tx.insert(localMine).values({ name }).returning({ id: localMine.id })
    checkDeadline(deadline)
    await logEdits(tx, logs(row.id))
    checkDeadline(deadline)
  })
}

// 소문자로 견주어 지운다 — DB 제약은 대문자를 허락하므로 (손으로 넣은 'Ollama'도 'ollama'로 지워진다). 여럿이면 모두, 이력은 줄마다
export async function deleteLocalMine(db: Db, name: string, logs: (id: number) => LocalServiceEdit[], deadline: number): Promise<boolean> {
  return db.transaction(async (tx) => {
    await beginWithin(tx, deadline)
    const done = await tx
      .delete(localMine)
      .where(sql`lower(${localMine.name}) = ${name.toLowerCase()}`)
      .returning({ id: localMine.id })
    if (!done.length) return false
    checkDeadline(deadline)
    await logEdits(tx, done.flatMap((d) => logs(d.id)))
    checkDeadline(deadline)
    return true
  })
}

// 가져오기 (처음 · 사본을 DB로): 두 표를 비우고 넣는다 — 한 트랜잭션. 바꾸기 전 상태는 API가 사본함에 먼저 남긴다 (S12 ⑤)
// overrides: undefined = 박힌 줄 덮어쓰기는 그대로 (가져오기에서 '두기'), 배열 = 그것으로 바꿈 ('사본대로')
export async function replaceLocalServices(db: Db, rows: LocalServiceValues[], mine: string[], log: LocalServiceEdit, deadline: number, overrides?: LocalBuiltinOverrideValues[]): Promise<void> {
  await db.transaction(async (tx) => {
    await beginWithin(tx, deadline)
    await tx.delete(localServices)
    await tx.delete(localMine)
    checkDeadline(deadline)
    if (rows.length) await tx.insert(localServices).values(rows)
    checkDeadline(deadline)
    if (mine.length) await tx.insert(localMine).values(mine.map((name) => ({ name })))
    checkDeadline(deadline)
    if (overrides) {
      await tx.delete(localBuiltinOverrides)
      checkDeadline(deadline)
      if (overrides.length) await tx.insert(localBuiltinOverrides).values(overrides)
      checkDeadline(deadline)
    }
    await logEdits(tx, [log])
    checkDeadline(deadline)
  })
}

// 덮어쓰기 저장: version = null이면 새 줄(열쇠 유일 — 겹치면 23505), 아니면 where key = ? and version = ? (바뀐 줄 0이면 null — S9와 같은 꼴)
export async function saveLocalBuiltinOverride(db: Db, v: LocalBuiltinOverrideValues, version: number | null, logs: (id: number) => LocalServiceEdit[], deadline: number): Promise<{ id: number; version: number } | null> {
  return db.transaction(async (tx) => {
    await beginWithin(tx, deadline)
    const done =
      version === null
        ? await tx.insert(localBuiltinOverrides).values(v).returning({ id: localBuiltinOverrides.id, version: localBuiltinOverrides.version })
        : await tx
            .update(localBuiltinOverrides)
            .set({ label: v.label, cwd: v.cwd, cmd: v.cmd, env: v.env, note: v.note, version: sql`${localBuiltinOverrides.version} + 1`, updatedAt: new Date() })
            .where(and(eq(localBuiltinOverrides.key, v.key), eq(localBuiltinOverrides.version, version)))
            .returning({ id: localBuiltinOverrides.id, version: localBuiltinOverrides.version })
    if (!done.length) return null
    checkDeadline(deadline)
    await logEdits(tx, logs(done[0].id))
    checkDeadline(deadline)
    return done[0]
  })
}

// `기본값으로` · 사본대로: 그 열쇠의 줄을 지운다 (version이 맞을 때만)
export async function deleteLocalBuiltinOverride(db: Db, key: string, version: number, logs: (id: number) => LocalServiceEdit[], deadline: number): Promise<boolean> {
  return db.transaction(async (tx) => {
    await beginWithin(tx, deadline)
    const done = await tx
      .delete(localBuiltinOverrides)
      .where(and(eq(localBuiltinOverrides.key, key), eq(localBuiltinOverrides.version, version)))
      .returning({ id: localBuiltinOverrides.id })
    if (!done.length) return false
    checkDeadline(deadline)
    await logEdits(tx, logs(done[0].id))
    checkDeadline(deadline)
    return true
  })
}
