import type { Keyword } from './types'
import { normalize } from './match'

// 연관 키워드 (계산) — docs/plan/plan-ceo-keyword-board.md 18절 · 18-14 정한 것. 순수 함수, 저장하지 않는다.
// 한 줄의 글 컬럼(언급하는 쪽)에 다른 줄의 이름(언급되는 쪽)이 나오면 잇는다. 맞춤은 같게 보는 규칙(normalize) 뒤
// "낱말 통째 + 닫힌 조사 목록". [[ ]]로 감싼 낱말이 아직 키워드가 아니면 후보 (저절로 등록하지 않는다)

// 읽는 칸 (언급하는 쪽, 정한 것 1): 메모 · 변형 · 검색에 덧붙일 말 · 풀어 쓴 말 · (문장 키워드면) 키워드 자신. 링크 이름은 읽지 않는다
export type RelatedField = 'note' | 'alias' | 'searchWith' | 'expansion' | 'term'
export const RELATED_FIELD_LABEL: Record<RelatedField, string> = { note: '메모에서', alias: '변형에서', searchWith: '검색에 덧붙임에서', expansion: '풀어 쓴 말에서', term: '키워드 글에서' }

// 닫힌 조사 목록 (18-5 ②(다) · 18-7). 목록 밖 꼬리(마다 · 한테 · 이라는 …)는 놓친다 — 넓히면 「메모리」 같은 낱말이 다시 걸린다
export const PARTICLES = ['을', '를', '이', '가', '은', '는', '에', '에서', '의', '로', '으로', '와', '과', '도', '만', '까지', '부터', '처럼', '보다'] as const

export type Related = { keyword: Keyword; from: RelatedField[]; matched: string } // matched = 맞은 이름 (보낸 글자 그대로)
export type Candidate = { text: string; from: RelatedField[] } // [[ ]] 안의 글 (앞뒤 빈칸만 지움)
export type Mentions = { out: Related[]; in: Related[]; candidates: Candidate[] }

const LINK = /\[\[([^[\]]+)\]\]/g

// 머리에 보일 때: [[x]] → x (괄호 없이, 정한 것 3)
export const unwrapLinks = (s: string) => s.replace(LINK, '$1')

// 문장 키워드: 빈칸이 든 키워드 (같게 보는 규칙 뒤)
const isSentence = (term: string) => normalize(term).includes(' ')

type Text = { field: RelatedField; text: string }
const textsOf = (k: Keyword): Text[] => [
  ...(k.note ? [{ field: 'note' as const, text: k.note }] : []),
  ...k.aliases.filter(Boolean).map((a) => ({ field: 'alias' as const, text: a })),
  ...(k.searchWith ? [{ field: 'searchWith' as const, text: k.searchWith }] : []),
  ...(k.expansion ? [{ field: 'expansion' as const, text: k.expansion }] : []),
  ...(isSentence(k.term) ? [{ field: 'term' as const, text: k.term }] : []),
]

