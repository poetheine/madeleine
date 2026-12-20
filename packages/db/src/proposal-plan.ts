// 제안을 받아들이면 "이렇게 된다"를 짠다 (이슈 #125 덩이 2 · 4, docs/security/security-n8n-proposals.md P11 ~ P14 · P16).
// 순수 함수 — 목록을 낼 때와 받아들일 때 같은 함수로 짜서 봉인(SHA-256)을 견준다. DB 저장소(proposals.ts)와 개발 사이트의 메모리 저장소가 함께 쓴다.
// 까닭은 고정 낱말만 — 받은 글 · 주소를 싣지 않는다
import { createHash } from 'node:crypto'
import { cleanCueText, CUE_NAME_MAX, CUE_NOTE_MAX, hasCueBadChar } from './cue.ts'
import { EditError } from './edit-error.ts'
import { checkUrl } from './keywords.ts'
import { LABEL_IDS_MAX } from './labels.ts'
import type { TagFrom } from './tables/portal/proposals.ts'
import { matchLabel, restOf, tagKey, tagsOf, uniqueTags, type LabelMatch } from './tags.ts'

export type PlanLabel = { id: number; name: string; nameKey: string; deletedAt: Date | string | null }
export type PlanLink = { id: number; url: string; label: string; note: string; labelIds: readonly number[]; deletedAt: Date | string | null }
export type PlanSource = { id: number; receivedId: string; text: string | null; url: string | null; title: string | null; tags: readonly { name: string; from: TagFrom }[] }

export type AcceptPlan = {
  how: 'new' | 'restored' | 'had' | null // 새 링크 · 휴지통에서 되살림 · 있는 링크에 더함. null = 받아들일 수 없음
  why: string | null // 받아들일 수 없는 까닭
  url: string | null
  link: { id: number; name: string } | null // 이미 있는 링크
  name: string // 새로 적힐 이름 (빈 글 = 적지 않음)
  note: string // 켜 두면 새로 적힐 메모 (빈 글 = 적지 않음)
  labels: { id: number; name: string }[] // 이번에 더할 레이블
  back: { note: string; labels: { id: number; name: string; trashed: boolean }[] } | null // 되살림일 때: 그 링크에 전부터 있어 함께 살아나는 것. 메모를 끄면 note를 비운다
  tags: ({ name: string; from: TagFrom } & LabelMatch)[]
  left: string[] // 옮기지 못하는 것과 까닭
  risky: boolean // 비밀이 든 주소일 수 있음 — 화면이 체크를 꺼 둔다
}

// 흐름이 준 이름 → 표에 넣을 꼴. 글에 있던 태그인지는 원본으로 견준다
export function tagsBodyOf(text: string | null, names: readonly string[]) {
  const mine = new Set(tagsOf(text ?? '').map(tagKey))
  return { tags: uniqueTags(names).map((name) => ({ name, from: mine.has(tagKey(name)) ? ('text' as const) : ('flow' as const) })) }
}

