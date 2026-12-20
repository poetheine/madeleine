import { lensShows, linkShows } from '@madeleine/db/cue'
import { classifyLink, DEFAULT_APP_LINKS, obsidianOpenHref, type LinkVerdict } from '@madeleine/db/links'
import { countTyped, MIN_TYPED } from './count'
import { hostOf, match, normalize, pathOf, rankOf } from './match'
import type { Keyword, KeywordLink, Link, Match } from './types'

// 키워드 · 링크를 어느 화면에서나 찾기 (docs/plan/plan-top-header.md 4절, 이슈 #62). 순수 함수 — 화면 · 요청 · 저장은 모른다

export type FindTables = { keywords: Keyword[]; links: Link[]; keywordLinks: KeywordLink[] }
// keywords = 이 페르소나에 보이는, 붙은 키워드 (없을 수 있다). verdict = 그릴 때 다시 본 판정 (앱 링크면 앱 이름 · 갈 곳)
export type FoundLink = { link: Link; href: string; verdict: OpenableLink; keywords: Keyword[] }
export type Scoped = { keywords: Keyword[]; links: FoundLink[] }
export type OpenableLink = Exclude<LinkVerdict, { kind: 'blocked' }>
export type AppLink = Extract<LinkVerdict, { kind: 'app' }>

// 링크 판정 (#75): 서버 checkUrl과 같은 함수 하나 (@madeleine/db/links). 켜 둔 앱 링크는 지금 코드의 기본값 (설정 페이지 #76 전)
// enabled는 시험이 켜고 끔을 볼 때만 넘긴다
export const linkVerdict = (raw: string, enabled: ReadonlySet<string> = DEFAULT_APP_LINKS): LinkVerdict => classifyLink(raw, enabled)

// 누르면 열 수 있는 주소인가: http · https · 허용한 앱 링크 (저장된 줄이라도 그릴 때마다 다시 본다). 돌려주는 것은 다시 짠 href, 아니면 null
export function safeHref(raw: string, enabled?: ReadonlySet<string>): string | null {
  const v = linkVerdict(raw, enabled)
  return v.kind === 'blocked' ? null : v.href
}

// 앱 링크면 그 판정, 아니면 null (묶기 · "앱으로 열림" 표시가 쓴다)
export function appLinkOf(raw: string): AppLink | null {
  const v = linkVerdict(raw)
  return v.kind === 'app' ? v : null
}

// 볼트 노트를 Obsidian에서 여는 주소 (같은 판정을 거친다). 지을 수 없으면 null — 경로 복사로
export const vaultNoteHref = (vault: string, path: string): string | null => obsidianOpenHref(vault, path, DEFAULT_APP_LINKS)

// 이 페르소나에 보이는 것만 (정할 것 나-5): lens가 비면 모두, 있으면 든 페르소나만. 링크는 붙은 키워드 가운데 하나라도 보이면, 아무 키워드에도 안 붙었으면 모두에.
// 휴지통의 키워드에만 붙은 링크는 보이지 않는다 — 그 키워드의 lens를 알 수 없고, 게시판에서도 닿을 수 없다
// 링크 자기 lens가 채워져 있으면 그것만 본다 (#116 정한 것 4 (가)). 판정은 서버 GET /api/cues와 같은 함수 (@madeleine/db/cue lensShows · linkShows — C10)
export function scopeTo(t: FindTables, persona: string): Scoped {
  const keywords = t.keywords.filter((k) => lensShows(k.lens, persona))
  const byId = new Map(keywords.map((k) => [k.id, k]))
  const ids = new Map<number, Set<number>>()
  for (const kl of t.keywordLinks) ids.set(kl.linkId, (ids.get(kl.linkId) ?? new Set()).add(kl.keywordId))
  const links: FoundLink[] = []
  for (const link of t.links) {
    const verdict = linkVerdict(link.url)
    const on = ids.get(link.id)
    const seen = [...(on ?? [])].flatMap((id) => byId.get(id) ?? [])
    if (verdict.kind !== 'blocked' && linkShows(link.lens, persona, !on ? 'none' : seen.length > 0 ? 'shown' : 'hidden')) links.push({ link, href: verdict.href, verdict, keywords: seen })
  }
  return { keywords, links }
}

