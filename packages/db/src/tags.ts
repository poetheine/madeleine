// 태그 규칙 — 폰(apps/relay/web/app.js) · n8n 흐름의 식 · 맥이 함께 지키는 약속의 맥 쪽 (이슈 #125 덩이 1).
// 원본은 docs/plan/plan-n8n-proposals.md 4절, 보이지 않는 글자 · 레이블 짝 찾기는 docs/security/security-n8n-proposals.md P1 · P2.
// 세 곳이 같은 사례 표(infra/n8n/tag-cases.json)를 통과한다 — 시험: apps/core/test/tags.test.ts · n8n-flows.test.ts. 순수 함수만
import { cpLength, hasCueBadChar } from './cue.ts'
import { normalizeName } from './labels.ts'

const NAME_RE = /^[\p{L}\p{M}\p{N}_-]+(?:\/[\p{L}\p{M}\p{N}_-]+)*/u // `/`는 이름 글자 사이에 낀 것만 (4절 7번)
const LETTER_RE = /\p{L}/u
export const TAG_MAX = 50
export const TAGS_MAX = 20 // 줄 하나에 붙는 레이블 수(LABEL_IDS_MAX)와 같게

// 같게 보기: 레이블 이름의 규칙에 `_` = 빈칸 하나를 더한 것
export const tagKey = (name: string) => normalizeName(name.normalize('NFKC').replace(/_/g, ' '))

function namesIn(word: string): string[] {
  if (hasCueBadChar(word)) return [] // 빼서 고치지 않고 낱말째 버린다 — 고치면 다른 태그가 된다 (P1)
  const w = word.normalize('NFKC')
  if (!w.startsWith('#')) return []
  return w.split(/[#,]/).flatMap((piece) => {
    const name = NAME_RE.exec(piece)?.[0] ?? ''
    return LETTER_RE.test(name) && cpLength(name) <= TAG_MAX ? [name] : []
  })
}

export function uniqueTags(names: readonly string[]): string[] {
  const seen = new Map<string, string>()
  for (const n of names) if (!seen.has(tagKey(n))) seen.set(tagKey(n), n)
  return [...seen.values()]
}

// 글 속 태그 — 처음 나온 차례 · 처음 쓴 글자, 같은 것은 하나
export const everyTagOf = (text: string): string[] => uniqueTags(text.split(/\s+/).flatMap(namesIn)) // 자르기 전 (넘친 수를 알릴 때)
export const tagsOf = (text: string): string[] => everyTagOf(text).slice(0, TAGS_MAX)

// 글 끝에 이어진 태그를 뺀 나머지. 문장 가운데의 태그는 문장의 일부라 그대로 둔다
export function restOf(text: string): string {
  let rest = text.trim()
  for (;;) {
    const m = /(?:^|\s)(\S+)$/.exec(rest)
    if (!m || namesIn(m[1]).length === 0) return rest
    rest = rest.slice(0, rest.length - m[1].length).trimEnd()
  }
}

// 이름 하나가 글자 그대로 태그인가 (n8n이 준 이름을 다시 볼 때)
export const isTagName = (name: string): boolean => namesIn(`#${name}`)[0] === name

// ── 레이블 짝 찾기 (P2) ──
// ① 글자 그대로 같은 레이블 ② 없으면 `_` = 빈칸으로 같은 레이블이 하나뿐일 때만 ③ 둘 이상이면 짝 없음. 휴지통 레이블은 붙이지 않는다
type LabelLike = { id: number; name: string; nameKey: string; deletedAt?: Date | string | null }
export type LabelMatch = { state: 'known' | 'trashed'; label: { id: number; name: string } } | { state: 'new' | 'many'; label: null }

export function matchLabel(tag: string, labels: readonly LabelLike[]): LabelMatch {
  const exact = labels.find((l) => l.nameKey === normalizeName(tag))
  const near = exact ? [exact] : labels.filter((l) => tagKey(l.name) === tagKey(tag))
  if (near.length !== 1) return { state: near.length ? 'many' : 'new', label: null }
  const [{ id, name, deletedAt }] = near
  return { state: deletedAt ? 'trashed' : 'known', label: { id, name } }
}
