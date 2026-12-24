// 상황마다 담긴 링크 · 키워드의 수 (docs/spec/spec-situations.md 4-1 held · docs/security/security-situations.md SI7).
// 휴지통의 줄은 빼고, 메모는 세지도 읽지도 않는다. 읽기만 한다 — 파일이 없는 id의 수도 돌려주고, 거르는 것은 부르는 쪽
import { isNull, sql } from 'drizzle-orm'
import type { Exec } from './client.ts'
import { keywords } from './tables/portal/keywords.ts'
import { links } from './tables/portal/links.ts'

export type Held = { links: number; keywords: number }

export async function heldCounts(db: Exec): Promise<Map<string, Held>> {
  const countIn = (t: typeof links | typeof keywords) =>
    db
      .select({ id: sql<string>`s.id`, n: sql<number>`count(distinct ${t.id})::int` })
      .from(t)
      .innerJoin(sql`unnest(${t.situationIds}) as s(id)`, sql`true`)
      .where(isNull(t.deletedAt))
      .groupBy(sql`s.id`)
  const [inLinks, inKeywords] = await Promise.all([countIn(links), countIn(keywords)])
  const held = new Map<string, Held>()
  const add = (rows: { id: string; n: number }[], key: keyof Held) => rows.forEach(({ id, n }) => held.set(id, { ...(held.get(id) ?? { links: 0, keywords: 0 }), [key]: n }))
  add(inLinks, 'links')
  add(inKeywords, 'keywords')
  return held
}
