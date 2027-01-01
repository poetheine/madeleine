// 책장(portal.library)의 서버 규칙 (이슈 #211, docs/spec/spec-bookshelf.md 3절, docs/security/security-bookshelf.md BS3).
// 데이터 길(data.ts)이 넣기 · 고치기 앞에 부른다 (keywords.ts의 TABLE_RULES). DB의 check는 둘째 벽이고, 있는 날인지와 지금 쪽이 쪽수를 넘는지는 여기서만 본다
// 까닭 글에 받은 값을 싣지 않는다. keywords.ts를 가져오지 않는다 (돌고 도는 가져오기)
import { APP_HREF_MAX, classifyLink } from './app-links.ts'
import { and, eq, isNull, ne } from 'drizzle-orm'
import type { Exec } from './client.ts'
import { cleanCueText, CUE_NAME_MAX, CUE_NOTE_MAX } from './cue.ts'
import { EditError } from './edit-error.ts'
import { library } from './tables/portal/library.ts'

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

// 예제 파일의 주소 (BS18 ~ BS20): 링크와 같은 판정을 지난 것만, 받은 글이 아니라 다시 짠 주소로. 서버는 이 주소를 읽지 않는다.
// 하나라도 틀리면 목록째 거절한다. 까닭에는 몇째인지와 정한 말만 — 빈 줄은 세지 않는다
export const EXAMPLES_MAX = 5
const NTH = ['첫째', '둘째', '셋째', '넷째', '다섯째']
export function exampleUrlsOf(raw: unknown): { urls: string[] } | { why: string } {
  const list = (Array.isArray(raw) ? raw : []).map(String).filter((s) => s.trim())
  if (list.length > EXAMPLES_MAX) return { why: `예제 파일의 주소는 ${EXAMPLES_MAX}개까지` }
  const urls: string[] = []
  for (const [i, s] of list.entries()) {
    const bad = (why: string) => ({ why: `예제 파일의 ${NTH[i]} 주소: ${why}` })
    if (s.length > APP_HREF_MAX) return bad(`${APP_HREF_MAX}자까지 적는다`)
    const v = classifyLink(s)
    if (v.kind === 'blocked') return bad(/^\s*vscode:.*\/\s*$/is.test(s) ? '폴더는 끝의 /를 빼고 적는다' : '웹 주소나 VS Code · Obsidian의 주소만 받는다')
    if (v.href.length > APP_HREF_MAX) return bad(`${APP_HREF_MAX}자까지 적는다`)
    if (v.kind === 'web') {
      const { username, password } = new URL(v.href)
      if (username || password) return bad('아이디나 비밀번호가 든 주소는 받지 않는다')
    }
    urls.push(v.href)
  }
  return { urls }
}

// 978 · 979로 시작하는 13자리이고 끝자리의 셈이 맞는가
export const isIsbn = (s: string): boolean => /^97[89][0-9]{10}$/.test(s) && [...s].reduce((n, d, i) => n + Number(d) * (i % 2 ? 3 : 1), 0) % 10 === 0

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
  text('translator', '번역가', CUE_NAME_MAX)
  text('publisher', '출판사', CUE_NAME_MAX)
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
  if ('isbn' in out) {
    out.isbn = String(out.isbn ?? '').replace(/[\s-]/g, '')
    if (out.isbn && !isIsbn(out.isbn as string)) throw bad('ISBN은 978이나 979로 시작하는 13자리이고, 끝자리의 셈이 맞아야 한다')
  }
  // 화면의 스타일에 들어가는 값이라 꼴 하나만. 글자색은 바탕색과 함께만 적는다 — 저절로의 바탕은 제목을 고치면 바뀐다
  for (const [key, label] of [['coverColor', '바탕색'], ['inkColor', '글자색']]) {
    if (!(key in out)) continue
    out[key] = String(out[key] ?? '').trim().toLowerCase()
    if (!/^(#[0-9a-f]{6})?$/.test(out[key] as string)) throw bad(`${label}은 #과 여섯 자로 적는다`)
  }
  const colors = { ...before, ...out }
  if (('coverColor' in out || 'inkColor' in out) && colors.inkColor && !colors.coverColor) throw bad('글자색은 바탕색과 함께 적는다')
  if ('exampleUrls' in out) {
    const r = exampleUrlsOf(out.exampleUrls)
    if ('why' in r) throw bad(r.why)
    out.exampleUrls = r.urls
  }
  return out
}

export const libraryRules = async (_tx: unknown, values: Values, before: Values | null): Promise<Values> => checkLibraryValues(values, before)

// 휴지통에 없는 책의 ISBN (core-api의 book-info). 그런 책이 없으면 null, 적지 않았으면 ''
export const libraryIsbn = async (db: Exec, id: number): Promise<string | null> => (await db.select({ isbn: library.isbn }).from(library).where(and(eq(library.id, id), isNull(library.deletedAt))))[0]?.isbn ?? null
export const libraryIsbns = async (db: Exec): Promise<Set<string>> => new Set((await db.selectDistinct({ isbn: library.isbn }).from(library).where(and(ne(library.isbn, ''), isNull(library.deletedAt)))).map((r) => r.isbn))
