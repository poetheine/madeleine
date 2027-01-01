// 제안(portal.proposals) 읽기 · 쓰기 · 받아들이기 · 되돌리기 — 이 기능의 전용 함수 (이슈 #125 덩이 2 · 4, docs/security/security-n8n-proposals.md P6 · P7 · P11 ~ P18 · P26).
// 데이터 길(DATA_TABLES) 밖이다. 부르는 곳은 /api/received/proposals 아래 길뿐 (apps/core-api/src/proposals.ts).
// 지킬 것:
// - 모든 함수는 DB 오류를 SQLSTATE 낱말만 든 ReceivedDbError로 다시 던진다 (링크 · 고친 기록 쓰기까지). 그래서 attachLink를 부르지 않는다
// - portal.edits에는 링크의 고침만. 제안의 고침 · 태그 글은 적지 않는다
// - 받아들이기 · 되돌리기는 한 건에 트랜잭션 하나 — 링크 · 받은 것 · 제안이 함께 바뀌거나 하나도 안 바뀐다
import { and, asc, desc, eq, gt, inArray, isNull, ne, notExists, notInArray, sql } from 'drizzle-orm'
import type { Exec } from './client.ts'
import { checkLabelIds, isWordLabel, parseLabelIds } from './labels.ts'
import { lastEditOf, logLink, setLink, setTrashed } from './link-log.ts'
import { planAccept, receivedUrl, sealOf, type AcceptPlan, type PlanSource } from './proposal-plan.ts'
import { isReceivedId, safely } from './received.ts'
import { keywordLinks } from './tables/portal/keyword-links.ts'
import { labels } from './tables/portal/labels.ts'
import { links } from './tables/portal/links.ts'
import { portalEdits } from './tables/portal/edits.ts'
import { proposals, type Applied, type ProposalState, type TagsBody } from './tables/portal/proposals.ts'
import { received } from './tables/portal/received.ts'

const guard = <T>(run: () => Promise<T>) => safely(run, 'portal.proposals')

// 목록의 한 줄. 열린 것만 plan · seal이 있다
export type ProposalRow = { id: number; receivedId: string; state: ProposalState; plan: AcceptPlan | null; seal: string | null }
export type ProposalValues = { receivedId: string; flow: string; flowRev: number; run: string; kind: 'tags'; body: TagsBody }
// 한 건의 끝 (고정 낱말): done 됨 · already 이미 받아들임(겹친 누름) · changed 그사이 바뀜 · edited 사용자가 그 링크를 고침 · linked 키워드에 붙음 · refused 받아들일 수 없음 · missing 없음 · failed DB 오류 (그 건만 안 바뀜)
export type DecideResult = 'done' | 'already' | 'changed' | 'edited' | 'linked' | 'refused' | 'missing' | 'failed'

const pickLabels = { id: labels.id, name: labels.name, nameKey: labels.nameKey, deletedAt: labels.deletedAt }
const pickLinks = { id: links.id, url: links.url, label: links.label, note: links.note, labelIds: links.labelIds, deletedAt: links.deletedAt }
type Source = { id: number; receivedId: string; body: TagsBody; text: string | null; url: string | null; title: string | null }
const sourceOf = ({ body, ...rest }: Source): PlanSource => ({ ...rest, tags: body.tags })
const addressOf = (url: string | null): string | null => {
  const a = url === null ? null : receivedUrl(url)
  return a?.ok ? a.url : null
}

// 모든 상태의 제안. 원본이 휴지통에 있으면 숨는다 (되살리면 돌아온다). 받은 때 최근 것부터
export function listProposals(db: Exec): Promise<ProposalRow[]> {
  return guard(async () => {
    const rows = await db
      .select({ id: proposals.id, receivedId: proposals.receivedId, state: proposals.state, body: proposals.body, text: received.text, url: received.url, title: received.title })
      .from(proposals)
      .innerJoin(received, eq(proposals.receivedId, received.id))
      .where(isNull(received.deletedAt))
      .orderBy(desc(received.relayedAt), desc(proposals.id))
    const open = rows.filter((r) => r.state === 'open')
    const urls = [...new Set(open.flatMap((r) => addressOf(r.url) ?? []))]
    const known = open.length ? await db.select(pickLabels).from(labels).where(isWordLabel) : []
    const have = urls.length ? await db.select(pickLinks).from(links).where(inArray(links.url, urls)) : []
    return rows.map(({ state, ...r }) => {
      if (state !== 'open') return { id: r.id, receivedId: r.receivedId, state, plan: null, seal: null }
      const src = sourceOf(r)
      const plan = planAccept(src, have.find((l) => l.url === addressOf(r.url)) ?? null, known)
      return { id: r.id, receivedId: r.receivedId, state, plan, seal: sealOf(src, plan) }
    })
  })
}