// 찾는 이름 (언급되는 쪽): 키워드 · 풀어 쓴 말 · 변형 — 찾기 칸이 보는 셋과 같다. 검색에 덧붙일 말은 넣지 않는다. 한 글자 이름은 찾지 않는다
const namesOf = (k: Keyword): string[] => {
  const seen = new Set<string>()
  return [k.term, k.expansion, ...k.aliases].filter((n) => {
    const key = normalize(n ?? '')
    if ([...key].length < 2 || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

const WORD = /[\p{L}\p{N}]/u
const isWordChar = (ch: string | undefined) => ch !== undefined && WORD.test(ch)

// 같게 본 글 t 안에 같게 본 이름 n이 낱말 통째로 (뒤에 조사 하나는 붙어도) 나오나
export function mentionsName(text: string, name: string): boolean {
  const t = normalize(text)
  const n = normalize(name)
  if ([...n].length < 2) return false
  for (let at = t.indexOf(n); at !== -1; at = t.indexOf(n, at + 1)) {
    if (isWordChar(t[at - 1])) continue
    const rest = t.slice(at + n.length)
    if (!isWordChar(rest[0])) return true
    if (PARTICLES.some((p) => rest.startsWith(p) && !isWordChar(rest[p.length]))) return true
  }
  return false
}

// texts 가운데 names 하나라도 나오는 칸들 · 처음 맞은 이름
function find(texts: Text[], names: string[]): { from: RelatedField[]; matched: string } | null {
  const from: RelatedField[] = []
  let matched = ''
  for (const { field, text } of texts) {
    const hit = names.find((n) => mentionsName(text, n))
    if (hit === undefined) continue
    if (!from.includes(field)) from.push(field)
    if (!matched) matched = hit
  }
  return from.length ? { from, matched } : null
}

// 펼친 한 줄 k의 연관: out = k의 글이 언급한 키워드 · in = k의 이름을 언급한 키워드 · candidates = [[ ]]로 감싼, 아직 키워드가 아닌 말.
// keywords = 지금 보이는 줄 전부 (휴지통의 줄은 받아 오지 않으므로 빠진다). 자기 자신은 양쪽 모두에서 뺀다. 차례는 keywords의 차례
export function mentions(k: Keyword, keywords: Keyword[]): Mentions {
  const others = keywords.filter((o) => o.id !== k.id)
  const mine = textsOf(k)
  const myNames = namesOf(k)
  const out: Related[] = []
  const inn: Related[] = []
  for (const o of others) {
    const a = find(mine, namesOf(o))
    if (a) out.push({ keyword: o, ...a })
    const b = find(textsOf(o), myNames)
    if (b) inn.push({ keyword: o, ...b })
  }
  // 후보: [[x]]의 x가 어느 줄(자기 자신 포함)의 키워드 · 풀어 쓴 말 · 변형과도 같지 않을 때. 한 글자는 빼고(찾지 않는 이름이라 등록해도 잇지 못함), 같은 말은 한 번
  const known = new Set(keywords.flatMap((o) => [o.term, o.expansion, ...o.aliases]).map(normalize))
  const candidates: Candidate[] = []
  for (const { field, text } of mine) {
    for (const m of text.matchAll(LINK)) {
      const raw = m[1].trim()
      const key = normalize(raw)
      if ([...key].length < 2 || known.has(key)) continue
      const same = candidates.find((c) => normalize(c.text) === key)
      if (same) {
        if (!same.from.includes(field)) same.from.push(field)
      } else candidates.push({ text: raw, from: [field] })
    }
  }
  return { out, in: inn, candidates }
}

// 정한 것 6: 키워드 이름이 바뀌어 [[옛 이름]]이 후보로 되돌아간 경우 — 권하는 글만 (자동 고침 없음).
// before · after = 고치기 전 · 뒤의 줄들. 이름(term)이 바뀌었고, 옛 이름이 이제 어느 줄의 이름도 아니고, 다른 줄의 글에 [[옛 이름]]이 있을 때
export type RenameHint = { keyword: Keyword; oldTerm: string; referrers: Keyword[] }
export function renameHints(before: Keyword[], after: Keyword[]): RenameHint[] {
  const known = new Set(after.flatMap((o) => [o.term, o.expansion, ...o.aliases]).map(normalize))
  const hints: RenameHint[] = []
  for (const now of after) {
    const was = before.find((b) => b.id === now.id)
    if (!was) continue
    const oldKey = normalize(was.term)
    if (!oldKey || oldKey === normalize(now.term) || known.has(oldKey)) continue
    const referrers = after.filter((o) => o.id !== now.id && textsOf(o).some(({ text }) => [...text.matchAll(LINK)].some((m) => normalize(m[1]) === oldKey)))
    if (referrers.length) hints.push({ keyword: now, oldTerm: was.term, referrers })
  }
  return hints
}
