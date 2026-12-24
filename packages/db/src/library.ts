// 책장(portal.library)의 서버 규칙 (이슈 #211, docs/spec/spec-bookshelf.md 3절, docs/security/security-bookshelf.md BS3).
// 데이터 길(data.ts)이 넣기 · 고치기 앞에 부른다 (keywords.ts의 TABLE_RULES). DB의 check는 둘째 벽이고, 있는 날인지와 지금 쪽이 쪽수를 넘는지는 여기서만 본다
// 까닭 글에 받은 값을 싣지 않는다. keywords.ts를 가져오지 않는다 (돌고 도는 가져오기)
import { APP_HREF_MAX, classifyLink } from './app-links.ts'
import { cleanCueText, CUE_NAME_MAX, CUE_NOTE_MAX } from './cue.ts'
import { EditError } from './edit-error.ts'

type Values = Record<string, unknown>

export const PAGES_MAX = 99_999
const STATUSES: readonly unknown[] = ['reading', 'read']

export type NoteUrl = { kind: 'none'; href: '' } | { kind: 'web'; href: string } | { kind: 'obsidian'; href: string; vault: string; file: string }

// 노트의 주소로 받는 것: 빈 글 · http(s) · obsidian://open. 받지 않으면 null.
// 링크의 판정(classifyLink)보다 좁다 — 서버가 읽을 파일을 정하는 칸이라 검색 · 다른 앱 · 점으로 시작하는 조각(.obsidian 등)을 뺀다
export function noteUrlOf(raw: string): NoteUrl | null {
  if (raw.length > APP_HREF_MAX) return null
  if (!raw.trim()) return { kind: 'none', href: '' }
  const v = classifyLink(raw)
  if (v.kind === 'blocked' || v.href.length > APP_HREF_MAX) return null
  if (v.kind === 'web') return { kind: 'web', href: v.href }
  if (v.id !== 'obsidian.open') return null
  const q = new URL(v.href).searchParams // 다시 짠 주소라 날 +가 없다
  const [vault, file] = [q.get('vault') ?? '', q.get('file') ?? '']
  if (file.split('#')[0].split('/').some((p) => p.startsWith('.'))) return null
  return { kind: 'obsidian', href: v.href, vault, file }
}

const DAY = /^\d{4}(-\d{2}(-\d{2})?)?$/
// 2026 · 2026-05 · 2026-05-16 가운데 실제로 있는 해 · 달 · 날
function isDay(s: string): boolean {
  if (!DAY.test(s)) return false
  const at = new Date(`${s}${'-01-01'.slice(s.length - 4)}T00:00:00Z`)
  return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(s)
}

// 새 줄이면 before = null. values는 바뀐 칸만일 수 있다
export function checkLibraryValues(values: Values, before: Values | null): Values {
  const out = { ...values }
  const bad = (why: string) => new EditError(400, why)
  const text = (key: string, label: string, max: number, opts: { multiline?: boolean; required?: boolean } = {}) => {
    if (!(key in out) && !(opts.required && before === null)) return
    const r = cleanCueText(out[key], label, max, opts)
    if (!r.ok) throw bad(r.reason)
    out[key] = r.text
  }
  text('title', '제목', CUE_NAME_MAX, { required: true })
  text('author', '지은이', CUE_NAME_MAX)
  text('place', '꽂힌 곳', CUE_NAME_MAX)
  text('note', '메모', CUE_NOTE_MAX, { multiline: true })
  if ('status' in out) {
    out.status ||= 'read'
    if (!STATUSES.includes(out.status)) throw bad('읽기는 읽는 중이나 다 읽음 가운데 하나')
  }
  const count = (key: 'pages' | 'page', label: string, min: number): number | null => {
    const n = (key in out ? out[key] : before?.[key]) ?? null
    if (n === null) return null
    if (typeof n !== 'number' || n < min || n > PAGES_MAX) throw bad(`${label}는 ${min} ~ ${PAGES_MAX}`)
    return n
  }
  if ('pages' in out || 'page' in out) {
    const [pages, page] = [count('pages', '쪽수', 1), count('page', '지금 쪽 번호', 0)]
    if (pages !== null && page !== null && page > pages) throw bad('지금 쪽이 쪽수보다 클 수 없다')
  }
  if ('finished' in out) {
    out.finished = String(out.finished ?? '').trim()
    if (out.finished && !isDay(out.finished as string)) throw bad('다 읽은 때는 2026 · 2026-05 · 2026-05-16처럼, 있는 날로 적는다')
  }
  if ('noteUrl' in out) {
    const url = noteUrlOf(String(out.noteUrl ?? ''))
    if (!url) throw bad('노트의 주소는 https나 Obsidian의 주소 복사로 적는다')
    out.noteUrl = url.href
  }
  return out
}

export const libraryRules = async (_tx: unknown, values: Values, before: Values | null): Promise<Values> => checkLibraryValues(values, before)
