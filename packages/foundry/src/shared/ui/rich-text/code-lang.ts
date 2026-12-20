// 코드 색의 문 (spec-conversation-viewers 16절): 어느 언어로 읽을지 · 색을 입힐지 말지. 순수 함수 (꾸러미를 부르지 않는다).
// 담는 언어는 아래뿐 — 모르는 언어 · 언어 없음은 색 없이 그대로

export const CODE_LANGS = ['typescript', 'tsx', 'javascript', 'jsx', 'json', 'jsonc', 'shellscript', 'python', 'css', 'html', 'sql', 'yaml', 'toml', 'markdown', 'diff'] as const
export type CodeLang = (typeof CODE_LANGS)[number]

// 글에 적힌 이름 → 문법 (Map: "constructor" 같은 이름이 물려받은 칸에 걸리지 않게)
const ALIASES = new Map<string, CodeLang>([
  ...CODE_LANGS.map((l) => [l, l] as const),
  ['ts', 'typescript'],
  ['mts', 'typescript'],
  ['cts', 'typescript'],
  ['js', 'javascript'],
  ['mjs', 'javascript'],
  ['cjs', 'javascript'],
  ['bash', 'shellscript'],
  ['sh', 'shellscript'],
  ['zsh', 'shellscript'],
  ['shell', 'shellscript'],
  ['py', 'python'],
  ['htm', 'html'],
  ['yml', 'yaml'],
  ['md', 'markdown'],
  ['patch', 'diff'],
])

export function codeLang(name: string): CodeLang | null {
  return ALIASES.get(name.trim().toLowerCase()) ?? null
}

export const MAX_CODE_LINES = 400
export const MAX_CODE_LINE_CHARS = 2_000
export const MAX_CODE_CHARS = 60_000

// 너무 긴 블록인가 (줄 수 · 아주 긴 한 줄 · 모두 더한 글자)
export function isLongCode(text: string): boolean {
  if (text.length > MAX_CODE_CHARS) return true
  let lines = 1
  let start = 0
  for (;;) {
    const end = text.indexOf('\n', start)
    if ((end < 0 ? text.length : end) - start > MAX_CODE_LINE_CHARS) return true
    if (end < 0) return false
    if (++lines > MAX_CODE_LINES) return true
    start = end + 1
  }
}

// 색을 입힐 블록이면 언어, 아니면 null
export function colorableLang(name: string, text: string): CodeLang | null {
  const lang = codeLang(name)
  return lang && text.trim() !== '' && !isLongCode(text) ? lang : null
}
