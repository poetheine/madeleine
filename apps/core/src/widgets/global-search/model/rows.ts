import { appLinkOf, countTyped, normalize, rankOf, docHref, docUrl, findKeywords, findLinks, googleFor, hostOf, MIN_TYPED, pastedAddress, pathOf, savedAt, sendText, settled, vaultNoteHref, type AppLink, type FoundLink, type LinkMatch, type LinkVia, type Match, type MatchVia, type Scoped } from '@/entities/keyword'
import { findScreens, type Screen } from './screens'
import type { Docs } from './useDocs'
import type { Vault } from './useVault'

// 친 글 → 결과 줄 (docs/plan/plan-top-header.md 4-1 · 4-2절, 보낼 곳은 plan-input-assist.md 15절의 6 ~ 8, 볼트는 spec-vault-search.md 3절)

// 고르면: 앱 안 이동 · 바깥 = 새 탭 · 문서 = 문서 사이트를 새 탭 · 모드 = 칸의 글을 그것으로 · 게시판 = 그 말을 칸에 넣은 게시판
// 앱 = 허용한 앱 링크 (#75): 줄이 <a href>로 그려지고, 누르거나 Enter(= 그 <a>를 누름)로만 연다. window.open · 새 탭을 쓰지 않는다
// 복사 = 볼트 안 경로를 복사만 (앱 링크를 지을 수 없는 볼트 노트 — 파일 이름에 # ^ | [ ], 볼트 이름 꼴이 맞지 않음, 앱 링크 꺼짐)
export type Goal =
  | { kind: 'route' | 'outside' | 'docs'; to: string }
  | { kind: 'mode'; text: string }
  | { kind: 'board'; text: string }
  | { kind: 'copy'; text: string }
  | { kind: 'app'; to: string; app: string; appName: string; place: string } // to = 다시 짠 href
export type ResultRow = { key: string; group: string; title: string; why: string; end: string; goal: Goal; send?: true } // send = 보낼 곳 (결과가 아니다)
const appGoal = (v: AppLink): Goal => ({ kind: 'app', to: v.href, app: v.app, appName: v.appName, place: v.place })
// say = 알림 글 (줄 수 · 왜 비었나). blank = 친 것이 없다 — 고른 줄 없이 시작
export type Result = { rows: ResultRow[]; say: string; blank: boolean }
// 처음 고른 줄: 결과의 첫 줄. 빈 칸이거나 결과가 없으면(보낼 곳만 있으면) 없음 — Enter 한 번에 바깥으로 나가지 않게
export const firstAt = ({ rows, blank }: Result) => (blank || !rows.length || rows[0].send ? -1 : 0)

// ── 모드: 맨 앞 한 글자가 접두일 때만. 앞에 빈칸을 넣으면 글자 그대로 찾는다 ──
export type Mode = 'find' | 'go' | 'docs' | 'modes'
const PREFIX: Record<string, Mode> = { '>': 'go', '%': 'docs', '?': 'modes' }
export const MODE_LABEL: Record<Mode, string> = { find: '키워드 · 링크', go: '화면으로', docs: '우리 문서', modes: '모드 목록' }
export function modeOf(text: string): { mode: Mode; q: string } {
  const mode = PREFIX[text[0]] ?? 'find'
  return { mode, q: mode === 'find' ? text : text.slice(1) }
}

// 우리 문서에 물을 말. 모자라면 null — 묻지 않는다
export function docQuery(text: string, composing: boolean): string | null {
  const { mode, q } = modeOf(text)
  if (mode !== 'docs') return null
  const term = sendText(settled(q, composing))
  return countTyped(term) < MIN_TYPED ? null : term
}

// 볼트에 물을 말 (보통 모드). 모자라거나 붙여 넣은 주소면 null — 묻지 않는다 (주소에는 사적인 값이 실릴 수 있다)
export function vaultQuery(text: string, composing: boolean): string | null {
  const { mode, q } = modeOf(text)
  if (mode !== 'find' || pastedAddress(text)) return null
  const term = sendText(settled(q, composing))
  return countTyped(term) < MIN_TYPED ? null : term
}

const KEYWORDS_MAX = 6
const LINKS_MAX = 4
const VAULT_MAX = 5
const PAGES_MAX = 4
const PAGES_LISTED = 8 // `>`만 쳤을 때. 나머지는 이름으로 찾거나 `모든 페이지`에서
const RECENT = 4
const VIA: Record<MatchVia, string> = { term: '이름', expansion: '풀어 쓴 말', alias: '변형', link: '링크 이름' }
const LINK_VIA: Record<LinkVia, string> = { label: '링크 이름', url: '주소', keyword: '붙은 키워드' }
const RANK = ['같음', '앞이 같음', '들어 있음'] as const
const modeRow = (key: string, title: string, why: string, end: string, text: string): ResultRow => ({ key, group: '모드', title, why, end, goal: { kind: 'mode', text } })
const MODES: ResultRow[] = [
  modeRow('mode-find', '키워드 · 링크 찾기', '이름 · 변형 · 풀어 쓴 말 · 링크 이름 · 주소 · 붙여 넣은 주소 · 볼트 노트', '그냥 친다', ''),
  modeRow('mode-go', '화면으로 가기', '내 페르소나의 홈과 활동', '>', '>'),
  modeRow('mode-docs', '우리 문서에서 찾기', '이 저장소 docs/의 줄', '%', '%'),
]

