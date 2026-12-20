import { classifyLink, DEFAULT_APP_LINKS } from '@madeleine/db/links'
import type { Keyword, Match, MatchVia, SearchTemplate, SearchUrl } from './types'

// 맞추기 · 검색 주소 만들기 (docs/plan/plan-ceo-keyword-board.md 5-3절). 시안 plan/ceo-keyword-board/model/match.ts에서 끌어올림.
// 순수 함수 — 입구 갈래도 같은 함수를 쓸 수 있다

// 같게 보는 규칙: 유니코드 NFKC(전각 → 반각) · 앞뒤 빈칸 · 가운데 빈칸 여럿 → 하나 · 영문 소문자.
// 서버 packages/db/src/keywords.ts의 normalizeTerm(term_key)과 같은 규칙 — 둘을 같이 고친다
export const normalize = (s: string) => s.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()

const keysOf = (k: Keyword): { via: MatchVia; text: string }[] => [
  { via: 'term', text: k.term },
  ...(k.expansion ? [{ via: 'expansion' as const, text: k.expansion }] : []),
  ...k.aliases.map((a) => ({ via: 'alias' as const, text: a })),
]

// 한 글자를 친 말에 견준다: 같음(0) · 앞이 같음(1) · 들어 있음(2, 두 글자 이상일 때만) · 안 맞음(null)
export const rankOf = (q: string, text: string): Match['rank'] | null => {
  const t = normalize(text)
  return t === q ? 0 : t.startsWith(q) ? 1 : q.length >= 2 && t.includes(q) ? 2 : null
}

// 친 말 → 맞은 줄들. 같음(0) → 앞이 같음(1) → 들어 있음(2, 두 글자 이상일 때만). 한 줄은 가장 좋은 맞음 하나로, 같은 차례면 term이 이긴다.
// 키워드 · 풀어 쓴 말 · 변형으로 맞은 줄이 먼저, 그 칸들로는 안 맞고 붙은 링크의 이름(linkLabels)으로만 맞은 줄은 그 뒤 (#44).
// 링크 이름은 이름이 있는 것만 본다 — 주소(호스트)는 보지 않는다. 같은 차례 안에서는 들어온 차례(고친 때 최근 것부터)를 지킨다
export function match(query: string, keywords: Keyword[], linkLabels?: (k: Keyword) => string[]): Match[] {
  const q = normalize(query)
  if (!q) return []
  const out: Match[] = []
  for (const k of keywords) {
    let best: Match | null = null
    for (const key of keysOf(k)) {
      const rank = rankOf(q, key.text)
      if (rank === null) continue
      if (!best || rank < best.rank || (rank === best.rank && key.via === 'term')) best = { keyword: k, via: key.via, matched: key.text, rank }
    }
    if (!best && linkLabels) {
      for (const label of linkLabels(k)) {
        if (!label.trim()) continue
        const rank = rankOf(q, label)
        if (rank !== null && (!best || rank < best.rank)) best = { keyword: k, via: 'link', matched: label, rank }
      }
    }
    if (best) out.push(best)
  }
  const tier = (m: Match) => (m.via === 'link' ? 1 : 0)
  return out.sort((a, b) => tier(a) - tier(b) || a.rank - b.rank)
}

// 같은 키워드가 이미 있나 (더하기 전에): 줄의 term · aliases 가운데 같은 것. expansion이 같은 것은 막지 않는다 (서버 findClash와 같은 규칙)
export const sameTerm = (term: string, keywords: Keyword[]) => keywords.find((k) => [k.term, ...k.aliases].some((t) => normalize(t) === normalize(term)))

// 검색에 넣을 말: term + (searchWith 또는 expansion). 덧붙일 말이 이미 term을 품으면 term을 다시 쓰지 않는다
export function queryOf(k: Pick<Keyword, 'term'> & Partial<Pick<Keyword, 'expansion' | 'searchWith'>>): string {
  const extra = (k.searchWith || k.expansion || '').trim()
  if (!extra) return k.term.trim()
  return normalize(extra).includes(normalize(k.term)) ? extra : `${k.term.trim()} ${extra}`
}

// 틀의 {q}를 바꿔 넣는다. 빈칸은 +로. 바깥에 요청하지 않는다 — 글자를 만들 뿐
export function searchUrl(template: SearchTemplate, k: Parameters<typeof queryOf>[0]): SearchUrl {
  const query = queryOf(k)
  return { template, query, url: template.url.replace('{q}', encodeURIComponent(query).replace(/%20/g, '+')) }
}

// 링크 주소에서 보일 호스트 (아이콘을 가져오지 않고 글자로 — 파비콘은 사이트마다 바깥 요청이 생긴다).
// 허용한 앱 링크는 호스트(open · search · file) 대신 앱 이름 "Obsidian" · "VS Code" (#75 정한 것 4) — 묶기도 이것으로
export const hostOf = (url: string) => {
  const v = classifyLink(url, DEFAULT_APP_LINKS)
  if (v.kind === 'app') return v.appName
  try {
    return new URL(url).host.replace(/^www\./, '')
  } catch {
    return url
  }
}

// 링크 주소에서 호스트를 뺀 나머지 (경로 · 물음 · 조각). 첫 화면("/")뿐이면 빈 글 (#44)
// 허용한 앱 링크는 갈 곳 (볼트 · 파일, VS Code 경로의 끝 조각) — 다시 짠 주소에서 읽는다
export const pathOf = (url: string) => {
  const v = classifyLink(url, DEFAULT_APP_LINKS)
  if (v.kind === 'app') return v.place
  try {
    const u = new URL(url)
    const rest = decodeURI(u.pathname + u.search + u.hash)
    return rest === '/' ? '' : rest
  } catch {
    return ''
  }
}

// 우리 문서에서 찾을 말: 키워드 → 풀어 쓴 말 → 변형 (빈 것 · 같은 규칙으로 겹치는 것 빼고). 검색에 덧붙일 말(searchWith)은 넣지 않는다 — 바깥 검색의 갈래 잡기용
export function docTermsOf(k: Pick<Keyword, 'term'> & Partial<Pick<Keyword, 'expansion' | 'aliases'>>): string[] {
  const seen = new Set<string>()
  return [k.term, k.expansion ?? '', ...(k.aliases ?? [])]
    .map((t) => t.trim())
    .filter((t) => {
      const key = normalize(t)
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    })
}
