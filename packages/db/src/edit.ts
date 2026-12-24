// 화면에서 고치기 (2단계, docs/spec/spec-gliam-forms.md 5 ~ 7절)
// 고칠 수 있는 칸은 여기서만 정한다. 화면이 막는 것만으로는 막지 않는다
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import type { Db, Exec } from './client.ts'
import { ImportStop } from './book-check.ts'
import { EditError, OvertakenError } from './edit-error.ts'
import { edits, groups, posts } from './schema.ts'
import { SHELF_NAME, type PlaceName } from './book-places.ts'
import type { Json, JsonObject } from './writing.ts'

export const CHECK_VALUES = [null, 'agree', 'disagree', 'hold'] as const
export type CheckValue = (typeof CHECK_VALUES)[number]
export const DESCRIPTION_MAX = 2000

type Change = { target: string; field: string; before: unknown; after: unknown }

function onlyKeys(body: unknown, allowed: string[]): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new EditError(400, '본문은 JSON 객체여야 한다')
  const extra = Object.keys(body).filter((k) => !allowed.includes(k))
  if (extra.length) throw new EditError(400, `고칠 수 없는 칸: ${extra.join(', ')} (고칠 수 있는 칸: ${allowed.join(', ')})`)
  return body as Record<string, unknown>
}

const withKey = (keys: string[], key: string) => (keys.includes(key) ? keys : [...keys, key])

// 글: description · checks.facts · checks.metaphor
// was = 부른 쪽이 읽었던 메모 (고를 수 있는 칸, #177). 주면 지금 값과 견줘 다를 때 아무것도 바꾸지 않고 409. 없음(null)과 빈 글('')은 다른 값이다.
// 주지 않으면 견주지 않는다 (글 화면). 지금 값이 이미 보낸 값과 같으면 덮을 것이 없으니 멈추지 않는다 (답을 못 받고 다시 누른 때)
export async function updatePost(db: Db, bookId: string, key: string, body: unknown) {
  const patch = onlyKeys(body, ['description', 'checks', 'was'])
  const was = 'was' in patch ? onlyKeys(patch.was, ['description']).description : undefined
  if ('was' in patch) {
    if (was !== null && typeof was !== 'string') throw new EditError(400, 'was.description은 글자 또는 null')
    if (!('description' in patch)) throw new EditError(400, 'was는 description과 함께 보낸다')
  }
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(posts).where(and(eq(posts.bookId, bookId), eq(posts.key, key))).for('update') // 견주기와 쓰기 사이에 다른 고침이 끼지 않게
    if (!row) throw new EditError(404, `없는 글: ${bookId}/${key}`)
    const changes: Change[] = []
    const set: Partial<typeof posts.$inferInsert> = {}
    let keys = row.keys

    if ('description' in patch) {
      const v = patch.description
      if (v !== null && typeof v !== 'string') throw new EditError(400, 'description은 글자 또는 null')
      const next = typeof v === 'string' && v.trim() === '' ? null : (v as string | null)
      if (next && next.length > DESCRIPTION_MAX) throw new EditError(400, `description은 ${DESCRIPTION_MAX}자까지`)
      if (was !== undefined && was !== row.description && next !== row.description) throw new OvertakenError({ description: row.description })
      if (next !== row.description) {
        changes.push({ target: `post:${key}`, field: 'description', before: row.description, after: next })
        set.description = next
        keys = withKey(keys, 'description')
      }
    }
    if ('checks' in patch) {
      const c = onlyKeys(patch.checks, ['facts', 'metaphor'])
      const current = (row.checks && typeof row.checks === 'object' ? row.checks : { facts: null, metaphor: null }) as Record<string, unknown>
      const next = { ...current }
      for (const [k, v] of Object.entries(c)) {
        if (!CHECK_VALUES.includes(v as CheckValue)) throw new EditError(400, `checks.${k} 값은 ${CHECK_VALUES.map(String).join(' · ')} 중 하나`)
        if ((current[k] ?? null) !== v) {
          changes.push({ target: `post:${key}`, field: `checks.${k}`, before: current[k] ?? null, after: v })
          next[k] = v
        }
      }
      if (changes.some((ch) => ch.field.startsWith('checks.'))) {
        set.checks = next
        keys = withKey(keys, 'checks')
      }
    }
    if (!changes.length) return { changed: 0 }
    await tx.update(posts).set({ ...set, keys }).where(and(eq(posts.bookId, bookId), eq(posts.key, key)))
    await tx.insert(edits).values(changes.map((ch) => ({ ...ch, bookId })))
    return { changed: changes.length }
  })
}

