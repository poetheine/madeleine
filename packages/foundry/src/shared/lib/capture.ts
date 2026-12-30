// 갈무리 보기의 순수한 부분 (이슈 #103, docs/plan/plan-capture-safe.md 7절 걸음 1 ~ 3 · 13절 정한 것). React · 화면을 모른다 — 시험이 바로 읽는다.
// 켬 값 · 기억은 shared/lib/mock.tsx(MockProvider), 단추 · 표지 · 주소창은 features/capture-view
import { browserKey } from '@madeleine/browser-keys'
import { isMyPersonaId } from '@schemas/my-persona-schema'
import { looksLikeSituation, SITUATION_APP } from '@schemas/situation-schema'

// ── 기억 (정한 것 3: 기본 끔 · 켜면 이 브라우저에 기억 · 다른 탭도 따라옴) ──
// 열쇠 하나, 값은 JSON {"v":1,"seed":<정수>} — 씨앗까지 기억해 새로 고쳐도 같은 가짜 값. 열쇠가 없거나 꼴이 다르면 끔
const NAME = 'capture-view'
export const CAPTURE_KEY = browserKey(NAME)
const SEED_MAX = 2 ** 31

type Area = () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export function parseCapture(raw: string | null): number | null {
  if (!raw) return null
  try {
    const v: unknown = JSON.parse(raw)
    if (v && typeof v === 'object' && (v as { v?: unknown }).v === 1) {
      const seed = (v as { seed?: unknown }).seed
      if (typeof seed === 'number' && Number.isInteger(seed) && seed >= 0 && seed < SEED_MAX) return seed
    }
  } catch {
    // 꼴이 다르면 끔
  }
  return null
}

export function readCapture(area: Area): number | null {
  try {
    const store = area()
    return parseCapture(store.getItem(CAPTURE_KEY))
  } catch {
    return null // 저장소가 막힌 문맥: 끔으로 시작 (켜면 이 탭에서만 듣는다)
  }
}

// 기억했으면 참. 못 하면(저장소가 막힌 문맥) 거짓 — 이 탭에서만 켜진 것이라 새로 고치면 풀린다 (알약이 알린다)
export function keepCapture(area: Area, seed: number | null): boolean {
  try {
    const store = area()
    if (seed === null) {
      store.removeItem(CAPTURE_KEY)
    } else store.setItem(CAPTURE_KEY, JSON.stringify({ v: 1, seed }))
    return true
  } catch {
    return false // 기억 못 해도 이 탭에서는 듣는다
  }
}

export const freshSeed = () => Math.floor(Math.random() * SEED_MAX)

// ── 가림 글자 (정한 것 6): 실제 값 대신 고정 8자 — 길이가 실제 id의 길이를 드러내지 않게 ──
export const MASK = '•'.repeat(8)

// 자유 글 칸을 숨길 때의 한 줄 (정한 것 8)
export const HIDDEN_TEXT = '갈무리 보기에서 숨김'

// ── 촬영용 주소 (정한 것 7 (가)): 식별자가 든 주소 → 그 화면 묶음의 첫 주소. 바꿀 것이 없으면 null ──
// 주소 규칙 /<앱>/<Lens>/<Page>/… (docs/plan/plan-route-rule.md 6절): 앞머리가 몇 칸이든 가장 앞에 나온 이름에서 자른다 — 그 뒤의 칸에 식별자가 든다.
// 책 · 글(<앞머리>/books/<id>…) → <앞머리>/books · 묶음(<앞머리>/brunch/<slug>) → <앞머리>/brunch · 작품(<앞머리>/works/<폴더 이름>…) → <앞머리>/works · 세트(<앞머리>/set/<이름>…) → <앞머리>/set · 세션(<앞머리>/sessions/<등록 이름>/<id>) → <앞머리>/sessions.
// 문서(<앞머리>/document/<이름>)는 목록 화면이 없어 → <앞머리> (그 Lens의 홈으로 간다).
// 이름들을 한 식으로 보는 까닭: 뒤 칸에 다른 이름이 들어도(등록 이름이 books인 세션 …) 가장 앞의 것에서 잘라 뒤 칸을 남기지 않는다
// 라우터처럼 본다: 대소문자를 가리지 않고(i), 칸마다 퍼센트를 푼 뒤에 견준다 — 손으로 친 `Books` · `%62ooks`도 그 화면이 열리므로 (security-route-rule RT1). 푼 칸 안의 `/`는 다시 `%2F`로 둔다
const RULES: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^(.*?)\/(books|brunch|works|set|sessions|document)\/./i, (m) => (m[2].toLowerCase() === 'document' ? m[1] : `${m[1]}/${m[2].toLowerCase()}`)],
]

