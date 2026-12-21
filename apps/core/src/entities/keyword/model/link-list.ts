import { classifyLink, DEFAULT_APP_LINKS, type LinkVerdict } from '@madeleine/db/links'
import { hostOf, normalize, pathOf, rankOf } from './match'
import type { Keyword, KeywordLink, Link, Match } from './types'

// 허용한 앱 링크면 그 판정 (#75 — 묶음은 앱 이름, 줄 글은 갈 곳). 그릴 때마다 다시 본다
const appOf = (url: string) => {
  const v = classifyLink(url, DEFAULT_APP_LINKS)
  return v.kind === 'app' ? v : null
}

// 링크 화면의 셈 (docs/plan/plan-keyword-link-ui.md 7절, 시안 plan/keyword-link-ui/model/list.ts에서 다시 씀). 순수 함수 — 화면 · 요청은 모른다

// 주소의 경로를 조각 · 물음 개수 · 조각(#)으로. 주소가 아니면 null
function partsOf(url: string): { pieces: string[]; asks: number; hash: boolean } | null {
  try {
    const u = new URL(url)
    const decoded = (s: string) => {
      try {
        return decodeURIComponent(s)
      } catch {
        return s
      }
    }
    return { pieces: u.pathname.split('/').filter(Boolean).map(decoded), asks: [...u.searchParams].length, hash: u.hash.length > 1 }
  } catch {
    return null
  }
}

// 가운데를 …로. 뒤를 조금 더 남긴다 (뒤쪽이 무엇인지를 말한다)
const middle = (s: string, max: number) => {
  if (s.length <= max) return s
  const room = Math.max(2, max - 1)
  const tail = Math.ceil(room * 0.55)
  return `${s.slice(0, room - tail)}…${s.slice(-tail)}`
}

// 목록 한 줄에 보일 경로 (호스트는 묶음 머리가 진다). 길면 앞 조각과 **마지막 조각**을 남기고 가운데를 …로, 물음은 개수(?5), 조각(#)은 #만.
// 글 전체는 옆 칸에 그대로 있다
export function shortPath(url: string, max: number): string {
  const full = pathOf(url)
  if (full.length <= max) return full
  if (appOf(url)) return middle(full, max) // 앱 링크: 갈 곳 글(볼트 · 파일)의 가운데를 줄인다
  const p = partsOf(url)
  if (!p) return middle(url, max)
  const end = `${p.asks ? ` ?${p.asks}` : ''}${p.hash ? ' #' : ''}`
  const room = Math.max(8, max - end.length)
  const path = `/${p.pieces.join('/')}`
  if (path.length <= room) return path + end
  const last = `/${p.pieces.at(-1)}`
  // 앞에서부터 들어가는 만큼
  let head = ''
  for (const piece of p.pieces.slice(0, -1)) {
    if (`${head}/${piece}/…${last}`.length > room) break
    head += `/${piece}`
  }
  if (head) return `${head}/…${last}${end}`
  return `${p.pieces.length > 1 ? '/…' : ''}${middle(last, room - (p.pieces.length > 1 ? 2 : 0))}${end}`
}

// 이름 없는 링크의 이름 자리: 경로 끝 조각, 없으면 호스트
export function nameOf(link: Pick<Link, 'url' | 'label'>, max = 60): string {
  const label = link.label.trim()
  if (label) return label
  const app = appOf(link.url)
  if (app) return middle(app.name || app.appName, max)
  const last = partsOf(link.url)?.pieces.at(-1)
  return last ? middle(last, max) : hostOf(link.url)
}

// "비슷한 주소" 견줌 열쇠: 프로토콜(http · https) · www · 끝 빗금 · 조각(#) · 퍼가기 꼬리표(utm_ …) · 물음의 차례만 뺀다. 합치지 않고 알리기만
const TAGS = /^(utm_.*|fbclid|gclid)$/i
export function looseKey(url: string): string {
  try {
    const u = new URL(url)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return url
    const ask = [...u.searchParams].filter(([k]) => !TAGS.test(k)).sort(([a, x], [b, y]) => a.localeCompare(b) || x.localeCompare(y))
    return `${u.host.replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}?${new URLSearchParams(ask)}`
  } catch {
    return url
  }
}

export type LinkRow = {
  link: Link
  host: string
  name: string
  named: boolean
  keywords: Pick<Keyword, 'id' | 'term'>[] // 붙은 키워드 (살아 있는 것만, 한 키워드에 여러 역할로 붙어도 하나)
  twins: Link[] // 비슷한 주소의 다른 링크
  verdict: LinkVerdict // 그릴 때 다시 본 판정 — 앱 링크면 앱 이름 · 갈 곳, 막힌 옛 줄이면 까닭 (지우지 않고 링크 없이 보인다, E1)
}

