// 상황에 담기 · 빼기 (docs/spec/spec-situations.md 4-1절, docs/security/security-situations.md SI12). 링크 · 키워드의 situation_ids 한 칸만 바꾼다.
// 한 트랜잭션: 번호 차례로 줄을 잠그고, 하나라도 안 되면 모두 하지 않는다. updated_at은 그대로 둔다 — 여럿을 담으면 "최근 고친 것"이 뒤집힌다.
// 고친 기록 portal.edits에 바뀐 줄마다 한 칸씩. 상황이 있는지 · 쓰는 중인지는 부르는 쪽이 still로 본다 (DB는 상황 파일을 모른다)
import { asc, eq, inArray } from 'drizzle-orm'
import { SITUATION_LIMITS } from '../../../schemas/situation-schema.ts'
import type { Exec } from './client.ts'
import { portalEdits } from './tables/portal/edits.ts'
import { keywords } from './tables/portal/keywords.ts'
import { links } from './tables/portal/links.ts'

const TABLES = { link: links, keyword: keywords } as const
type Kind = keyof typeof TABLES
const KINDS = ['link', 'keyword'] as const // 잠그는 차례이기도 하다
const ITEM = /^(link|keyword):([1-9]\d{0,9})$/
const ID_MAX = 2_147_483_647

export type SituationItems = { add: string[]; remove: string[] } // 'link:40' · 'keyword:12', 겹침 없음
export type ItemsDone = { added: string[]; removed: string[]; had: number } // had = 이미 담겨 있던 것
// items = 까닭이 된 것 (있을 때)
export class ItemsError extends Error {
  items: string[]
  constructor(message: string, items: string[] = []) {
    super(message)
    this.items = items
  }
}

export function parseItems(body: unknown): SituationItems {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new ItemsError('본문은 { add, remove }')
  if (Object.keys(body).some((k) => k !== 'add' && k !== 'remove')) throw new ItemsError('add · remove만 받는다')
  const list = (v: unknown): string[] => {
    if (v === undefined) return []
    if (!Array.isArray(v) || !v.every((x) => typeof x === 'string' && ITEM.test(x) && Number(x.split(':')[1]) <= ID_MAX)) throw new ItemsError('담는 것은 link:<번호> · keyword:<번호>의 목록이어야 한다')
    return [...new Set(v as string[])]
  }
  const { add: a, remove: r } = body as { add?: unknown; remove?: unknown }
  const [add, remove] = [list(a), list(r)]
  const n = add.length + remove.length
  if (n === 0) throw new ItemsError('담거나 뺄 것이 없다')
  if (n > SITUATION_LIMITS.items) throw new ItemsError(`한 번에 ${SITUATION_LIMITS.items}개까지`)
  const both = add.filter((x) => remove.includes(x))
  if (both.length) throw new ItemsError('같은 것을 담으면서 뺄 수 없다', both)
  return { add, remove }
}

// still = 줄을 잠근 뒤 한 번 더 부른다. 그사이 상황이 치워졌으면 던져서 되돌린다
export function changeItems(db: Exec, situation: string, { add, remove }: SituationItems, still: () => void): Promise<ItemsDone> {
  return db.transaction(async (tx) => {
    const adding = new Set(add)
    const [gone, full]: string[][] = [[], []]
    const changes: { kind: Kind; id: number; item: string; before: string[]; after: string[] }[] = []
    let had = 0
    for (const kind of KINDS) {
      const table = TABLES[kind]
      const ids = [...add, ...remove].flatMap((x) => (x.startsWith(`${kind}:`) ? [Number(x.slice(kind.length + 1))] : []))
      if (!ids.length) continue
      const rows = await tx.select({ id: table.id, held: table.situationIds, deletedAt: table.deletedAt }).from(table).where(inArray(table.id, ids)).orderBy(asc(table.id)).for('update')
      const alive = new Map(rows.filter((r) => r.deletedAt === null).map((r) => [r.id, r.held]))
      for (const id of ids.sort((a, b) => a - b)) {
        const item = `${kind}:${id}`
        const before = alive.get(id)
        if (!before) {
          gone.push(item)
          continue
        }
        const on = adding.has(item)
        if (before.includes(situation) === on) {
          if (on) had++
          continue
        }
        const after = on ? [...new Set([...before, situation])].sort() : before.filter((s) => s !== situation)
        if (on && after.length > SITUATION_LIMITS.perRow) full.push(item)
        changes.push({ kind, id, item, before, after })
      }
    }
    if (gone.length) throw new ItemsError('없거나 휴지통에 있는 것이 있어 하나도 바꾸지 않았다', gone)
    if (full.length) throw new ItemsError(`하나는 상황 ${SITUATION_LIMITS.perRow}개까지 담긴다. 하나도 담지 않았다`, full)
    still()
    for (const { kind, id, after } of changes) await tx.update(TABLES[kind]).set({ situationIds: after }).where(eq(TABLES[kind].id, id))
    if (changes.length) await tx.insert(portalEdits).values(changes.map(({ kind, id, before, after }) => ({ table: `portal.${kind}s`, rowId: id, field: 'situationIds', before, after })))
    const done = (on: boolean) => changes.filter((c) => adding.has(c.item) === on).map((c) => c.item)
    return { added: done(true), removed: done(false), had }
  })
}
