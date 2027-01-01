// 친 주소를 링크로: 미리 보기 · 저장 · 되돌리기 (이슈 #127 · #145, docs/security/security-link-capture.md LC2 · LC7 ~ LC10).
// 부르는 곳은 /api/data/portal.links/capture 아래 길뿐이다 (apps/core-api/src/capture.ts) — DB 오류는 그대로 던지고, 글을 싣지 않는 답으로 바꾸는 일은 그 길이 한다.
// 트랜잭션 안에서는 tx만 부른다 (내장 DB는 접속이 하나라 바깥 db를 부르면 멈춘다)
import { and, eq, gt, sql } from 'drizzle-orm'
import { captureSealOf, captureUrl, planCapture } from './capture-plan.ts'
import { canCapture, type CaptureLook, type CaptureUndone } from './capture-text.ts'
import type { Exec, Tx } from './client.ts'
import { EditError } from './edit-error.ts'
import { checkLabelIds, isWordLabel, labelRules, parseLabelIds } from './labels.ts'
import { NO_SITUATIONS, type SituationStates } from './situation-into.ts'
import { lastEditOf, logLink, setLink, setTrashed } from './link-log.ts'
import { portalEdits } from './tables/portal/edits.ts'
import { keywordLinks } from './tables/portal/keyword-links.ts'
import { labels } from './tables/portal/labels.ts'
import { links } from './tables/portal/links.ts'

const pickLinks = { id: links.id, url: links.url, label: links.label, note: links.note, labelIds: links.labelIds, situationIds: links.situationIds, origin: links.origin, deletedAt: links.deletedAt }
const pickLabels = { id: labels.id, name: labels.name, nameKey: labels.nameKey, deletedAt: labels.deletedAt }

// 되돌릴 때 쓰는 것. 화면에 주지 않는다 — 서버의 기억에만 (LC9)
export type CaptureTrace = { link: number; how: 'new' | 'restored' | 'had'; added: number[]; held: string[]; made: number; back: { label: string; note: string }; edit: number }

// 담을 상황 (docs/security/security-situations.md SI14): ids = 화면이 켠 것, states = 지금 있는 상황. 미리 볼 때와 저장할 때 모두 다시 읽어, 쓰는 중이 아닌 것은 계획에서 빠지고 봉인이 달라진다
export type Into = { ids: readonly string[]; states: SituationStates }
const NOWHERE: Into = { ids: [], states: NO_SITUATIONS }
const openOf = ({ ids, states }: Into) => {
  if (!ids.length) return []
  const now = states()
  return ids.filter((id) => now.get(id) === 'open')
}

async function read(db: Exec, text: string, into: Into, lock: boolean) {
  const address = captureUrl(text)
  const linkRows = address.ok ? db.select(pickLinks).from(links).where(eq(links.url, address.url)) : null
  const [link = null] = linkRows ? await (lock ? linkRows.for('update') : linkRows) : []
  const all = db.select(pickLabels).from(labels).where(isWordLabel)
  const known = !address.ok ? [] : await (lock ? all.for('share') : all)
  const plan = planCapture(text, link, known, openOf(into))
  return { link, known, plan, seal: captureSealOf(text, plan) }
}

export async function lookCapture(db: Exec, text: string, into: Into = NOWHERE): Promise<CaptureLook> {
  const { plan, seal } = await read(db, text, into, false)
  return { plan, seal }
}

// 본 것과 달라졌다 → 모두 되돌리고 새 계획을 준다
class Changed extends Error {}