// board = 지금 페르소나의 키워드 화면 (…/keywords). 그 페르소나를 아직 모르면 `/?go=keywords`
const keywordGoal = (board: string, id: number): Goal => ({ kind: 'route', to: `${board}${board.includes('?') ? '&' : '?'}open=${id}` })
const keywordRow = (board: string, m: Match): ResultRow => ({
  key: `k${m.keyword.id}`,
  group: '키워드',
  title: m.keyword.term,
  why: `${VIA[m.via]}에서 · ${RANK[m.rank]}${m.via === 'term' ? '' : ` (${m.matched})`}`,
  end: '키워드',
  goal: keywordGoal(board, m.keyword.id),
})
function linkRow({ link, href, verdict, keywords }: FoundLink, group: string, why: string): ResultRow {
  const on = keywords[0] ? ` · 키워드 「${keywords[0].term}」${keywords.length > 1 ? ` 밖 ${keywords.length - 1}` : ''}에 붙음` : ''
  // 앱 링크: 갈 곳(볼트 · 파일)을 링크 이름과 따로 why 앞에, 끝 칸은 "앱으로 열림 · 앱 이름" (C4)
  if (verdict.kind === 'app')
    return { key: `l${link.id}`, group, title: link.label || verdict.name || verdict.appName, why: `${verdict.place} — ${why}${on}`, end: `앱으로 열림 · ${verdict.appName}`, goal: appGoal(verdict) }
  return { key: `l${link.id}`, group, title: link.label || hostOf(href) + pathOf(href), why: why + on, end: `${hostOf(href)} 바깥 ↗`, goal: { kind: 'outside', to: href } }
}

// 보낼 곳: 늘 끝에, 바깥(구글)은 맨 끝. 한 글자면 우리 문서는 뺀다 (두 글자부터 찾는다), 낱자모 · 빈칸뿐이면 없다
function sendRows(q: string, s: Scoped, docsOff: boolean): ResultRow[] {
  const text = sendText(q)
  const n = countTyped(text)
  if (n === 0) return []
  const google = googleFor(text, s.keywords)
  const row = (key: string, title: string, why: string, end: string, goal: Goal): ResultRow => ({ key, group: `「${text}」 보낼 곳`, title, why, end, goal, send: true })
  return [
    ...(n < MIN_TYPED || docsOff ? [] : [row('send-docs', '우리 문서에서 찾기', '이 맥 안 · 이 글로', '%', { kind: 'mode', text: `%${text}` })]),
    row('send-board', '키워드 게시판에서 찾기', '게시판 칸에 넣는다 · 저장하지 않음', '키워드', { kind: 'board', text }),
    row('send-google', '구글에서 찾기', `${google.template.goesTo}에 보낼 말 「${google.query}」`, '바깥 ↗ 누를 때만', { kind: 'outside', to: google.url }),
  ]
}

// 보통 모드의 "내 페이지" 묶음: 이름으로만 찾는다. 한 글자면 똑같은 것만 (키워드 · 링크와 같은 규칙)
const PAGE_GROUP = '내 페이지'
function pageRows(q: string, pages: readonly Screen[]): ResultRow[] {
  const n = normalize(q)
  if (!n) return []
  return pages
    .flatMap((p) => {
      const rank = rankOf(n, p.label)
      return rank === null || (countTyped(q) < MIN_TYPED && rank > 0) ? [] : [{ p, rank }]
    })
    .sort((a, b) => a.rank - b.rank)
    .slice(0, PAGES_MAX)
    .map(({ p, rank }): ResultRow => ({ key: p.key, group: PAGE_GROUP, title: p.label, why: [`이름에서 · ${RANK[rank]}`, p.here && '지금 화면'].filter(Boolean).join(' · '), end: '내 페이지', goal: { kind: 'route', to: p.to } }))
}