// ── 받은 주소에만 더 보는 것 (P14) — checkUrl은 고치지 않는다 (있는 링크의 판정이 바뀌므로) ──
const SECRET_WORDS = new Set(['token', 'key', 'secret', 'sig', 'signature', 'code', 'auth', 'password', 'invite'])
const decoded = (s: string) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}
// 물음 · 조각의 이름에 그 낱말이 있나 (access_token · accessToken · api-key도)
function hasSecretName(u: URL): boolean {
  return `${u.search}&${u.hash}`.split(/[?&#;]/).some((part) =>
    decoded(part.split('=')[0])
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .toLowerCase()
      .split(/[^a-z]+/)
      .some((w) => SECRET_WORDS.has(w)),
  )
}

export function receivedUrl(raw: string): { ok: true; url: string; risky: boolean } | { ok: false; why: string } {
  if (hasCueBadChar(raw)) return { ok: false, why: '주소에 보이지 않는 글자가 있다' }
  let u: URL
  let url: string
  try {
    url = checkUrl(raw)
    u = new URL(url)
  } catch (e) {
    if (e instanceof EditError || e instanceof TypeError) return { ok: false, why: '링크로 받지 않는 주소다' }
    throw e
  }
  if (u.username || u.password) return { ok: false, why: '주소에 사용자 이름 · 비밀번호가 들어 있다' }
  return { ok: true, url, risky: hasSecretName(u) }
}

// link = 그 주소의 링크 (휴지통 포함, 없으면 null) · labels = 모든 레이블 (휴지통 포함)
export function planAccept(src: PlanSource, link: PlanLink | null, labels: readonly PlanLabel[]): AcceptPlan {
  const tags = src.tags.map(({ name, from }) => ({ name, from, ...matchLabel(name, labels) }))
  const plan: AcceptPlan = { how: null, why: null, url: src.url, link: null, name: '', note: '', labels: [], back: null, tags, left: [], risky: false }
  if (!src.url) return { ...plan, why: '링크가 없다 — 메모 표가 생기면' }
  const address = receivedUrl(src.url)
  if (!address.ok) return { ...plan, why: address.why }

  plan.url = address.url
  plan.risky = address.risky
  plan.link = link ? { id: link.id, name: link.label } : null
  const had = new Set(link?.labelIds ?? [])
  for (const t of tags) if (t.state === 'known' && !had.has(t.label.id) && !plan.labels.some((l) => l.id === t.label.id)) plan.labels.push(t.label)
  if (had.size + plan.labels.length > LABEL_IDS_MAX) return { ...plan, why: `레이블이 줄 하나에 ${LABEL_IDS_MAX}개를 넘는다` }

  // 이름 · 메모: 같은 글자 검사에 걸리면 자르거나 고치지 않고 비운다 (P13)
  const name = cleanCueText(src.title ?? '', '이름', CUE_NAME_MAX)
  if (!name.ok) plan.left.push(`제목은 옮기지 않음 — ${name.reason}`)
  else if (link?.label && name.text && name.text !== link.label) plan.left.push('제목은 옮기지 않음 — 그 링크에 이미 이름이 있다')
  else if (!link?.label) plan.name = name.text
  const note = cleanCueText(restOf(src.text ?? ''), '메모', CUE_NOTE_MAX, { multiline: true })
  if (!note.ok) plan.left.push(`나머지 글은 옮기지 않음 — ${note.reason}`)
  else if (link?.note && note.text && note.text !== link.note) plan.left.push('나머지 글은 옮기지 않음 — 그 링크에 이미 메모가 있다')
  else if (!link?.note) plan.note = note.text

  plan.how = !link ? 'new' : link.deletedAt ? 'restored' : 'had'
  if (link?.deletedAt) {
    const nameOf = (id: number) => labels.find((l) => l.id === id)
    plan.back = { note: link.note, labels: link.labelIds.map((id) => ({ id, name: nameOf(id)?.name ?? `${id}번`, trashed: !!nameOf(id)?.deletedAt })) }
  }
  return plan
}

export const sealOf = (src: Pick<PlanSource, 'id' | 'receivedId'>, plan: AcceptPlan): string =>
  createHash('sha256').update(JSON.stringify([src.id, src.receivedId, plan])).digest('hex')

// ── 처음 보는 태그 (기획안 5-4) — 링크가 될 수 있는 줄에서만, 태그마다 한 번 ──
export type UnknownTag = { name: string; count: number; state: LabelMatch['state']; label: LabelMatch['label'] }
export function unknownTags(plans: readonly AcceptPlan[]): UnknownTag[] {
  const out = new Map<string, UnknownTag>()
  for (const p of plans) {
    if (!p.how) continue
    for (const { name, state, label } of p.tags) {
      if (state === 'known') continue
      const was = out.get(tagKey(name))
      out.set(tagKey(name), was ? { ...was, count: was.count + 1 } : { name, count: 1, state, label })
    }
  }
  return [...out.values()].sort((a, b) => b.count - a.count)
}