export function linkRows(links: Link[], joins: Pick<KeywordLink, 'keywordId' | 'linkId'>[], keywords: Pick<Keyword, 'id' | 'term'>[]): LinkRow[] {
  const byId = new Map(keywords.map((k) => [k.id, k]))
  const on = new Map<number, Set<number>>()
  for (const j of joins) on.set(j.linkId, (on.get(j.linkId) ?? new Set()).add(j.keywordId))
  const alike = new Map<string, Link[]>()
  for (const l of links) alike.set(looseKey(l.url), [...(alike.get(looseKey(l.url)) ?? []), l])
  return links.map((link) => ({
    link,
    host: hostOf(link.url),
    name: nameOf(link),
    named: !!link.label.trim(),
    keywords: [...(on.get(link.id) ?? [])].flatMap((id) => byId.get(id) ?? []),
    twins: (alike.get(looseKey(link.url)) ?? []).filter((x) => x.id !== link.id),
    verdict: classifyLink(link.url, DEFAULT_APP_LINKS),
  }))
}

// 호스트로 묶는 차례: 호스트 → 이름. before(화면에 있던 차례)가 있으면 같은 호스트 안에서는 자리를 지킨다 —
// 이름을 고쳐도 줄이 달아나지 않게. 새 링크 · 호스트가 바뀐 링크는 그 호스트의 맨 앞
export function byHost(rows: LinkRow[], before: readonly Pick<LinkRow, 'host' | 'link'>[] | null): LinkRow[] {
  const at = new Map((before ?? []).map((r, i) => [`${r.host} ${r.link.id}`, i]))
  const place = (r: LinkRow) => at.get(`${r.host} ${r.link.id}`) ?? -1
  return [...rows].sort((a, b) => a.host.localeCompare(b.host) || place(a) - place(b) || a.name.localeCompare(b.name, 'ko', { numeric: true }) || a.link.id - b.link.id)
}

// 컨베이어 목록의 한 줄에 보일 자리 (docs/plan/plan-conveyor-list.md 11-1절 정한 것 10): 쪽 안에서 목록이 돌면 호스트 묶음이 쪼개지므로
// 묶음 머리를 빼고 줄마다 호스트 + 줄인 경로. 호스트가 비면 (주소가 빔) 묶음 머리와 같이 "호스트 없음"
export function placeOf(row: Pick<LinkRow, 'host' | 'link'>, max: number): { host: string; path: string } {
  return { host: row.host || '호스트 없음', path: shortPath(row.link.url, max) || '/' }
}

// 한 쪽의 줄 → 묶음. total = 그 호스트의 모든 줄 · before · after = 앞 · 뒤 쪽으로 이어짐. from · to는 1부터 (Page와 같음)
export type HostGroup = { host: string; total: number; rows: LinkRow[]; before: boolean; after: boolean }
export function hostGroups(all: LinkRow[], page: { items: LinkRow[]; from: number; to: number }): HostGroup[] {
  const out: HostGroup[] = []
  for (const r of page.items) {
    const g = out.at(-1)
    if (g?.host === r.host) g.rows.push(r)
    else out.push({ host: r.host, total: all.filter((x) => x.host === r.host).length, rows: [r], before: false, after: false })
  }
  const first = out.at(0)
  const last = out.at(-1)
  if (first) first.before = all[page.from - 2]?.host === first.host
  if (last) last.after = all[page.to]?.host === last.host
  return out
}

// 링크 화면의 찾기 칸 (#64, 2026-12-21): 이름 → 주소(호스트 + 경로, 앞의 http:// · www. 는 빼고) → 메모. 한 줄은 먼저 맞은 하나로.
// 이름 · 주소의 차례와 세기는 전역 검색의 findLinks(find.ts)와 같고, 메모가 그 뒤에 붙는다. 붙은 키워드로는 찾지 않는다 (게시판은 줄마다 키워드를 보인다).
// 글자 문턱은 키워드 게시판과 같이 두지 않는다 — 한 글자는 같음 · 앞이 같음만 (rankOf). 칸 이름 차례 → 세기 → 들어온 차례(호스트 차례)
export type LinkFindVia = 'label' | 'url' | 'note'
export type LinkRowMatch = { row: LinkRow; via: LinkFindVia; rank: Match['rank'] }
const FIND_ORDER: readonly LinkFindVia[] = ['label', 'url', 'note']
export function findLinkRows(query: string, rows: readonly LinkRow[], noteOf: (r: LinkRow) => string = () => ''): LinkRowMatch[] {
  const q = normalize(query)
  if (!q) return []
  const out: LinkRowMatch[] = []
  for (const row of rows) {
    const label = row.link.label.trim() ? rankOf(q, row.link.label) : null
    const url = rankOf(q, hostOf(row.link.url) + pathOf(row.link.url))
    const note = noteOf(row).trim() ? rankOf(q, noteOf(row)) : null
    if (label !== null) out.push({ row, via: 'label', rank: label })
    else if (url !== null) out.push({ row, via: 'url', rank: url })
    else if (note !== null) out.push({ row, via: 'note', rank: note })
  }
  return out.sort((a, b) => FIND_ORDER.indexOf(a.via) - FIND_ORDER.indexOf(b.via) || a.rank - b.rank)
}