// 모아 보낼 것: 이 흐름의 제안 줄이 없고 · 휴지통이 아니고 · 옮기지 않은 것, 오래된 것부터 (P9)
export function waitingReceived(db: Exec, flow: string, skip: readonly string[]): Promise<string[]> {
  return guard(async () => {
    const mine = db
      .select({ one: sql`1` })
      .from(proposals)
      .where(and(eq(proposals.receivedId, received.id), eq(proposals.flow, flow)))
    const rows = await db
      .select({ id: received.id })
      .from(received)
      .where(and(isNull(received.deletedAt), isNull(received.movedTo), notExists(mine), skip.length ? notInArray(received.id, [...skip]) : undefined))
      .orderBy(asc(received.relayedAt), asc(received.id))
    return rows.map((r) => r.id)
  })
}

export function proposalStateOf(db: Exec, receivedId: string, flow: string): Promise<ProposalState | null> {
  if (!isReceivedId(receivedId)) return Promise.resolve(null)
  return guard(async () => {
    const [row] = await db
      .select({ state: proposals.state })
      .from(proposals)
      .where(and(eq(proposals.receivedId, receivedId.toLowerCase()), eq(proposals.flow, flow)))
    return row?.state ?? null
  })
}

// 저장 — 상태 검사와 한 문장 (P26). again = 사용자가 그 건을 직접 다시 눌렀나 (물린 것도 다시 연다). false = 바뀐 줄 0 (이미 받아들임 · 물림)
export function saveProposal(db: Exec, { receivedId, flow, flowRev, run, kind, body }: ProposalValues, again: boolean): Promise<boolean> {
  return guard(async () => {
    const now = new Date()
    const rows = await db
      .insert(proposals)
      .values({ receivedId, flow, flowRev, run, kind, body })
      .onConflictDoUpdate({
        target: [proposals.receivedId, proposals.flow],
        set: { flowRev, run, kind, body, state: 'open', decidedAt: null, updatedAt: now },
        setWhere: inArray(proposals.state, again ? ['open', 'dismissed'] : ['open']),
      })
      .returning({ id: proposals.id })
    return rows.length > 0
  })
}

// 물리기 · 다시 제안 받기
const turn = (from: ProposalState, to: ProposalState) => (db: Exec, id: number): Promise<DecideResult> =>
  guard(async () => {
    const now = new Date()
    const rows = await db
      .update(proposals)
      .set({ state: to, decidedAt: to === 'open' ? null : now, updatedAt: now })
      .where(and(eq(proposals.id, id), eq(proposals.state, from)))
      .returning({ id: proposals.id })
    return rows.length ? 'done' : 'changed'
  })
export const dismissProposal = turn('open', 'dismissed')
export const reopenProposal = turn('dismissed', 'open')

// ── 받아들이기 (P12): 잠그고 → 다시 짜서 봉인을 견주고 → 링크 · 고친 기록 · moved_to · 제안을 함께 ──
export function acceptProposal(db: Exec, id: number, seal: string, withNote: boolean): Promise<DecideResult> {
  return guard(() =>
    db.transaction(async (tx): Promise<DecideResult> => {
      const [p] = await tx.select().from(proposals).where(eq(proposals.id, id)).for('update')
      if (!p) return 'missing'
      if (p.state !== 'open') return p.state === 'accepted' ? 'already' : 'changed'
      const [r] = await tx.select().from(received).where(eq(received.id, p.receivedId)).for('update')
      if (!r || r.deletedAt || r.movedTo) return 'changed'
      const known = await tx.select(pickLabels).from(labels).where(isWordLabel).for('share')
      const address = addressOf(r.url)
      const [link = null] = address === null ? [] : await tx.select(pickLinks).from(links).where(eq(links.url, address)).for('update')
      const src = sourceOf({ id: p.id, receivedId: p.receivedId, body: p.body, text: r.text, url: r.url, title: r.title })
      const plan = planAccept(src, link, known)
      if (sealOf(src, plan) !== seal) return 'changed'
      if (!plan.how || plan.url === null) return 'refused'

      const had = [...(link?.labelIds ?? [])]
      const added = plan.labels.map((l) => l.id)
      const labelIds = checkLabelIds(parseLabelIds([...had, ...added]), had, known)
      const note = withNote ? plan.note : ''
      const before = link ? await lastEditOf(tx, link.id) : 0
      let linkId: number
      let cleared: number | undefined
      if (!link) {
        const values = { url: plan.url, label: plan.name, note, labelIds, origin: 'received' } // 이름 · 메모가 사용자의 글이 아니라는 표시 (P15)
        const [made] = await tx.insert(links).values(values).onConflictDoNothing({ target: links.url }).returning({ id: links.id })
        if (!made) return 'changed' // 그사이 같은 주소가 생김
        linkId = made.id
        await logLink(tx, linkId, '(new)', null, values)
      } else {
        linkId = link.id
        if (link.deletedAt) await setTrashed(tx, link, null)
        await setLink(tx, link, { ...(added.length && { labelIds }), ...(plan.name && { label: plan.name }), ...(note && { note }) })
        // 되살리되 메모는 빼기 (정한 것 10 (나)) — 옛 메모를 비우고 기록에 남긴다
        if (!withNote && plan.back?.note) {
          await setLink(tx, link, { note: '' })
          cleared = await lastEditOf(tx, linkId)
        }
      }
      const fields: Applied['fields'] = [...(plan.name ? (['label'] as const) : []), ...(note ? (['note'] as const) : [])]
      const applied: Applied = { link: linkId, how: plan.how, labels: added, fields, before, edit: await lastEditOf(tx, linkId), ...(cleared !== undefined && { cleared }) }
      const now = new Date()
      await tx.update(received).set({ movedTo: `link:${linkId}` }).where(eq(received.id, r.id))
      await tx.update(proposals).set({ state: 'accepted', applied, decidedAt: now, updatedAt: now }).where(eq(proposals.id, id))
      return 'done'
    }),
  )
}

