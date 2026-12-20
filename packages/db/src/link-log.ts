// 링크를 고치고 portal.edits에 한 칸씩 적는 일 — 제안 받아들이기(proposals.ts)와 친 주소 저장(capture.ts)이 함께 쓴다. 트랜잭션 안에서만 부른다
import { and, eq, max } from 'drizzle-orm'
import type { Tx } from './client.ts'
import type { PlanLink } from './proposal-plan.ts'
import { portalEdits } from './tables/portal/edits.ts'
import { links } from './tables/portal/links.ts'

const LINKS = 'portal.links'
export const logLink = (tx: Tx, rowId: number, field: string, before: unknown, after: unknown) => tx.insert(portalEdits).values({ table: LINKS, rowId, field, before, after })
export async function lastEditOf(tx: Tx, linkId: number): Promise<number> {
  const [{ last }] = await tx
    .select({ last: max(portalEdits.id) })
    .from(portalEdits)
    .where(and(eq(portalEdits.table, LINKS), eq(portalEdits.rowId, linkId)))
  return last ?? 0
}
export async function setLink(tx: Tx, link: PlanLink, values: Partial<{ label: string; note: string; labelIds: number[] }>) {
  const changed = (Object.keys(values) as (keyof typeof values)[]).filter((k) => JSON.stringify(values[k]) !== JSON.stringify(link[k]))
  if (!changed.length) return
  await tx.update(links).set({ ...Object.fromEntries(changed.map((k) => [k, values[k]])), updatedAt: new Date() }).where(eq(links.id, link.id))
  for (const k of changed) await logLink(tx, link.id, k, link[k], values[k])
}
export async function setTrashed(tx: Tx, link: PlanLink, at: Date | null) {
  await tx.update(links).set({ deletedAt: at }).where(eq(links.id, link.id))
  await logLink(tx, link.id, at ? '(trash)' : '(restore)', link.deletedAt, at)
}
