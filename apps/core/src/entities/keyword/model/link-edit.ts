// 고치기 폼에서 링크 · 내비게이션 고치기 (docs/plan/plan-ceo-keyword-board.md 20-4 정한 것). 순수 함수만 — 화면 · 요청은 모른다
// - 줄마다 고친 것(LinkEdits, 잇는 줄 id → 고친 칸)과 폼에서 붙일 것(PendingAttach)을 저장 때 한 계획(SavePlan)으로 묶는다
// - 대표 홈페이지를 떼거나 역할을 바꾸면 그 아래 내비게이션도 함께 떼진다 (정한 것 4 — 서버가 한 트랜잭션으로, 화면은 미리 센다)
// - 링크 이름 · 주소는 링크 줄(portal.links)을 고친다 — 그 링크를 쓰는 모든 키워드에 보인다 (정한 것 2)
import { linkVerdict } from './find'
import type { KeywordLink, Link, LinkRole } from './types'

export const HAND_ROLES = ['home', 'repo', 'saved'] as const satisfies readonly LinkRole[]
export type HandRole = (typeof HAND_ROLES)[number]

export type LinkTables = { links: Link[]; keywordLinks: KeywordLink[] }

// 줄 하나에서 고친 것 (고치지 않은 칸은 없음). detach = "뗄 것" 표시 (저장 때 뗀다)
export type LinkEdit = { label?: string; url?: string; role?: HandRole; detach?: boolean }
export type LinkEdits = Record<number, LinkEdit>

// 폼 안 붙이기 줄로 더한 것 (저장 때 붙인다 — 닫으면 붙지 않는다). key = 화면 안에서만 쓰는 번호
export type PendingAttach = { key: number; url: string; label: string; role: LinkRole; under?: number }

export type SavePlan = {
  linkPatches: { linkId: number; patch: { label?: string; url?: string } }[] // PATCH /api/data/portal.links/:id
  roleChanges: { klId: number; role: HandRole }[] // PATCH /api/data/portal.keywords/:id/links/:klId
  detaches: number[] // POST /api/data/portal.keywords/:id/links/:klId/detach — 함께 떼질 내비게이션은 빼고 (서버가 뗀다)
  attaches: PendingAttach[] // POST /api/data/portal.keywords/:id/links
}

// 이 키워드의 한 역할 링크 (차례대로). 지운 링크는 links에 없으므로 빠진다
export function linksOf(t: LinkTables, keywordId: number, role: LinkRole, under?: number) {
  return t.keywordLinks
    .filter((kl) => kl.keywordId === keywordId && kl.role === role && (under === undefined || kl.under === under))
    .sort((a, b) => a.position - b.position || a.id - b.id)
    .flatMap((kl) => {
      const link = t.links.find((l) => l.id === kl.linkId)
      return link ? [{ kl, link }] : []
    })
}

// 다른 키워드 몇 개가 이 링크를 쓰나 — 살아 있는 키워드(live)만 센다 (휴지통의 키워드를 가리키는 잇는 줄이 남아 있어서)
export function sharedWith(t: LinkTables, linkId: number, keywordId: number, live: ReadonlySet<number>): number {
  const others = t.keywordLinks.filter((kl) => kl.linkId === linkId && kl.keywordId !== keywordId && live.has(kl.keywordId))
  return new Set(others.map((kl) => kl.keywordId)).size
}

// 이 줄을 저장하면 함께 떼질 내비게이션 (잇는 줄 id): 대표 홈페이지를 떼거나 다른 역할로 바꿀 때만
export function cascadeOf(t: LinkTables, kl: KeywordLink, edit: LinkEdit | undefined): number[] {
  if (kl.role !== 'home' || !edit) return []
  if (!edit.detach && (edit.role ?? 'home') === 'home') return []
  return t.keywordLinks.filter((x) => x.keywordId === kl.keywordId && x.role === 'nav' && x.under === kl.id).map((x) => x.id)
}

// 이 키워드에서 함께 떼질 내비게이션 전부
export function cascaded(t: LinkTables, keywordId: number, edits: LinkEdits): Set<number> {
  const out = new Set<number>()
  for (const kl of t.keywordLinks) if (kl.keywordId === keywordId) for (const id of cascadeOf(t, kl, edits[kl.id])) out.add(id)
  return out
}