// 묶음: include
export async function updateGroup(db: Db, bookId: string, slug: string, body: unknown) {
  const patch = onlyKeys(body, ['include'])
  if (typeof patch.include !== 'boolean') throw new EditError(400, 'include는 true 또는 false')
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(groups).where(and(eq(groups.bookId, bookId), eq(groups.slug, slug)))
    if (!row) throw new EditError(404, `없는 묶음: ${bookId}/${slug}`)
    if (row.include === patch.include) return { changed: 0 }
    await tx.update(groups).set({ include: patch.include as boolean, keys: withKey(row.keys, 'include') }).where(eq(groups.id, row.id))
    await tx.insert(edits).values({ bookId, target: `group:${slug}`, field: 'include', before: row.include, after: patch.include })
    return { changed: 1 }
  })
}

// 파일로 아직 안 들어간 고침 (책별 개수)
export async function pendingCounts(db: Db) {
  const rows = await db
    .select({ bookId: edits.bookId, n: sql<number>`count(*)::int` })
    .from(edits)
    .where(isNull(edits.settledAt))
    .groupBy(edits.bookId)
  return Object.fromEntries(rows.map((r) => [r.bookId, r.n])) as Record<string, number>
}

export async function listEdits(db: Db, bookId: string) {
  return db
    .select()
    .from(edits)
    .where(eq(edits.bookId, bookId))
    .orderBy(sql`${edits.settledAt} is not null`, desc(edits.at))
    .limit(200)
}

// 파일(매니페스트 JSON)에서 고친 칸의 값을 읽는다
export function fileValue(manifest: JsonObject, target: string, field: string): Json | undefined {
  const [kind, id] = [target.slice(0, target.indexOf(':')), target.slice(target.indexOf(':') + 1)]
  const groupList = (Array.isArray(manifest.groups) ? manifest.groups : []) as JsonObject[]
  if (kind === 'group') {
    const g = groupList.find((x) => x.slug === id)
    return g ? (g[field] ?? null) : undefined
  }
  for (const g of groupList) {
    const p = ((Array.isArray(g.posts) ? g.posts : []) as JsonObject[]).find((x) => x.key === id)
    if (!p) continue
    if (field.startsWith('checks.')) return ((p.checks ?? {}) as JsonObject)[field.slice(7)] ?? null
    return p[field] ?? null
  }
  return undefined
}

// 안 들어간 고침, 고친 차례로
export const openEdits = (tx: Exec, bookId: string) => tx.select().from(edits).where(and(eq(edits.bookId, bookId), isNull(edits.settledAt))).orderBy(asc(edits.at), asc(edits.id))

// db:import 앞에서: 안 들어간 고침이 새 파일에 다 들어 있는지 본다 (칸마다 마지막 고침 값 = 파일 값)
// 다 들어 있으면 filed로 닫는다. 아니면 멈춘다 (force면 dropped로 닫고 넘어간다)
export async function settleEdits(tx: Exec, bookId: string, manifest: JsonObject, force: boolean, place: PlaceName) {
  const open = await openEdits(tx, bookId)
  if (!open.length) return { filed: 0, dropped: 0 }
  const latest = new Map<string, (typeof open)[number]>()
  for (const e of open) latest.set(`${e.target}|${e.field}`, e)
  const missing = [...latest.values()].filter((e) => JSON.stringify(fileValue(manifest, e.target, e.field) ?? null) !== JSON.stringify(e.after ?? null))
  if (missing.length && !force) {
    const list = missing.map((e) => `${e.target} ${e.field} = ${JSON.stringify(e.after)}`).join('\n  ')
    const fields = [...new Set(missing.map((e) => e.field))].sort().join(' · ')
    throw new ImportStop('edits', `화면에서 고친 것 가운데 파일에 없는 것이 ${missing.length}개 있어 멈췄다 (칸: ${fields}). 책 화면의 “고친 것을 파일에 적기”를 누르거나 거기서 버린다`, {
      long: `파일에 아직 안 들어간 고침이 있어 들여오기를 멈춘다 (덮으면 사라짐):\n  ${list}\n→ 책 화면의 “고친 것을 파일에 적기”를 누른다${place === 'shelf' ? '' : `. 터미널로는 pnpm db:export ${bookId} --candidate 뒤 그 책 폴더에서 pnpm manifest:apply`}. 버리려면 --force`,
    })
  }
  // 칸마다: 파일에 들어간 칸의 고침들은 filed, 안 들어간 칸(force)의 고침들은 dropped
  const lost = new Set(missing.map((e) => `${e.target}|${e.field}`))
  const now = new Date()
  let filed = 0
  for (const e of open) {
    const outcome = lost.has(`${e.target}|${e.field}`) ? 'dropped' : 'filed'
    if (outcome === 'filed') filed++
    await tx.update(edits).set({ settledAt: now, outcome }).where(eq(edits.id, e.id))
  }
  return { filed, dropped: open.length - filed }
}