export async function saveCapture(db: Exec, text: string, seal: string, into: Into = NOWHERE): Promise<{ result: 'saved'; first: boolean; trace: CaptureTrace } | ({ result: 'changed' } & CaptureLook)> {
  try {
    return await db.transaction(async (tx) => {
      const { link, known, plan, seal: now } = await read(tx, text, into, true)
      if (now !== seal || !canCapture(plan) || plan.url === null || plan.how === null) throw new Changed()
      const first = !link && (await tx.select({ id: links.id }).from(links).limit(1)).length === 0

      const made: number[] = []
      for (const name of plan.fresh) {
        // 그사이 다른 저장이 같은 이름을 만들었으면 409 — 바뀐 것으로 친다
        const values = await labelRules(tx, { name }, null).catch((e: unknown) => {
          throw e instanceof EditError && e.status === 409 ? new Changed() : e
        })
        const [row] = await tx.insert(labels).values(values as typeof labels.$inferInsert).onConflictDoNothing({ target: [labels.scope, labels.nameKey] }).returning({ id: labels.id })
        if (!row) throw new Changed()
        await tx.insert(portalEdits).values({ table: 'portal.labels', rowId: row.id, field: '(new)', before: null, after: values })
        made.push(row.id)
      }
      const had = [...(link?.labelIds ?? [])]
      const added = [...plan.labels.map((l) => l.id), ...made]
      const labelIds = checkLabelIds(parseLabelIds([...had, ...added]), had, [...known, ...made.map((id) => ({ id, deletedAt: null }))])

      let id: number
      if (link) {
        id = link.id
        if (link.deletedAt) await setTrashed(tx, link, null)
        await setLink(tx, link, { ...(added.length && { labelIds }), ...(plan.situationIds.length && { situationIds: [...link.situationIds, ...plan.situationIds].sort() }), ...(plan.name && { label: plan.name }), ...(plan.note && { note: plan.note }) })
      } else {
        const values = { url: plan.url, label: plan.name, note: plan.note, labelIds, origin: 'hand', ...(plan.situationIds.length && { situationIds: plan.situationIds }) }
        const [row] = await tx.insert(links).values(values).onConflictDoNothing({ target: links.url }).returning({ id: links.id })
        if (!row) throw new Changed()
        id = row.id
        await logLink(tx, id, '(new)', null, values)
      }
      const trace: CaptureTrace = { link: id, how: plan.how, added, held: plan.situationIds, made: made.length, back: { label: link?.label ?? '', note: link?.note ?? '' }, edit: await lastEditOf(tx, id) }
      return { result: 'saved' as const, first, trace }
    })
  } catch (e) {
    if (!(e instanceof Changed)) throw e
  }
  return { result: 'changed', ...(await lookCapture(db, text, into)) }
}

// 저장한 뒤에 이 링크가 키워드에 붙었나
async function attachedSince(tx: Tx, { link, how, edit }: CaptureTrace): Promise<boolean> {
  if (how === 'new' && (await tx.select({ id: keywordLinks.id }).from(keywordLinks).where(eq(keywordLinks.linkId, link)).limit(1)).length) return true
  const since = and(eq(portalEdits.table, 'portal.keyword_links'), eq(portalEdits.field, '(new)'), gt(portalEdits.id, edit), sql`${portalEdits.after}->>'linkId' = ${String(link)}`)
  return (await tx.select({ id: portalEdits.id }).from(portalEdits).where(since).limit(1)).length > 0
}

// 방금 한 것만 거꾸로. 새로 만든 레이블은 남긴다 — 그사이 다른 줄에 붙었을 수 있다.
// 이번에 담은 상황은 새 링크에서도 뺀다 — 뒤에 상황 밖에서 되살려도 말없이 담긴 채 돌아오지 않게
export function undoCapture(db: Exec, trace: CaptureTrace): Promise<CaptureUndone> {
  return db.transaction(async (tx): Promise<CaptureUndone> => {
    const [link] = await tx.select(pickLinks).from(links).where(eq(links.id, trace.link)).for('update')
    if (!link || (await lastEditOf(tx, trace.link)) !== trace.edit) return { result: 'edited' }
    if (await attachedSince(tx, trace)) return { result: 'linked' }
    if (trace.held.length) await setLink(tx, link, { situationIds: link.situationIds.filter((id) => !trace.held.includes(id)) })
    if (trace.how !== 'new') await setLink(tx, link, { labelIds: link.labelIds.filter((id) => !trace.added.includes(id)), ...(trace.how === 'restored' && trace.back) })
    if (trace.how !== 'had') await setTrashed(tx, link, new Date())
    return { result: 'undone', how: trace.how, kept: trace.made }
  })
}