// 주소 칸: 서버 checkUrl과 **같은 함수**(@madeleine/db/links classifyLink)의 까닭 — 따로 규칙을 적지 않는다 (#75, B2). 서버가 다시 본다. 문제가 없으면 null
export function urlProblem(raw: string, enabled?: ReadonlySet<string>): string | null {
  const v = linkVerdict(raw, enabled)
  return v.kind === 'blocked' ? v.reason : null
}

export const LABEL_MAX = 200

// 저장 전에 화면에서 보는 문제 (뗄 줄은 보지 않는다)
export function problemsOf(t: LinkTables, keywordId: number, edits: LinkEdits): string[] {
  const gone = cascaded(t, keywordId, edits)
  const out: string[] = []
  for (const kl of t.keywordLinks) {
    const e = edits[kl.id]
    if (kl.keywordId !== keywordId || !e || e.detach || gone.has(kl.id)) continue
    if (e.url !== undefined) {
      const p = urlProblem(e.url)
      if (p) out.push(p)
    }
    if (e.label !== undefined && e.label.trim().length > LABEL_MAX) out.push(`링크 이름은 ${LABEL_MAX}자까지`)
  }
  return out
}

// 고친 것 → 보낼 요청들. 바뀌지 않은 칸 · 이미 없는 줄은 뺀다 (저장 중 일부가 실패해 다시 읽은 뒤에도 그대로 쓸 수 있게)
export function planSave(t: LinkTables, keywordId: number, edits: LinkEdits, pending: readonly PendingAttach[]): SavePlan {
  const mine = new Map(t.keywordLinks.filter((kl) => kl.keywordId === keywordId).map((kl) => [kl.id, kl]))
  const linkById = new Map(t.links.map((l) => [l.id, l]))
  const gone = cascaded(t, keywordId, edits)
  const patches = new Map<number, { label?: string; url?: string }>()
  const roleChanges: SavePlan['roleChanges'] = []
  const detaches: number[] = []
  for (const kl of [...mine.values()].sort((a, b) => a.id - b.id)) {
    const e = edits[kl.id]
    const link = linkById.get(kl.linkId)
    if (!e || !link || gone.has(kl.id)) continue
    if (e.detach) {
      detaches.push(kl.id)
      continue
    }
    const patch: { label?: string; url?: string } = {}
    if (e.label !== undefined && e.label.trim() !== link.label) patch.label = e.label.trim()
    if (e.url !== undefined && e.url.trim() !== link.url) patch.url = e.url.trim()
    if (Object.keys(patch).length) patches.set(link.id, { ...patches.get(link.id), ...patch })
    if (e.role && e.role !== kl.role && kl.role !== 'nav') roleChanges.push({ klId: kl.id, role: e.role })
  }
  // 함께 떼질 홈페이지 아래로 붙일 내비게이션은 붙이지 않는다 (붙일 자리가 없어진다)
  const leaving = new Set([...detaches, ...roleChanges.filter((r) => mine.get(r.klId)?.role === 'home').map((r) => r.klId)])
  const attaches = pending.filter((p) => p.under === undefined || (mine.has(p.under) && !leaving.has(p.under)))
  return { linkPatches: [...patches].map(([linkId, patch]) => ({ linkId, patch })), roleChanges, detaches, attaches }
}

export const planSize = (p: SavePlan) => p.linkPatches.length + p.roleChanges.length + p.detaches.length + p.attaches.length

// 저장한 뒤 알림 글 (고친 것만)
export function planSummary(p: SavePlan, navWith: number): string {
  const parts: string[] = []
  if (p.linkPatches.length) parts.push(`링크 고침 ${p.linkPatches.length}`)
  if (p.roleChanges.length) parts.push(`역할 바꿈 ${p.roleChanges.length}`)
  if (p.detaches.length || navWith) parts.push(`뗌 ${p.detaches.length + navWith}${navWith ? ` (내비게이션 ${navWith} 함께)` : ''}`)
  if (p.attaches.length) parts.push(`붙임 ${p.attaches.length}`)
  return parts.join(' · ')
}
