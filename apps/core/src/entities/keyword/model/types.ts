// 키워드 게시판의 형 (docs/plan/plan-ceo-keyword-board.md 5-5절). 시안 plan/ceo-keyword-board/model/types.ts에서 끌어올림 — id는 정수(DB serial)
// 저장되는 것(Keyword · Link · KeywordLink)과 열 때마다 만들어지는 것(SearchUrl · Match)을 가른다

// 어디서 왔나 — 화면에 글자로 붙는다 (색만으로 가르지 않음)
//  hand 사용자가 손으로 · made 우리가 만들어 붙임(바깥 요청 없음) · docs 우리 문서에서 찾음(덩이 4) · fetched 바깥에서 가져옴(다음 판 — 바깥에 요청하는 일이라 허락을 받은 뒤)
export type Origin = 'hand' | 'made' | 'docs' | 'fetched'
export const ORIGIN_LABEL: Record<Origin, string> = { hand: '손', made: '만듦', docs: '우리 문서', fetched: '가져옴' }

// ── 저장되는 것 (portal.keywords · portal.links · portal.keyword_links) ──

export type Keyword = {
  id: number
  term: string // 보이는 이름, 사용자가 친 그대로. 낱말이든 문장이든 (200자까지)
  expansion: string // 풀어 쓴 말 — 손으로만 (정한 것 4)
  searchWith: string // 검색 주소에 덧붙일 말. 비면 expansion을 쓴다
  aliases: string[] // 다른 글자의 변형. 대소문자 · 빈칸 차이는 넣지 않는다 — 맞출 때 저절로 같게
  note: string
  lens: string[] // 보이는 페르소나. 비면 모두
  labelIds?: number[] // 붙은 레이블 id (portal.labels — 사용자의 분류, 렌즈와 따로. docs/plan/plan-labels.md 10절)
  updatedAt: string
}

export type Link = {
  id: number
  url: string // http · https와 허용한 앱 링크(다시 짠 href)만 (서버 checkUrl → @madeleine/db/links classifyLink). 그릴 때마다 다시 판정한다
  label: string // 비면 호스트를 보인다
  lens?: string[] // 보이는 페르소나 (#116 정한 것 4 (가)). 비면 붙은 키워드를 따른다 — 판정은 @madeleine/db/cue linkShows. 옛 응답 · 목업에는 없을 수 있다
  origin: 'hand' | 'fetched'
  fetchedAt: string | null
}

export type LinkRole = 'home' | 'repo' | 'nav' | 'saved'
export const LINK_ROLE_LABEL: Record<LinkRole, string> = { home: '대표 홈페이지', repo: 'GitHub 저장소', nav: '사이트 내비게이션', saved: '저장한 링크' }
export type KeywordLink = {
  id: number
  keywordId: number
  linkId: number
  role: LinkRole
  under: number | null // nav면 어느 home 잇는 줄(이 표의 id) 아래
  position: number
}

// 검색 주소 틀 (model/search.ts의 상수 셋). url에 {q}
export type SearchTemplate = { id: string; label: string; url: string; goesTo: string }

// ── 열 때마다 만들어지는 것 (저장하지 않음) ──

export type SearchUrl = { template: SearchTemplate; query: string; url: string }

// 찾기 칸에 친 말이 어느 칸으로 맞았나. link = 그 키워드에 붙은 링크의 이름 (#44, 다른 칸으로 안 맞을 때만 · 차례는 맨 뒤)
export type MatchVia = 'term' | 'expansion' | 'alias' | 'link'
export type Match = { keyword: Keyword; via: MatchVia; matched: string; rank: 0 | 1 | 2 } // 0 같음 · 1 앞이 같음 · 2 들어 있음

// 우리 문서 검색 (덩이 4, GET /api/docs/search — 서버 apps/core-api/src/docs-search.ts와 같은 모양). 저장하지 않고 펼칠 때마다 찾는다
// 경로는 대상 폴더(docs/) 기준 상대. term = 어느 말로 맞았나 (키워드 · 풀어 쓴 말 · 변형 가운데, 보낸 글자 그대로)
export type DocGroup = 'research' | 'design' | 'plan' | 'spec' | 'handoff' | 'other'
export const DOC_GROUPS: readonly DocGroup[] = ['research', 'design', 'plan', 'spec', 'handoff', 'other']
export const DOC_GROUP_LABEL: Record<DocGroup, string> = { research: '조사', design: '설계', plan: '기획', spec: '명세', handoff: '인계', other: '그 밖' }
export type DocHit = { path: string; heading: string; line: number; snippet: string; group: DocGroup; term: string }
// rule: plain 들어 있음 · word 낱말 경계에서만 (영문 · 숫자 세 글자 이하) · short 한 글자라 찾지 않음
export type DocTerm = { text: string; rule: 'plain' | 'word' | 'short'; lines: number; files: number }
export type DocSearch = { site: string; hits: DocHit[]; total: { lines: number; files: number }; terms: DocTerm[]; scanned: number; ms: number }