// 고침 하나 버리기 (docs/security/security-first-book.md FB27): 칸 하나의 안 들어간 고침을 모두 dropped로 닫고 값을 to로 되돌린다. 줄은 지우지 않고 파일에는 닿지 않는다.
// ids = 화면이 본 그 칸의 고침 번호 전부. 지금의 것과 하나라도 다르면 아무것도 바꾸지 않는다
// to.value = 파일의 값, 글이 파일에 없으면 고치기 앞의 값 · to.bare = 파일의 꼴: no-key(칸이 없다) · null(checks가 null이다) · no-sub(점검표는 있는데 그 점검이 없다)
export type DropTo = { value: Json; bare: 'no-key' | 'null' | 'no-sub' | null }
export async function dropEdits(db: Db, bookId: string, target: string, field: string, ids: number[], to: DropTo) {
  const id = target.slice(target.indexOf(':') + 1)
  const changed = () => new EditError(409, '그사이 이 칸의 고침이 바뀌었다. 아무것도 버리지 않았다')
  return db.transaction(async (tx) => {
    // 줄을 먼저 잡는다: 함께 온 고치기 · 버리기는 이것이 끝난 뒤에 본다
    const group = target.startsWith('group:')
    const at = group ? and(eq(groups.bookId, bookId), eq(groups.slug, id)) : and(eq(posts.bookId, bookId), eq(posts.key, id))
    const row = group ? (await tx.select().from(groups).where(at).for('update'))[0] : (await tx.select().from(posts).where(at).for('update'))[0]
    const open = await openEdits(tx, bookId)
    const mine = open.filter((e) => e.target === target && e.field === field).map((e) => e.id)
    if (!row || !mine.length || JSON.stringify([...mine].sort((a, b) => a - b)) !== JSON.stringify([...ids].sort((a, b) => a - b))) throw changed()
    const without = (key: string) => (to.bare === 'no-key' ? row.keys.filter((k) => k !== key) : row.keys)
    if (group) await tx.update(groups).set({ include: to.value as boolean | null, keys: without('include') }).where(at)
    else if (field === 'description') await tx.update(posts).set({ description: to.value as string | null, keys: without('description') }).where(at)
    else {
      const now = 'checks' in row && row.checks && typeof row.checks === 'object' ? (row.checks as Record<string, unknown>) : {}
      const others = open.some((e) => e.target === target && e.field.startsWith('checks.') && e.field !== field)
      const { [field.slice(7)]: _, ...left } = now
      // 파일에 점검표가 없고 남은 점검 고침도 없으면 통째로 앞의 꼴로
      await tx.update(posts).set((to.bare === 'no-key' || to.bare === 'null') && !others ? { checks: null, keys: without('checks') } : to.bare === 'no-sub' ? { checks: left } : { checks: { ...now, [field.slice(7)]: to.value } }).where(at)
    }
    await tx.update(edits).set({ settledAt: new Date(), outcome: 'dropped' }).where(inArray(edits.id, mine))
    return { dropped: mine.length }
  })
}

// 같은 id의 책이 두 자리에 있으면 DB의 고침이 누구의 것인지 모른다 → 값이 파일과 같아도 멈춘다 (docs/security/security-first-book.md FB19)
export async function stopOnClash(tx: Exec, bookId: string) {
  const open = await tx.select({ id: edits.id }).from(edits).where(and(eq(edits.bookId, bookId), isNull(edits.settledAt)))
  if (open.length) throw new ImportStop('clash', `같은 id의 책이 원고 폴더와 ${SHELF_NAME}에 둘 있고, 화면에서 고친 것이 ${open.length}개 있어 멈췄다 (id가 겹친다). 어느 책의 고침인지 알 수 없다. ${SHELF_NAME} 목록의 id와 폴더 이름을 바꾸고 다시 들인다`)
}
