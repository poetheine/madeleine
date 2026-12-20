// 링크 판정 하나 (docs/spec/spec-app-links.md 5 · 5-1절, docs/security/security-app-links.md 5절 지킬 것 A1 ~ A10 · 5-2 · F1 ~ F4)
// 서버(keywords.ts checkUrl) · 고치기 칸(link-edit.ts urlProblem) · 그리기(find.ts safeHref)가 모두 이 함수를 쓴다.
// 순수 파일이다 — 아무것도 가져오지 않는다 (화면도 @madeleine/db/links로 가져온다. drizzle · pg를 끌어오지 않게)
//
// 앱 링크는 들어온 글을 그대로 넘기지 않는다: 날 글 꼴 검사 → 정해진 머리와 견줌 → new URL로 다시 확인 → 동작별 매개변수 목록 →
// **우리가 다시 짠 주소** 하나. 저장 · 그리기 · 복사 · 열기는 모두 그 href를 쓴다.
// 까닭 글(reason)에는 주소의 경로 · 매개변수 값을 싣지 않는다 (scheme과 동작까지만, D1)

export type AppId = 'obsidian' | 'vscode'
export type AppAction = 'open' | 'search' | 'file'
// 켜고 끄는 항목 id (설정 페이지 #76이 생기면 그쪽이 이 가운데 켤 것만 담는다, G1)
export const APP_LINK_IDS = ['obsidian.open', 'obsidian.search', 'vscode.file'] as const
export type AppLinkId = (typeof APP_LINK_IDS)[number]
// 지금은 코드의 기본값 — 셋 다 켬 (명세 5절 3)
export const DEFAULT_APP_LINKS: ReadonlySet<AppLinkId> = new Set(APP_LINK_IDS)
export const APP_NAME: Record<AppId, string> = { obsidian: 'Obsidian', vscode: 'VS Code' }

export type LinkVerdict =
  | { kind: 'web'; href: string }
  // place = 갈 곳 (Obsidian: 볼트 · 파일 또는 찾을 말, VS Code: 경로의 끝 조각 + 줄 · 열). 화면이 링크 이름과 따로 보인다 (C4)
  // name = 이름 없는 링크의 이름 자리 (파일의 끝 조각 · 찾을 말)
  | { kind: 'app'; app: AppId; action: AppAction; id: AppLinkId; appName: string; href: string; place: string; name: string }
  | { kind: 'blocked'; reason: string }

// 길이 (A8)
export const APP_HREF_MAX = 2000
export const VAULT_MAX = 100
export const FILE_MAX = 1000
export const QUERY_MAX = 200

// A1: 제어 글자 · 빈칸 갈래 · 폭 없는 글자 · 방향 제어. 날 앱 링크 안의 보통 빈칸(U+0020)만은 받는다 —
// 시험 사례 표 4 · 12번(`폴더/한글 노트` · `한글 메모.md`)이 통과로 정해져 있고, 다시 짤 때 %20으로 바뀌어 앱에 가는 글에는 남지 않는다.
// 범위는 숫자로 적는다 (파일 안에 보이지 않는 글자를 두지 않게): C0 제어 · DEL과 C1 제어 · NBSP · 오검 빈칸 · 몽골 모음 구분 ·
// U+2000-200F(빈칸 갈래 · 폭 없는 글자 · LRM/RLM) · U+2028-202F(줄 · 문단 구분 · 방향 제어 · 좁은 NBSP) · U+205F-206F(수학 빈칸 · 방향 격리 등) · 전각 빈칸 · BOM
const BAD_RANGES: readonly (readonly [number, number])[] = [
  [0x0000, 0x001f],
  [0x007f, 0x00a0],
  [0x1680, 0x1680],
  [0x180e, 0x180e],
  [0x2000, 0x200f],
  [0x2028, 0x202f],
  [0x205f, 0x206f],
  [0x3000, 0x3000],
  [0xfeff, 0xfeff],
]
export function hasBadChar(s: string): boolean {
  for (const ch of s) {
    const c = ch.codePointAt(0) ?? 0
    if (BAD_RANGES.some(([a, b]) => c >= a && c <= b)) return true
  }
  return false
}
const ASCII_EDGE = /^[\t\n\v\f\r ]+|[\t\n\v\f\r ]+$/g
const SCHEME = /^([A-Za-z][A-Za-z0-9+.-]*):/
const ESCAPED = /%[0-9A-Fa-f]{2}/

// 동작별 받는 매개변수 · 꼭 있어야 하는 것 (5-2). 차례는 다시 짤 때의 차례
const OBSIDIAN_PARAMS: Record<'open' | 'search', { takes: readonly string[]; needs: readonly string[] }> = {
  open: { takes: ['vault', 'file'], needs: ['vault', 'file'] },
  search: { takes: ['vault', 'query'], needs: ['vault'] },
}

const block = (reason: string): LinkVerdict => ({ kind: 'blocked', reason })
const notApp = (shown: string) => block(`받지 않는 앱 링크 (${shown}) — obsidian://open · obsidian://search · vscode://file만`)
const badParts = (shown: string, what: string) => block(`앱 링크의 ${what} (${shown})`)