function screenRows(q: string, screens: Screen[]): Result {
  const mine = screens.filter((x) => x.page)
  const seen = q ? findScreens(q, screens) : mine.length > PAGES_LISTED ? screens.filter((x) => !x.page || mine.indexOf(x) < PAGES_LISTED) : screens
  const rows = seen.map((x): ResultRow => ({
    key: x.key,
    group: q ? '화면' : x.page ? PAGE_GROUP : x.current ? `지금 페르소나 — ${x.persona}` : x.persona || '어디서나 같은 화면',
    title: x.persona ? `${x.persona} › ${x.label}` : x.label,
    why: [x.page && PAGE_GROUP, x.here && '지금 화면', x.home && '홈'].filter(Boolean).join(' · '),
    end: x.outside ? `${hostOf(x.to)} 바깥 ↗ 새 탭` : x.to,
    goal: { kind: x.outside ? 'outside' : 'route', to: x.to },
  }))
  return { rows, say: rows.length ? `화면 ${rows.length}` : '맞는 화면이 없다', blank: !q }
}

function docRows(q: string, term: string | null, docs: Docs | null): Result {
  const none = (say: string): Result => ({ rows: [], say, blank: false })
  if (term === null) return none(`우리 문서는 ${MIN_TYPED}자부터 찾는다 (지금 ${countTyped(q)}자)`)
  if (!docs || docs.state === 'loading') return none('우리 문서에서 찾는 중…')
  if (docs.state === 'error') return none(`우리 문서에서 찾지 못함 — ${docs.why}`)
  const { hits, total } = docs.data
  if (!hits.length) return none(`우리 문서에 「${term}」 없음`)
  const rows = hits.flatMap((h): ResultRow[] => {
    const to = docHref(docUrl(h.path))
    const why = `${h.heading ? `${h.heading} · ` : ''}${h.line}줄 — ${h.snippet}`
    return to ? [{ key: `d${h.path} ${h.line}`, group: '우리 문서', title: h.path.slice(h.path.lastIndexOf('/') + 1).replace(/\.md$/, ''), why, end: '문서 사이트 ↗ 새 탭', goal: { kind: 'docs', to } }] : []
  })
  if (!rows.length) return none('우리 문서의 주소가 아니라 열지 않는다')
  return { rows, say: `문서 ${total.files} · ${total.lines}줄${total.lines > rows.length ? ` 가운데 ${rows.length}줄` : ''}`, blank: false }
}

// 볼트 줄: 노트 제목 · 볼트 이름 · 폴더 · 맞은 조각 (5절: 여러 볼트를 점수로 합친 것에서 5줄).
// 고르면 Obsidian에서 연다 (#75 · #83 정한 것 5): obsidian://open?vault=<볼트 이름>&file=<볼트 안 경로> — 도우미가 짓고 같은 판정을 거친다.
// 지을 수 없으면(파일 이름에 # ^ | [ ], 볼트 이름 꼴, 앱 링크 꺼짐) 지금처럼 볼트 안 경로를 복사.
// Obsidian이 모르는 볼트(API의 vaults[].obsidian이 true가 아님)는 짓지 않는다 — 열면 Obsidian이 멈춘 듯 보인다 (spec-app-links.md 5-3절)
function vaultRows(vault: Vault | null | undefined): ResultRow[] {
  if (vault?.state !== 'ready') return []
  const known = new Set((vault.data.vaults ?? []).filter((v) => v.obsidian === true).map((v) => v.name))
  return vault.data.hits.slice(0, VAULT_MAX).map((h) => {
    const inObsidian = known.has(h.vault)
    const href = inObsidian ? vaultNoteHref(h.vault, h.path) : null
    const app = href ? appLinkOf(href) : null
    return {
      key: `v${h.vault}/${h.path}`,
      group: '볼트',
      title: h.title || h.path.slice(h.path.lastIndexOf('/') + 1).replace(/\.md$/, ''),
      why: `${h.vault} · ${h.folder || '볼트 맨 위'}${h.snippet ? ` — ${h.snippet}` : ''}`,
      end: app ? `앱으로 열림 · ${app.appName}` : inObsidian ? '경로 복사' : 'Obsidian에 없는 볼트 · 경로 복사',
      goal: app ? appGoal(app) : { kind: 'copy', text: h.path },
    }
  })
}

// 알림 글에 붙일 볼트 몫: 찾는 중 · 못 찾음 · 꺼짐(상태 한 줄) · 개수 · 못 읽은 볼트 이름 (5절: 폴더가 없는 볼트는 그 볼트만 빠진다)
function vaultSay(vault: Vault | null | undefined, shown: number): string {
  if (!vault) return ''
  if (vault.state === 'loading') return '볼트 찾는 중…'
  if (vault.state === 'error') return `볼트에서 찾지 못함 — ${vault.why}`
  const { status, note, total, approx, vaults } = vault.data
  if (status !== 'ready') return note
  const off = (vaults ?? []).filter((v) => v.status !== 'ready').map((v) => v.name)
  return `볼트 ${total > shown ? `${approx ? '약 ' : ''}${total} 가운데 ${shown}` : shown}${off.length ? ` · 못 읽은 볼트 ${off.join(', ')}` : ''}`
}

