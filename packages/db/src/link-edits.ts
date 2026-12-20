// 키워드에 붙은 링크의 역할 바꾸기 · 떼기 (docs/plan/plan-ceo-keyword-board.md 20-4 정한 것 1 · 3 · 4, 16-8 (가))
// 붙이기(attachLink)는 keywords.ts. 링크 이름 · 주소 고치기는 데이터 길 PATCH(페이지 스키마 schemas/pages/ceo/links.json) — 여기가 아니다
// - 떼기 = portal.keyword_links의 그 줄만 진짜 지운다 (잇는 표에는 지운 때 칸이 없다). 링크 줄(portal.links)은 남는다
// - 대표 홈페이지(home)를 떼거나 다른 역할로 바꾸면 그 아래(under) 내비게이션도 함께 뗀다 — 한 트랜잭션
// - 지운 줄마다 portal.edits에 한 줄: field '(detach)', before = 지운 잇는 줄의 값, after = null
// - 역할을 바꾸면 portal.edits에 role (· position) 한 줄씩. 둘 다 키워드의 updated_at을 지금으로 (붙이기와 같게)
import { and, eq, isNull, max } from 'drizzle-orm'
import type { Exec, Tx } from './client.ts'
import { EditError } from './edit-error.ts'
import { editLogOf } from './tables/index.ts'
import { keywordLinks } from './tables/portal/keyword-links.ts'
import { keywords } from './tables/portal/keywords.ts'

// 손으로 넣은 링크의 역할 (내비게이션은 대표 홈페이지 아래에 붙이는 것이라 역할 바꾸기로 오가지 않는다)
export const HAND_ROLES = ['home', 'repo', 'saved'] as const
export type HandRole = (typeof HAND_ROLES)[number]

type KeywordLinkRow = typeof keywordLinks.$inferSelect

// 키워드가 살아 있고 그 잇는 줄이 이 키워드의 것인가
async function ownLink(tx: Tx, keywordId: number, klId: number): Promise<KeywordLinkRow> {
  const [kw] = await tx.select({ id: keywords.id, deletedAt: keywords.deletedAt }).from(keywords).where(eq(keywords.id, keywordId))
  if (!kw) throw new EditError(404, `portal.keywords에 ${keywordId}번이 없다`)
  if (kw.deletedAt) throw new EditError(400, '휴지통에 있는 키워드의 링크는 고치지 않는다')
  const [kl] = await tx.select().from(keywordLinks).where(and(eq(keywordLinks.id, klId), eq(keywordLinks.keywordId, keywordId)))
  if (!kl) throw new EditError(404, `이 키워드에 붙은 잇는 줄 ${klId}번이 없다 (이미 뗐을 수 있다)`)
  return kl
}

const valuesOf = (kl: KeywordLinkRow) => ({ keywordId: kl.keywordId, linkId: kl.linkId, role: kl.role, under: kl.under, position: kl.position })

// 잇는 줄들을 지우고 기록에 남긴다
async function removeLinks(tx: Tx, rows: KeywordLinkRow[]) {
  const log = editLogOf('portal.keyword_links')
  for (const kl of rows) {
    await tx.delete(keywordLinks).where(eq(keywordLinks.id, kl.id))
    await tx.insert(log).values({ table: 'portal.keyword_links', rowId: kl.id, field: '(detach)', before: valuesOf(kl), after: null })
  }
  return rows.map((kl) => kl.id)
}

const navUnder = (tx: Tx, kl: KeywordLinkRow) =>
  tx
    .select()
    .from(keywordLinks)
    .where(and(eq(keywordLinks.keywordId, kl.keywordId), eq(keywordLinks.role, 'nav'), eq(keywordLinks.under, kl.id)))

const touch = (tx: Tx, keywordId: number) => tx.update(keywords).set({ updatedAt: new Date() }).where(eq(keywords.id, keywordId))

// POST /api/data/portal.keywords/:id/links/:klId/detach → { detached: [지운 잇는 줄 id …] } (첫 것이 klId, 뒤는 함께 뗀 내비게이션)
export async function detachLink(db: Exec, keywordId: number, klId: number) {
  return db.transaction(async (tx) => {
    const kl = await ownLink(tx, keywordId, klId)
    const nav = kl.role === 'home' ? await navUnder(tx, kl) : []
    const detached = await removeLinks(tx, [...nav, kl])
    await touch(tx, keywordId)
    return { detached: [kl.id, ...detached.filter((id) => id !== kl.id)] }
  })
}

// PATCH /api/data/portal.keywords/:id/links/:klId { role } → { keywordLink, detached: [함께 뗀 내비게이션 id …] }
// 새 역할의 맨 뒤 차례로 간다. 같은 키워드 · 같은 링크 · 같은 역할이 이미 있으면 409 (붙이기와 같은 규칙)
export async function changeLinkRole(db: Exec, keywordId: number, klId: number, input: unknown) {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) throw new EditError(400, '본문은 { role }')
  const role = String((input as Record<string, unknown>).role ?? '') as HandRole
  if (!HAND_ROLES.includes(role)) throw new EditError(400, `role은 ${HAND_ROLES.join(' · ')} 가운데 하나`)
  return db.transaction(async (tx) => {
    const kl = await ownLink(tx, keywordId, klId)
    if (kl.role === 'nav') throw new EditError(400, '사이트 내비게이션의 역할은 바꾸지 않는다 (떼고 다시 붙인다)')
    if (kl.role === role) return { keywordLink: kl, detached: [] as number[] }
    const [dup] = await tx
      .select({ id: keywordLinks.id })
      .from(keywordLinks)
      .where(and(eq(keywordLinks.keywordId, keywordId), eq(keywordLinks.linkId, kl.linkId), eq(keywordLinks.role, role)))
    if (dup) throw new EditError(409, '이 링크가 이미 그 역할로 붙어 있다')
    const [{ last }] = await tx
      .select({ last: max(keywordLinks.position) })
      .from(keywordLinks)
      .where(and(eq(keywordLinks.keywordId, keywordId), eq(keywordLinks.role, role), isNull(keywordLinks.under)))
    const position = (last ?? -1) + 1
    const [row] = await tx.update(keywordLinks).set({ role, position }).where(eq(keywordLinks.id, kl.id)).returning()
    const log = editLogOf('portal.keyword_links')
    await tx.insert(log).values({ table: 'portal.keyword_links', rowId: kl.id, field: 'role', before: kl.role, after: role })
    if (position !== kl.position) await tx.insert(log).values({ table: 'portal.keyword_links', rowId: kl.id, field: 'position', before: kl.position, after: position })
    const detached = kl.role === 'home' ? await removeLinks(tx, await navUnder(tx, kl)) : []
    await touch(tx, keywordId)
    return { keywordLink: row, detached }
  })
}