// 까닭 글에 보일 동작 이름: `://` 뒤의 낱자 몇 개만 (경로 · 매개변수는 싣지 않는다)
function shownAction(scheme: string, rest: string): string {
  if (!rest.startsWith('//')) return `${scheme}:`
  const action = /^[A-Za-z0-9._-]{0,40}/.exec(rest.slice(2))?.[0] ?? ''
  return `${scheme}://${action}`
}

function decodeOnce(raw: string): string | null {
  try {
    return decodeURIComponent(raw)
  } catch {
    return null
  }
}

// 푼 값 검사 (A6): 제어 글자 등이 다시 나오거나, %XX가 남으면(이중 인코딩) 거절. 푼 값의 보통 빈칸은 글이다
const badDecoded = (s: string) => hasBadChar(s) || ESCAPED.test(s)

// Obsidian 볼트 이름 규칙 (5-2 · F4): 빈 글 아님, `/` · `\` 없음, 100자까지, 제어 글자 없음
export function vaultNameProblem(name: string): string | null {
  if (!name) return '볼트 이름이 비었다'
  if (name.length > VAULT_MAX) return `볼트 이름은 ${VAULT_MAX}자까지`
  if (/[/\\]/.test(name)) return '볼트 이름에 / · \\는 넣지 않는다'
  if (badDecoded(name)) return '볼트 이름에 받지 않는 글자가 있다'
  return null
}

// file 규칙: `/`로 시작하지 않음, `\` 없음, `/`로 쪼갠 조각에 빈 조각 · `.` · `..` 없음. 끝의 #머리말 · #^블록은 받는다
function fileProblem(file: string): string | null {
  if (!file) return '파일이 비었다'
  if (file.length > FILE_MAX) return `파일은 ${FILE_MAX}자까지`
  if (file.startsWith('/') || file.includes('\\')) return '파일 경로 꼴'
  const pieces = file.split('#')[0].split('/')
  if (pieces.some((p) => p === '' || p === '.' || p === '..')) return '파일 경로 꼴'
  return null
}

function classifyObsidian(s: string, action: 'open' | 'search', shown: string): LinkVerdict {
  const spec = OBSIDIAN_PARAMS[action]
  const query = s.slice(s.indexOf('?') + 1)
  const got = new Map<string, string>()
  // A5: 질의는 직접 쪼갠다 (URLSearchParams는 +를 빈칸으로 푼다)
  for (const piece of query.split('&')) {
    const eq = piece.indexOf('=')
    if (eq <= 0) return badParts(shown, '매개변수 꼴이 아니다')
    const name = piece.slice(0, eq)
    const raw = piece.slice(eq + 1)
    if (!spec.takes.includes(name)) return badParts(shown, '매개변수가 목록 밖이다')
    if (got.has(name)) return badParts(shown, '매개변수가 두 번 나온다')
    if (raw.includes('+')) return badParts(shown, '값에 날 +가 있다 (%20 · %2B로)')
    const value = decodeOnce(raw)
    if (value === null || badDecoded(value)) return badParts(shown, '값을 풀 수 없거나 받지 않는 글자가 있다')
    got.set(name, value)
  }
  for (const need of spec.needs) if (!got.has(need)) return badParts(shown, '꼭 있어야 하는 매개변수가 없다')
  const vault = got.get('vault') ?? ''
  if (vaultNameProblem(vault)) return badParts(shown, '볼트 이름 꼴')
  let place = vault
  let name = vault
  if (action === 'open') {
    const file = got.get('file') ?? ''
    if (fileProblem(file)) return badParts(shown, '파일 경로 꼴')
    place = `${vault} · ${file}`
    name = file.split('/').at(-1) ?? file
  } else {
    const q = got.get('query')
    if (q !== undefined && q.length > QUERY_MAX) return badParts(shown, `찾을 말은 ${QUERY_MAX}자까지`)
    place = q ? `${vault} · 찾기 「${q}」` : `${vault} · 찾기`
    name = q ? `찾기 「${q}」` : `${vault} 찾기`
  }
  // A7: 정해진 차례로 다시 짠다
  const href = `obsidian://${action}?${spec.takes
    .filter((k) => got.has(k))
    .map((k) => `${k}=${encodeURIComponent(got.get(k)!)}`)
    .join('&')}`
  return { kind: 'app', app: 'obsidian', action, id: `obsidian.${action}`, appName: APP_NAME.obsidian, href, place, name }
}