// 글자가 모자라면 똑같은 키워드만 (#55 정할 것 4의 같음 예외)
export function findKeywords(q: string, keywords: Keyword[]): Match[] {
  const hits = match(q, keywords)
  return countTyped(q) >= MIN_TYPED ? hits : hits.filter((m) => m.rank === 0)
}

// 링크: 이름 → 주소(앞의 http:// · www. 는 빼고) → 붙은 키워드의 이름 · 변형. 한 줄은 먼저 맞은 하나로.
// 붙은 키워드는 이름 + 변형만 본다 — 풀어 쓴 말은 링크에 닿지 않는다 (#72 정한 것 1, spec-top-header.md 7-2절)
export type LinkVia = 'label' | 'url' | 'keyword'
// keyword · keyVia · matched = 붙은 키워드로 맞았을 때 그 키워드와 맞은 칸 · 글자
export type LinkMatch = { found: FoundLink; via: LinkVia; rank: Match['rank']; keyword?: Keyword; keyVia?: 'term' | 'alias'; matched?: string }
const VIA_ORDER: readonly LinkVia[] = ['label', 'url', 'keyword']

// 붙은 키워드들 가운데 가장 좋은 맞음 하나: 세기 먼저, 같은 세기면 이름(term)이 이긴다 (match.ts와 같은 규칙, #72 정한 것 2)
function byKeyword(q: string, found: FoundLink): LinkMatch | null {
  let best: LinkMatch | null = null
  for (const keyword of found.keywords) {
    const keys = [{ keyVia: 'term' as const, text: keyword.term }, ...keyword.aliases.map((a) => ({ keyVia: 'alias' as const, text: a }))]
    for (const { keyVia, text } of keys) {
      const rank = rankOf(q, text)
      if (rank === null) continue
      if (!best || rank < best.rank || (rank === best.rank && keyVia === 'term' && best.keyVia !== 'term')) best = { found, via: 'keyword', rank, keyword, keyVia, matched: text }
    }
  }
  return best
}

export function findLinks(query: string, links: FoundLink[]): LinkMatch[] {
  if (countTyped(query) < MIN_TYPED) return []
  const q = normalize(query)
  const out: LinkMatch[] = []
  for (const found of links) {
    const label = found.link.label ? rankOf(q, found.link.label) : null
    const url = rankOf(q, hostOf(found.href) + pathOf(found.href))
    if (label !== null) out.push({ found, via: 'label', rank: label })
    else if (url !== null) out.push({ found, via: 'url', rank: url })
    else {
      const best = byKeyword(q, found)
      if (best) out.push(best)
    }
  }
  return out.sort((a, b) => VIA_ORDER.indexOf(a.via) - VIA_ORDER.indexOf(b.via) || a.rank - b.rank)
}

// 붙여 넣은 주소: http(s)로 시작하는 한 덩이일 때만
export function pastedAddress(raw: string): string | null {
  const s = raw.trim()
  return /^https?:\/\/\S+$/i.test(s) ? safeHref(s) : null
}

// 저장된 링크인가: 같은 주소(끝의 /는 같게) 먼저, 그 주소로 시작하는 것은 뒤
export function savedAt(href: string, links: FoundLink[]): { found: FoundLink; same: boolean }[] {
  const bare = (s: string) => s.replace(/\/$/, '')
  const at = bare(href)
  return links
    .filter((l) => l.href.startsWith(at))
    .map((found) => ({ found, same: bare(found.href) === at }))
    .sort((a, b) => Number(b.same) - Number(a.same))
}
