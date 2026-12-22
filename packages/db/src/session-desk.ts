// 세션 폴더의 DB 읽기 · 쓰기 (이슈 #138, docs/security/security-session-folders.md SF3 · SF6 · SF7 · SF9).
// 표 셋(tables/portal/session-desk.ts)은 데이터 길 밖 — 이 두 함수로만 읽고 쓴다. 쓰기를 부르는 곳은 쓰는 사이트의 session-desk 길 하나.
// 규칙은 session-desk-rules.ts의 순수 함수가 정하고, 여기는 한 트랜잭션 안에서 읽기 → 정하기 → 바뀐 줄만 쓰기.
// portal.edits에 남기지 않는다. session_repos의 기록 폴더 이름 칸은 고르지도 채우지도 않는다 (SF3).
// 오류는 그대로 던진다 — 부르는 쪽이 SQLSTATE로만 가르고 글 · detail은 옮기지 않는다 (SF12)
import { and, eq, inArray, isNull, sql } from 'drizzle-orm'
import type { Db, Exec } from './client.ts'
import { beginWithin, checkDeadline } from './deadline.ts'
import { diffDesk, sortedDesk, type SessionDesk } from './session-desk-rules.ts'
import { sessionFolders, sessionMarks, sessionRepos } from './tables/portal/session-desk.ts'

const CHUNK = 500 // 한 문장에 넣는 줄
const chunks = <T>(list: T[]) => Array.from({ length: Math.ceil(list.length / CHUNK) }, (_, i) => list.slice(i * CHUNK, (i + 1) * CHUNK))

// roots = 세션 자리의 이름 (차례대로). 줄이 없는 자리는 기본값, 없는 이름의 줄은 나오지 않고 그 표시의 수만 away로
async function load(db: Exec, roots: readonly string[]): Promise<SessionDesk> {
  const folders = await db
    .select({ id: sessionFolders.id, name: sessionFolders.name, persona: sessionFolders.persona, position: sessionFolders.position, deletedAt: sessionFolders.deletedAt })
    .from(sessionFolders)
  const repos = new Map((await db.select({ name: sessionRepos.name, folder: sessionRepos.folder, listed: sessionRepos.listed }).from(sessionRepos)).map((r) => [r.name, r]))
  const marks = await db
    .select({ root: sessionMarks.root, id: sessionMarks.sessionId, folder: sessionMarks.folder, state: sessionMarks.state, archivedAt: sessionMarks.archivedAt })
    .from(sessionMarks)
  const known = new Set(roots)
  return sortedDesk({
    folders: folders.filter((f) => f.deletedAt === null).map(({ id, name, persona, position }) => ({ id, name, persona, position })),
    gone: folders.filter((f) => f.deletedAt !== null).map((f) => f.id),
    repos: roots.map((name) => repos.get(name) ?? { name, folder: null, listed: true }),
    marks: marks.filter((m) => known.has(m.root)).map((m) => ({ ...m, archivedAt: m.archivedAt?.toISOString() ?? null })),
    away: marks.filter((m) => !known.has(m.root)).length,
  })
}

// 세 표를 같은 때의 모습으로. 기한을 넘기면 DB가 문장을 끊는다 — 멎은 질의가 접속을 쥐고 남지 않게
export function readSessionDesk(db: Db, roots: readonly string[], deadline: number): Promise<SessionDesk> {
  return db.transaction(
    async (tx) => {
      await beginWithin(tx, deadline)
      return load(tx, roots)
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  )
}

// decide가 던지면 아무것도 바뀌지 않는다. 이 기능의 쓰기는 자물쇠 하나로 줄 선다 (SF7) — 다른 프로세스와도
export function changeSessionDesk<T extends { desk: SessionDesk }>(db: Db, roots: readonly string[], decide: (now: SessionDesk) => T, deadline: number): Promise<T & { before: SessionDesk }> {
  return db.transaction(async (tx) => {
    await beginWithin(tx, deadline)
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('portal.session_desk'))`)
    const before = await load(tx, roots)
    const done = decide(before)
    await save(tx, before, done.desk, deadline)
    return { ...done, desk: sortedDesk(done.desk), before }
  })
}

async function save(tx: Exec, before: SessionDesk, after: SessionDesk, deadline: number) {
  const d = diffDesk(before, after)
  // 폴더 먼저(아래 둘이 가리킨다), 줄 없애기는 맨 뒤. 되살리면 지운 때를 비운다
  for (const f of d.saveFolders)
    await tx
      .insert(sessionFolders)
      .values(f)
      .onConflictDoUpdate({ target: sessionFolders.id, set: { name: f.name, persona: f.persona, position: f.position, deletedAt: null } })
  if (d.trashFolders.length)
    await tx
      .update(sessionFolders)
      .set({ deletedAt: sql`now()` })
      .where(and(inArray(sessionFolders.id, d.trashFolders), isNull(sessionFolders.deletedAt)))
  checkDeadline(deadline)
  for (const r of d.saveRepos)
    await tx
      .insert(sessionRepos)
      .values(r)
      .onConflictDoUpdate({ target: sessionRepos.name, set: { folder: r.folder, listed: r.listed } })
  checkDeadline(deadline)
  for (const part of chunks(d.saveMarks)) {
    await tx
      .insert(sessionMarks)
      .values(part.map((m) => ({ root: m.root, sessionId: m.id, folder: m.folder, state: m.state, archivedAt: m.archivedAt === null ? null : new Date(m.archivedAt) })))
      .onConflictDoUpdate({ target: [sessionMarks.root, sessionMarks.sessionId], set: { folder: sql`excluded.folder`, state: sql`excluded.state`, archivedAt: sql`excluded.archived_at` } })
    checkDeadline(deadline)
  }
  for (const root of new Set(d.dropMarks.map((m) => m.root)))
    for (const part of chunks(d.dropMarks.filter((m) => m.root === root).map((m) => m.id))) {
      await tx.delete(sessionMarks).where(and(eq(sessionMarks.root, root), inArray(sessionMarks.sessionId, part)))
      checkDeadline(deadline)
    }
  if (d.dropFolders.length) await tx.delete(sessionFolders).where(inArray(sessionFolders.id, d.dropFolders))
  checkDeadline(deadline)
}