const decodeSegments = (pathname: string) =>
  pathname
    .split('/')
    .map((seg) => {
      try {
        return decodeURIComponent(seg).replace(/\//g, '%2F')
      } catch {
        return seg
      }
    })
    .join('/')

// 상황 아래의 주소(/cns/<상황 id>…)는 id째 가린다 (docs/security/security-situations.md SI9). 사용자가 만든 페르소나도 (docs/security/security-persona-create.md PC9). 다른 규칙보다 먼저 — 문서 주소가 앞머리를 남긴다
function situationCover(pathname: string): string | null {
  const [, app, lens = ''] = decodeSegments(pathname).toLowerCase().split('/')
  return app === SITUATION_APP && (looksLikeSituation(lens) || isMyPersonaId(lens)) ? `/${SITUATION_APP}` : null
}

// 자유 페이지의 주소(/<앱>/<Lens>/b/<id>)는 그 페르소나의 홈으로 (docs/security/security-free-pages.md FP10). 이름이 한 글자라 자리를 셋째 칸으로 못박는다
const freePageCover = (pathname: string) => decodeSegments(pathname).match(/^(\/[^/]+\/[^/]+)\/b\/./i)?.[1] ?? null

// 고리의 href까지 덮는 주소: 옆 패널처럼 어느 화면에나 서는 고리의 것
export const hrefCover = (pathname: string) => situationCover(pathname) ?? freePageCover(pathname)

export function captureAddress(pathname: string): string | null {
  const covered = hrefCover(pathname)
  if (covered) return covered
  const path = decodeSegments(pathname)
  for (const [re, to] of RULES) {
    const m = path.match(re)
    if (m) return to(m)
  }
  return null
}

// 주소창에 보일 글: 바꾸는 주소면 쿼리 · 해시까지 뺀다 (쿼리에 무엇이 실릴지 모른다), 아니면 그대로
export function captureUrl(loc: { pathname: string; search: string; hash: string }): string {
  return captureAddress(loc.pathname) ?? `${loc.pathname}${loc.search}${loc.hash}`
}

// ── 단축키 (정한 것 2): 맥 ⌘⇧. · 그 밖 Ctrl+Shift+. — 글쇠 자리(code)로 본다. 지금 단축키(⌘K · 에이전트 공간의 Alt+방향)와 겹치지 않는다 ──
export type CaptureKey = Pick<KeyboardEvent, 'code' | 'shiftKey' | 'altKey' | 'metaKey' | 'ctrlKey' | 'isComposing' | 'keyCode' | 'defaultPrevented' | 'repeat'>

export function isCaptureShortcut(e: CaptureKey, mac: boolean) {
  if (e.code !== 'Period' || !e.shiftKey || e.altKey || e.repeat || e.isComposing || e.keyCode === 229 || e.defaultPrevented) return false
  return mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey
}

// 글 칸 안에서는 단축키를 듣지 않는다 (칸의 글자 · 조합을 빼앗지 않게)
export function isTypingTarget(el: { tagName?: string; isContentEditable?: boolean; type?: string } | null): boolean {
  if (!el?.tagName) return false
  const tag = el.tagName.toUpperCase()
  if (tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable) return true
  if (tag !== 'INPUT') return false
  return !['button', 'checkbox', 'radio', 'range', 'color', 'file', 'submit', 'reset', 'image'].includes((el.type ?? 'text').toLowerCase())
}

// ── 공개 규칙 (정한 것 4 · 5): 브런치에 올라간 글의 제목 · 번호 · 발행 시각, url이 있는 묶음의 이름만 그대로 ──
// 올라간 글 = brunch가 있고 발행 시각(published)도 있는 글. 발행 시각이 비면 아직 안 올라간 글일 수 있어 가린다 (가리는 쪽이 안전)
export const isPublicPost = (post: { brunch?: { published?: string | null } | null }) => post.brunch != null && !!post.brunch.published
export const isPublicGroup = (group: { url: string | null }) => !!group.url

// ── 오류의 까닭 글: 켬이면 화면에 싣지 않는다 (서버 detail · 요청 주소에 책 id 같은 식별자가 든다). 끔이면 그대로 ──
export const errorReason = (message: string, on: boolean) => (on ? '' : message)
