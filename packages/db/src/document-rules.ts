// 문서의 규칙 (docs/security/security-documents.md DC2 · DC5 ~ DC7). 순수 파일이다 — 화면도 '@madeleine/db/documents'로 같은 것을 쓴다.
// 까닭 글에는 칸 이름과 한도만 적고 받은 글을 되풀이하지 않는다
export { DEVICE, DOC_NAME_HINT, isDocName } from '../../../schemas/document-name.ts'

// 자료 폴더 안의 자리. 이름은 여기 한 곳에서만 정한다
export const DOCS_FOLDER = 'my-documents'
export const DOCS_BACKUPS = 'my-documents-backups'

export const DOC_MAX = 256 * 1024 // 파일에 쓸 바이트
export const DOC_BODY_MAX = 1_600_000 // 요청 본문. 256KB의 제어 글자는 JSON으로 1,572,949바이트가 된다

export const DOC_WHY = {
  link: '다른 곳을 가리키는 링크라 읽지 않는다',
  'hard-link': '다른 이름으로도 걸려 있는 파일이라 읽지 않는다',
  'not-file': '보통 파일이 아니다',
  'other-name': '같은 자리에 대소문자가 다른 이름의 파일이 있다',
  big: `${DOC_MAX / 1024}KB를 넘는다`,
  'not-text': 'UTF-8 글이 아니다',
  place: '문서를 두는 폴더를 쓸 수 없다 (링크이거나, 폴더가 아니거나, 다른 사용자가 고칠 수 있다)',
  failed: '파일을 열지 못했다',
} as const
export type DocWhy = keyof typeof DOC_WHY

// text = 줄 끝을 \n으로 맞추고 맨 앞의 BOM을 뺀 글 · print = 파일 바이트의 sha256 · editedAt = 파일이 바뀐 때
export type DocReady = { state: 'ready'; text: string; print: string; editedAt: string }
export type DocView = DocReady | { state: 'none' } | { state: 'unreadable'; why: DocWhy }
export type DocSaved = Pick<DocReady, 'print' | 'editedAt'>

// ── 할 일 상자 (docs/spec/spec-document-checkbox.md 2절) ──
// 목록 표시 바로 뒤의 [ ] · [x] · [X], 그 뒤는 빈칸이거나 줄의 끝. 화면의 parse.ts와 같은 꼴이고, 코드 덩이 안인지는 화면이 가른다
const CHECK = /^(\s*(?:[-*+]|\d{1,9}[.)])\s+\[)([ xX])\](?=\s|$)/

// 그 줄(0부터)의 상자를 뒤집은 글. 상자가 아니면 null. 바뀌는 것은 대괄호 안의 한 글자뿐이다
export function pressCheck(text: string, line: number): string | null {
  let from = 0
  for (let i = 0; i < line; i++) {
    from = text.indexOf('\n', from) + 1
    if (from === 0) return null
  }
  const end = text.indexOf('\n', from)
  const box = CHECK.exec(text.slice(from, end < 0 ? undefined : end))
  if (!box) return null
  const at = from + box[1].length
  return text.slice(0, at) + (box[2] === ' ' ? 'x' : ' ') + text.slice(at + 1)
}

// 두 글이 상자만 다르면 바뀐 상자의 수, 다른 것이 하나라도 있으면 null. 줄 끝까지 견준다
export function checksBetween(was: string, now: string): number | null {
  if (was.length !== now.length) return null
  const [a, b] = [was, now].map((s) => s.split(/(?<=\n|\r(?!\n))/))
  if (a.length !== b.length) return null
  let n = 0
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue
    const [p, q] = [CHECK.exec(a[i]), CHECK.exec(b[i])]
    if (!p || !q || p[1] !== q[1] || a[i].slice(p[0].length) !== b[i].slice(q[0].length)) return null
    n++
  }
  return n
}
// 한 저장에서 바뀐 것이 상자뿐이고 이만큼까지면 직전 파일을 남기지 않는다 (DC31)
export const CHECKS_UNKEPT = 10

export type DocPut = { text: string; base: string | null }
type Parsed = { ok: true; value: DocPut } | { ok: false; status: 400 | 413; why: string }
const no = (why: string, status: 400 | 413 = 400): Parsed => ({ ok: false, status, why })
export const DOC_TOO_BIG = `글이 너무 길다 (${DOC_MAX / 1024}KB까지)`

// 짝이 깨진 글자는 저장할 때 다른 글자로 조용히 바뀐다 → 받지 않는다
export function parseDocPut(body: unknown): Parsed {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return no('본문은 { text, base }')
  const keys = Object.keys(body)
  if (keys.some((k) => k !== 'text' && k !== 'base')) return no('모르는 칸이 있다 (text · base만)')
  const { text, base } = body as Record<string, unknown>
  if (typeof text !== 'string') return no('text는 글')
  if (!keys.includes('base') || !(base === null || (typeof base === 'string' && /^[0-9a-f]{64}$/.test(base)))) return no('base는 열 때 본 지문이나, 새 파일이면 null')
  if (text.includes('\0')) return no('저장할 수 없는 글자(U+0000)가 있다')
  if (/\p{Surrogate}/u.test(text)) return no('짝이 깨진 글자가 있다')
  if (text.includes('\r')) return no('줄 끝은 \\n으로 보낸다')
  if (base === null && text === '') return no('빈 글로는 새 파일을 만들지 않는다')
  if (text.length > DOC_MAX) return no(DOC_TOO_BIG, 413)
  return { ok: true, value: { text, base } }
}
