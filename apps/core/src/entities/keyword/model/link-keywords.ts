import { linkVerdict } from './find'
import { match } from './match'
import type { Keyword, KeywordLink, Link, LinkRole, Match } from './types'

// 링크 쪽에서 본 붙은 키워드 (docs/plan/plan-keyword-link-ui.md 맨 끝 절 "링크의 옆 칸에서 키워드 붙이기", #64). 순수 함수 — 화면 · 요청은 모른다
// 한 키워드에 같은 링크가 여러 역할로 붙을 수 있다 — 키워드마다 한 줄로 묶되, 뗄 잇는 줄의 id와 남는 역할을 함께 쥔다

// saved = 역할이 "저장한 링크"인 잇는 줄의 id (여기서 뗄 수 있는 것, 없으면 null). others = 그 밖의 역할 (키워드 화면에서만 뗀다)
export type AttachedKeyword = Pick<Keyword, 'id' | 'term'> & { saved: number | null; others: LinkRole[] }

// 이 링크에 붙은 키워드들, 붙은 차례(잇는 줄이 들어온 차례)로 — linkRows의 keywords와 같은 차례. 휴지통의 키워드는 keywords에 없으므로 빠진다
export function attachedTo(linkId: number, joins: readonly Pick<KeywordLink, 'id' | 'keywordId' | 'linkId' | 'role'>[], keywords: readonly Pick<Keyword, 'id' | 'term'>[]): AttachedKeyword[] {
  const byId = new Map(keywords.map((k) => [k.id, k]))
  const out = new Map<number, AttachedKeyword>()
  for (const j of joins) {
    const k = byId.get(j.keywordId)
    if (j.linkId !== linkId || !k) continue
    const a = out.get(k.id) ?? { id: k.id, term: k.term, saved: null, others: [] }
    if (j.role === 'saved') a.saved ??= j.id
    else if (!a.others.includes(j.role)) a.others.push(j.role)
    out.set(k.id, a)
  }
  return [...out.values()]
}

// 치면 걸러지는 목록: 낱말 · 풀어 쓴 말 · 변형 (키워드 화면의 찾기와 같은 match). 이미 붙은 것도 빼지 않고 on으로 알린다 —
// 빼면 똑같은 낱말을 쳤을 때 비슷한 다른 키워드가 맨 위로 올라와 Enter에 잘못 붙는다
export type AttachChoice = Match & { on: AttachedKeyword | undefined }
export function attachChoices(query: string, keywords: Keyword[], attached: readonly AttachedKeyword[]): AttachChoice[] {
  const on = new Map(attached.map((a) => [a.id, a]))
  return match(query, keywords).map((m) => ({ ...m, on: on.get(m.keyword.id) }))
}

// 이 링크의 주소로 붙일 수 없는 까닭 (없으면 null). 서버는 주소로 링크를 찾으므로(attachLink), 서버가 다듬은 주소가 저장된 글과 다르면
// 이 줄이 아니라 새 링크가 생긴다 — 그런 옛 줄은 열지 않는다
export function attachProblem(link: Pick<Link, 'url'>): string | null {
  const v = linkVerdict(link.url)
  if (v.kind === 'blocked') return v.reason
  return (v.kind === 'app' ? v.href : link.url.trim()) === link.url ? null : '저장된 주소의 꼴이 지금 규칙과 다르다 (그대로 붙이면 새 링크가 생긴다)'
}