function classifyVscode(s: string, shown: string): LinkVerdict {
  if (/[?#]/.test(s)) return badParts(shown, '질의 · 조각은 받지 않는다')
  const rest = s.slice('vscode://file'.length) // `/`로 시작한다 (머리 견줌에서)
  const at = /(:\d{1,7}){1,2}$/.exec(rest)
  const suffix = at ? at[0] : ''
  const path = at ? rest.slice(0, -suffix.length) : rest
  if (path.startsWith('//') || path.includes('\\')) return badParts(shown, '경로 꼴')
  if (path.endsWith('/')) return badParts(shown, '폴더는 열지 않는다 (파일만)')
  const decoded: string[] = []
  for (const p of path.slice(1).split('/')) {
    if (p === '' || p === '.' || p === '..') return badParts(shown, '경로 꼴')
    const d = decodeOnce(p)
    if (d === null || d === '' || d === '.' || d === '..' || badDecoded(d) || /[/\\]/.test(d)) return badParts(shown, '경로 꼴')
    decoded.push(d)
  }
  const last = decoded.at(-1) ?? ''
  const href = `vscode://file/${decoded.map(encodeURIComponent).join('/')}${suffix}`
  return { kind: 'app', app: 'vscode', action: 'file', id: 'vscode.file', appName: APP_NAME.vscode, href, place: `${last}${suffix}`, name: last }
}

// 앱 링크 판정 (켜고 끔과 상관없이 같은 규칙, A10)
function classifyApp(s: string, scheme: string, schemeLower: AppId): LinkVerdict {
  const rest = s.slice(scheme.length + 1)
  const shown = shownAction(schemeLower, rest)
  // A3: 정해진 머리. scheme만 대소문자를 가리지 않고, `://` · 동작은 그대로
  const action: AppAction | null =
    schemeLower === 'obsidian' ? (rest.startsWith('//open?') ? 'open' : rest.startsWith('//search?') ? 'search' : null) : rest.startsWith('//file/') ? 'file' : null
  if (!action) return notApp(shown)
  const named = `${schemeLower}://${action}`
  // A1: 날 글 어디에도 제어 글자 · 빈칸 갈래 · 폭 없는 글자 · 방향 제어가 없다 (보통 빈칸은 위 BAD_RANGES 머리 글 참고)
  if (hasBadChar(s)) return badParts(named, '받지 않는 글자가 있다')
  if (s.includes('#')) return badParts(named, '조각(#)은 받지 않는다 (머리말은 %23으로)')
  // A4: 해석해 다시 확인
  let u: URL
  try {
    u = new URL(s)
  } catch {
    return block(`주소가 아니다 (${named})`)
  }
  if (u.username || u.password || u.port || u.host !== action || u.hash) return notApp(shown)
  if (schemeLower === 'obsidian' && u.pathname !== '') return notApp(shown)
  const verdict = schemeLower === 'obsidian' ? classifyObsidian(s, action as 'open' | 'search', named) : classifyVscode(s, named)
  if (verdict.kind === 'app' && verdict.href.length > APP_HREF_MAX) return badParts(named, `주소가 ${APP_HREF_MAX}자를 넘는다`)
  return verdict
}

// 링크 하나를 판정한다. enabled = 켜 둔 앱 링크 (지금은 코드의 기본값, #76 뒤에는 설정 값 — 기본값보다 넓히지 않는다, G5)
export function classifyLink(raw: string, enabled: ReadonlySet<string> = DEFAULT_APP_LINKS): LinkVerdict {
  const s = String(raw ?? '').replace(ASCII_EDGE, '') // A1: 앞뒤의 ASCII 빈칸만. NFKC · 소문자 바꾸기는 하지 않는다 (A2)
  if (!s) return block('주소는 비울 수 없다')
  const m = SCHEME.exec(s)
  if (!m) return block('주소가 아니다 (http · https · 허용한 앱 링크만)')
  const scheme = m[1]
  const lower = scheme.toLowerCase()
  // A9: http · https는 지금 규칙 그대로 (new URL이 읽고 protocol만 본다)
  if (lower === 'http' || lower === 'https') {
    try {
      return { kind: 'web', href: new URL(s).href }
    } catch {
      return block(`주소가 아니다 (${lower}:)`)
    }
  }
  if (lower !== 'obsidian' && lower !== 'vscode') return block(`받지 않는 주소 (${lower}:) — http · https · 허용한 앱 링크만`)
  const verdict = classifyApp(s, scheme, lower)
  if (verdict.kind === 'app' && !enabled.has(verdict.id)) return block(`앱 링크 꺼짐: ${verdict.app}://${verdict.action}`)
  return verdict
}

// 볼트 검색 결과를 Obsidian에서 여는 주소 (F1 ~ F4, spec-vault-search 5절). 손으로 글을 잇지 않고 여기서 짓고 같은 판정을 거친다.
// file = 볼트 안 경로 (.md는 뺀다 — Obsidian 문서대로). 파일 이름에 # ^ | [ ]가 있으면 짓지 않는다(null) — Obsidian이 머리말 · 블록으로 읽는다.
// path=(절대 경로)는 쓰지 않는다
export function obsidianOpenHref(vault: string, file: string, enabled: ReadonlySet<string> = DEFAULT_APP_LINKS): string | null {
  if (vaultNameProblem(vault)) return null
  if (/[#^|[\]]/.test(file)) return null
  const bare = file.replace(/\.md$/i, '')
  const v = classifyLink(`obsidian://open?vault=${encodeURIComponent(vault)}&file=${encodeURIComponent(bare)}`, enabled)
  return v.kind === 'app' ? v.href : null
}