// ── 되돌리기 (P18): 그 뒤의 고친 기록이 없을 때만, applied에 적힌 것만 거꾸로 ──
function undoOne(db: Exec, id: number): Promise<DecideResult> {
  return guard(() =>
    db.transaction(async (tx): Promise<DecideResult> => {
      const [p] = await tx.select().from(proposals).where(eq(proposals.id, id)).for('update')
      if (!p) return 'missing'
      if (p.state !== 'accepted' || !p.applied) return 'changed'
      const { link: linkId, how, labels: added, fields, before, edit, cleared } = p.applied
      const [link] = await tx.select(pickLinks).from(links).where(eq(links.id, linkId)).for('update')
      if (!link || (await lastEditOf(tx, linkId)) !== edit) return 'edited'
      // 같은 링크를 그 뒤에 받아들인 제안이 남아 있으면 그것부터 (고친 것이 없는 건은 기록이 없어 위에서 안 걸린다)
      const others = await tx.select({ id: proposals.id, at: proposals.decidedAt }).from(proposals).where(and(eq(proposals.state, 'accepted'), ne(proposals.id, id), sql`(${proposals.applied}->>'link')::int = ${linkId}`))
      if (others.some((o) => (o.at?.getTime() ?? 0) > (p.decidedAt?.getTime() ?? 0))) return 'edited'
      if (how === 'new') {
        const [used] = await tx.select({ id: keywordLinks.id }).from(keywordLinks).where(eq(keywordLinks.linkId, linkId)).limit(1)
        if (used) return 'linked'
      } else if (how === 'restored') {
        // 되살린 링크에는 전부터 붙은 줄이 있을 수 있다 — 되살린 뒤에 새로 붙은 것만 본다
        const [used] = await tx
          .select({ id: portalEdits.id })
          .from(portalEdits)
          .where(and(eq(portalEdits.table, 'portal.keyword_links'), eq(portalEdits.field, '(new)'), gt(portalEdits.id, edit), sql`${portalEdits.after}->>'linkId' = ${String(linkId)}`))
          .limit(1)
        if (used) return 'linked'
      }
      if (how !== 'new') {
        const labelIds = added.length ? { labelIds: link.labelIds.filter((x) => !added.includes(x)) } : {}
        const [old] = cleared === undefined ? [] : await tx.select({ note: portalEdits.before }).from(portalEdits).where(eq(portalEdits.id, cleared))
        await setLink(tx, link, { ...labelIds, ...Object.fromEntries(fields.map((f) => [f, ''])), ...(typeof old?.note === 'string' && { note: old.note }) })
      }
      const now = new Date()
      if (how !== 'had') await setTrashed(tx, link, now)
      await tx.update(received).set({ movedTo: null }).where(and(eq(received.id, p.receivedId), eq(received.movedTo, `link:${linkId}`)))
      await tx.update(proposals).set({ state: 'open', applied: null, decidedAt: null, updatedAt: now }).where(eq(proposals.id, id))
      // 같은 링크를 이 건 바로 앞에 받아들인 제안: 링크가 그때의 모습으로 돌아왔으니 그 건의 "마지막 기록"을 지금 것으로 옮긴다 — 거꾸로 차례로 이어서 되돌릴 수 있게
      const last = await lastEditOf(tx, linkId)
      await tx
        .update(proposals)
        .set({ applied: sql`jsonb_set(${proposals.applied}, '{edit}', to_jsonb(${last}::int))` })
        .where(and(eq(proposals.state, 'accepted'), sql`(${proposals.applied}->>'link')::int = ${linkId}`, sql`(${proposals.applied}->>'edit')::int = ${before}`))
      return 'done'
    }),
  )
}

// 여러 건은 받아들인 거꾸로 차례로 — 같은 주소가 섞였을 때
export async function undoProposals(db: Exec, ids: readonly number[]): Promise<{ id: number; result: DecideResult }[]> {
  const order = await guard(() => db.select({ id: proposals.id }).from(proposals).where(inArray(proposals.id, [...ids])).orderBy(desc(proposals.decidedAt), desc(proposals.id)))
  const out: { id: number; result: DecideResult }[] = []
  for (const { id } of order) out.push({ id, result: await undoOne(db, id).catch(() => 'failed' as const) })
  return [...out, ...ids.filter((id) => !order.some((o) => o.id === id)).map((id) => ({ id, result: 'missing' as const }))]
}