// s = 이 페르소나에 보이는 자료. null = 아직 못 읽음. screens는 `>`에서만, docs는 `%`에서만, vault는 보통 모드에서만 쓴다
// docsOff = 우리 문서를 묻는 길이 이 판에 없다 (검색 묶음이 빠짐) — 모드 · 보낼 곳에서 뺀다
export type Sources = { scoped: Scoped | null; screens: Screen[]; docs: Docs | null; vault?: Vault | null; board: string; docsOff?: boolean; pages?: readonly Screen[]; pagesBad?: boolean } // pages = 이 페르소나의 자유 페이지 · pagesBad = 그 목록을 못 읽음

export function resultOf(text: string, composing: boolean, { scoped: s, screens, docs, vault, board, docsOff = false, pages = [], pagesBad = false }: Sources): Result {
  const { mode, q: typed } = modeOf(text)
  const q = settled(typed, composing).trim()
  const modes = docsOff ? MODES.filter((m) => m.key !== 'mode-docs') : MODES
  if (mode === 'modes') return { rows: modes, say: `모드 ${modes.length}`, blank: false }
  if (mode === 'go') return screenRows(q, screens)
  if (mode === 'docs') return docsOff ? { rows: [], say: '이 판에는 우리 문서 찾기가 없다', blank: false } : docRows(q, docQuery(text, composing), docs)
  if (!text.trim()) {
    const recent = (s?.keywords ?? []).slice(0, RECENT).map((k): ResultRow => ({ key: `k${k.id}`, group: '최근 고친 키워드', title: k.term, why: k.expansion, end: '키워드', goal: keywordGoal(board, k.id) }))
    return { rows: [...modes, ...recent], say: s ? `모드 ${modes.length} · 최근 ${recent.length}` : '', blank: true }
  }
  // 키워드 · 링크를 못 읽어도 페이지는, 페이지를 못 읽어도 키워드 · 링크는 찾는다 (FP19)
  const boards = pastedAddress(text) ? [] : pageRows(q, pages)
  if (!s) return { rows: boards, say: '', blank: false }

  // 붙여 넣은 주소에는 보낼 곳을 두지 않는다: 주소에는 사적인 값이 실릴 수 있고, 게시판은 주소로 찾지 않는다
  const address = pastedAddress(text)
  if (address) {
    const saved = savedAt(address, s.links).slice(0, LINKS_MAX)
    const rows = saved.map((x) => linkRow(x.found, '저장된 링크', x.same ? '같은 주소' : '이 주소로 시작'))
    if (!saved.some((x) => x.same)) rows.push({ key: 'open', group: '이 주소로', title: '열기', why: address, end: `${hostOf(address)} 바깥 ↗ 누를 때만`, goal: { kind: 'outside', to: address } })
    return { rows, say: saved.length ? `저장된 링크 ${saved.length}` : '저장된 링크가 아니다', blank: false }
  }

  const keywords = findKeywords(q, s.keywords).slice(0, KEYWORDS_MAX)
  const links = findLinks(q, s.links).slice(0, LINKS_MAX)
  // 붙은 키워드의 변형으로 맞았으면 맞은 변형 글자를 적는다 (#72 정한 것 3). 이름으로 맞은 줄은 그대로
  const linkWhy = (m: LinkMatch) => `${LINK_VIA[m.via]}에서 · ${RANK[m.rank]}${m.keyVia === 'alias' ? ` · 변형 「${m.matched}」로` : ''}`
  const hits = [...keywords.map((m) => keywordRow(board, m)), ...links.map((m) => linkRow(m.found, '링크', linkWhy(m))), ...boards]
  const ps = pagesBad ? ' · 내 페이지의 목록을 읽지 못함' : boards.length ? ` · 내 페이지 ${boards.length}` : ''
  const n = countTyped(q)
  if (n < MIN_TYPED) return { rows: [...hits, ...sendRows(q, s, docsOff)], say: hits.length ? `${n}자 — ${boards.length ? '똑같은 것' : '똑같은 키워드'} ${hits.length} · 나머지는 ${MIN_TYPED}자부터` : `${MIN_TYPED}자부터 찾는다 (지금 ${n}자)`, blank: false }
  // 볼트는 키워드 · 링크 다음, 보낼 곳 앞 (정한 것 5)
  const notes = vaultRows(vault)
  const vs = vaultSay(vault, notes.length)
  const base = (keywords.length || links.length ? `키워드 ${keywords.length} · 링크 ${links.length}` : '맞는 키워드 · 링크가 없다') + ps
  return { rows: [...hits, ...notes, ...sendRows(q, s, docsOff)], say: vs ? `${base} · ${vs}` : base, blank: false }
}
