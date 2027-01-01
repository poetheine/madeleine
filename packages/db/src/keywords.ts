// 키워드 게시판 표의 서버 규칙 (docs/plan/plan-ceo-keyword-board.md 5-2 · 5-3 · 5-5 · 15절)
// 데이터 길(data.ts)이 표마다 부른다 — 화면이 막는 것만으로는 막지 않는다
// - portal.keywords: term_key를 서버가 쓴다 · 같은 키워드(term · 변형이 같은 규칙으로 같음)면 거절 + 까닭 글
// - portal.links: http · https 주소만
// - 키워드에 링크 붙이기(attachLink): 같은 주소는 links 한 줄 · 잇는 줄은 keyword_links (덩이 3)
import { and, eq, isNull, max, ne } from 'drizzle-orm'
import { APP_HREF_MAX, classifyLink, DEFAULT_APP_LINKS, hasBadChar } from './app-links.ts'
import type { Exec } from './client.ts'
import { cleanCueText, cleanLens, CUE_NOTE_MAX } from './cue.ts'
import { EditError } from './edit-error.ts'
import { labelIdsRule, labelRules, type LabelScope } from './labels.ts'
import { libraryRules } from './library.ts'
import { editLogOf } from './tables/index.ts'
import { keywordLinks } from './tables/portal/keyword-links.ts'
import { keywords } from './tables/portal/keywords.ts'
import { links } from './tables/portal/links.ts'
import { placeNoteRules } from './place-notes.ts'
import { shortcutRules } from './shortcuts.ts'

export const TERM_MAX = 200

// 같게 보는 규칙: NFKC → 앞뒤 빈칸 지움 → 가운데 빈칸 여럿을 하나로 → 영문 소문자
// 시안 apps/dev/plan/ceo-keyword-board/model/match.ts의 normalize와 같은 규칙 (덩이 3에서 화면도 이 규칙을 쓴다)
export const normalizeTerm = (s: string) => s.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()

// 변형 정리: 앞뒤 빈칸 지움 · 빈 줄 빼기 · 같은 규칙으로 겹치는 것과 키워드 자신은 하나만 (먼저 적은 것을 남김)
export function cleanAliases(aliases: readonly string[], term: string): string[] {
  const seen = new Set([normalizeTerm(term)])
  const out: string[] = []
  for (const raw of aliases) {
    const a = raw.trim()
    const key = normalizeTerm(a)
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(a)
  }
  return out
}

export type KeywordLike = { id: number; term: string; aliases: readonly string[] | null; deletedAt?: Date | string | null }
export type Clash = { mine: string; mineIsAlias: boolean; other: KeywordLike; otherText: string; otherIsAlias: boolean }

// 같은 키워드가 이미 있나: 새 줄(또는 고친 줄)의 term · 변형 가운데 하나가 다른 줄의 term · 변형과 같은 규칙으로 같으면.
// 풀어 쓴 말(expansion)만 같은 것은 막지 않는다 (같은 풀어 쓴 말의 다른 줄임말이 있을 수 있다 — 화면이 알리기만, 덩이 3)
// 지운 줄(휴지통)도 본다: term_key 유일 색인이 지운 줄의 자리도 지키므로, 되살릴 때 부딪히지 않게
export function findClash(term: string, aliases: readonly string[], others: readonly KeywordLike[]): Clash | null {
  const mine = [{ text: term, isAlias: false }, ...aliases.map((a) => ({ text: a, isAlias: true }))]
  for (const other of others) {
    const theirs = [{ text: other.term, isAlias: false }, ...(other.aliases ?? []).map((a) => ({ text: a, isAlias: true }))]
    for (const m of mine) {
      const key = normalizeTerm(m.text)
      const hit = theirs.find((t) => normalizeTerm(t.text) === key)
      if (hit) return { mine: m.text, mineIsAlias: m.isAlias, other, otherText: hit.text, otherIsAlias: hit.isAlias }
    }
  }
  return null
}

// 까닭 글 (화면이 그대로 보인다): 「dmn」 = 「DMN」 처럼 무엇이 무엇과 같은지
export function clashMessage(c: Clash): string {
  const mine = c.mineIsAlias ? `변형 「${c.mine.trim()}」` : `「${c.mine.trim()}」`
  const other = c.otherIsAlias ? `키워드 「${c.other.term}」의 변형 「${c.otherText}」` : `키워드 「${c.other.term}」`
  const trashed = c.other.deletedAt ? ' — 그 줄은 휴지통에 있다 (휴지통에서 되살린다)' : ''
  return `같은 키워드가 이미 있다: ${mine} = ${other} (대소문자 · 빈칸 · 전각 차이는 같게 본다)${trashed}`
}

type Values = Record<string, unknown>

// portal.keywords: 새 줄이면 before = null. values는 pick()을 거친 칸들 (바뀐 것만일 수 있다)
async function keywordRules(tx: Exec, values: Values, before: Values | null): Promise<Values> {
  const out = { ...values }
  delete out.termKey // 화면이 보낸 값은 믿지 않는다 (페이지 스키마에 칸이 생겨도)
  if (!('term' in out) && !('aliases' in out)) return out
  const term = 'term' in out ? String(out.term ?? '').trim() : String(before?.term ?? '')
  if (!term) throw new EditError(400, '키워드는 비울 수 없다')
  if (term.length > TERM_MAX) throw new EditError(400, `키워드는 ${TERM_MAX}자까지 (지금 ${term.length}자)`)
  const aliasesIn = 'aliases' in out ? (out.aliases as string[]) : ((before?.aliases as string[] | undefined) ?? [])
  const aliases = cleanAliases(aliasesIn, term)
  if ('term' in out) out.term = term
  if ('aliases' in out || 'term' in out) out.aliases = aliases
  out.termKey = normalizeTerm(term)
  const others = await tx
    .select({ id: keywords.id, term: keywords.term, aliases: keywords.aliases, deletedAt: keywords.deletedAt })
    .from(keywords)
    .where(before ? ne(keywords.id, Number(before.id)) : undefined)
  const clash = findClash(term, aliases, others)
  if (clash) throw new EditError(409, clashMessage(clash))
  return out
}

// portal.links: 펼친 안에서 눌리는 주소라 http · https와 허용한 앱 링크만 (javascript: · data: · file: 거절). 판정은 app-links.ts 하나 (#75)
// - http · https: 지금처럼 앞뒤를 다듬은 글을 저장 (이미 있는 줄 · 같은 주소 유일 색인과 어긋나지 않게).
//   안에 줄바꿈이나 보이지 않는 글자가 있으면 글 대신 브라우저가 읽은 주소를 저장한다 — 줄은 이어지고 나머지는 %로 바뀐다
// - 앱 링크: 들어온 글이 아니라 **다시 짠 href**를 저장
// - 거절: 400 + 까닭 (주소의 경로 · 값은 싣지 않는다). 긴 주소는 자르지 않고 거절한다 — 잘린 주소는 다른 곳을 열 수 있다
export function checkUrl(raw: string, enabled: ReadonlySet<string> = DEFAULT_APP_LINKS): string {
  if (raw.length > APP_HREF_MAX) throw new EditError(400, `주소는 ${APP_HREF_MAX}자까지`)
  const verdict = classifyLink(raw, enabled)
  if (verdict.kind === 'blocked') throw new EditError(400, verdict.reason)
  const text = raw.trim()
  const url = verdict.kind === 'app' || hasBadChar(text) ? verdict.href : text
  if (url.length > APP_HREF_MAX) throw new EditError(400, `주소는 ${APP_HREF_MAX}자까지`)
  return url
}

// 데이터 길 PATCH /api/data/portal.links/:id (고치기 폼의 링크 이름 · 주소, 20-4)도 여기를 지난다. 같은 주소의 다른 링크면 유일 색인 → 409
async function linkRules(_tx: Exec, values: Values): Promise<Values> {
  const out = { ...values }
  if ('url' in out) out.url = checkUrl(String(out.url ?? ''))
  if ('label' in out) {
    const label = String(out.label ?? '').trim()
    if (label.length > LABEL_MAX) throw new EditError(400, `링크 이름은 ${LABEL_MAX}자까지`)
    out.label = label
  }
  // Cue 공통 칸 (#116 덩이 2 — 정한 것 4): note는 여러 줄 칸, lens는 페르소나 id 목록 (비면 지금 규칙 — 붙은 키워드의 렌즈)
  if ('note' in out) {
    const r = cleanCueText(out.note, '메모', CUE_NOTE_MAX, { multiline: true })
    if (!r.ok) throw new EditError(400, r.reason)
    out.note = r.text
  }
  if ('lens' in out) {
    const r = cleanLens(out.lens)
    if (!r.ok) throw new EditError(400, r.reason)
    out.lens = r.lens
  }
  return out
}

// ── 키워드에 링크 붙이기 (덩이 3) ──
// 데이터 길(/api/data/:table)은 페이지 스키마의 칸만 받는다. 링크 표 둘은 화면이 칸으로 그리지 않으므로 끝점 하나로:
// POST /api/data/portal.keywords/:id/links { url, label?, role, under? }
// - 같은 주소의 links 줄이 있으면 그것을 잇는다 (휴지통에 있으면 되살린다 — 유일 색인이 자리를 지키므로). 없으면 새로 (origin hand)
// - role nav는 under = 같은 키워드의 home 잇는 줄 id가 있어야 한다 (사이트 내비게이션은 대표 홈페이지 아래)
// - 같은 키워드 · 같은 링크 · 같은 역할이 이미 있으면 409
// - 고친 것은 portal.edits에 한 줄씩 · 키워드의 updated_at을 지금으로 (고친 때 최근 것부터 차례에 오르게)
export const LINK_ROLES = ['home', 'repo', 'nav', 'saved'] as const
export type LinkRole = (typeof LINK_ROLES)[number]
export const LABEL_MAX = 200

export async function attachLink(db: Exec, keywordId: number, input: unknown) {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) throw new EditError(400, '본문은 { url, label, role, under }')
  const body = input as Record<string, unknown>
  const url = checkUrl(String(body.url ?? ''))
  const label = String(body.label ?? '').trim()
  if (label.length > LABEL_MAX) throw new EditError(400, `링크 이름은 ${LABEL_MAX}자까지`)
  const role = String(body.role ?? '') as LinkRole
  if (!LINK_ROLES.includes(role)) throw new EditError(400, `role은 ${LINK_ROLES.join(' · ')} 가운데 하나`)
  const under = role === 'nav' ? Number(body.under) : null
  if (role === 'nav' && !Number.isInteger(under)) throw new EditError(400, '사이트 내비게이션은 대표 홈페이지(under) 아래에 붙인다')
  return db.transaction(async (tx) => {
    const log = editLogOf('portal.keywords')
    const [kw] = await tx.select({ id: keywords.id, deletedAt: keywords.deletedAt }).from(keywords).where(eq(keywords.id, keywordId))
    if (!kw) throw new EditError(404, `portal.keywords에 ${keywordId}번이 없다`)
    if (kw.deletedAt) throw new EditError(400, '휴지통에 있는 키워드에는 붙이지 않는다')
    if (role === 'nav') {
      const [home] = await tx
        .select({ id: keywordLinks.id })
        .from(keywordLinks)
        .where(and(eq(keywordLinks.id, under!), eq(keywordLinks.keywordId, keywordId), eq(keywordLinks.role, 'home')))
      if (!home) throw new EditError(400, `under ${under}는 이 키워드의 대표 홈페이지가 아니다`)
    }
    let [link] = await tx.select().from(links).where(eq(links.url, url))
    if (!link) {
      ;[link] = await tx.insert(links).values({ url, label, origin: 'hand' }).returning()
      await tx.insert(log).values({ table: 'portal.links', rowId: link.id, field: '(new)', before: null, after: { url, label, origin: 'hand' } })
    } else {
      if (link.deletedAt) {
        ;[link] = await tx.update(links).set({ deletedAt: null }).where(eq(links.id, link.id)).returning()
        await tx.insert(log).values({ table: 'portal.links', rowId: link.id, field: '(restore)', before: null, after: null })
      }
      // 같은 주소가 이미 있으면 이름은 그대로 (다른 키워드에서 붙인 이름일 수 있다). 비어 있을 때만 채운다
      if (!link.label && label) {
        ;[link] = await tx.update(links).set({ label, updatedAt: new Date() }).where(eq(links.id, link.id)).returning()
        await tx.insert(log).values({ table: 'portal.links', rowId: link.id, field: 'label', before: '', after: label })
      }
    }
    const [dup] = await tx
      .select({ id: keywordLinks.id })
      .from(keywordLinks)
      .where(and(eq(keywordLinks.keywordId, keywordId), eq(keywordLinks.linkId, link.id), eq(keywordLinks.role, role)))
    if (dup) throw new EditError(409, `이미 붙어 있다: ${url.slice(0, 80)}`)
    const [{ last }] = await tx
      .select({ last: max(keywordLinks.position) })
      .from(keywordLinks)
      .where(and(eq(keywordLinks.keywordId, keywordId), eq(keywordLinks.role, role), under === null ? isNull(keywordLinks.under) : eq(keywordLinks.under, under)))
    const values = { keywordId, linkId: link.id, role, under, position: (last ?? -1) + 1 }
    const [kl] = await tx.insert(keywordLinks).values(values).returning()
    await tx.insert(log).values({ table: 'portal.keyword_links', rowId: kl.id, field: '(new)', before: null, after: values })
    await tx.update(keywords).set({ updatedAt: new Date() }).where(eq(keywords.id, keywordId))
    return { link, keywordLink: kl }
  })
}

type Rule = (tx: Exec, values: Values, before: Values | null) => Promise<Values>

// 레이블 칸(labelIds)이 있는 표: 표 규칙 앞에 labelIdsRule (labels.ts — plan-labels.md 6절 4)
const withLabelIds =
  (rule: Rule, scope: LabelScope = 'words'): Rule =>
  async (tx, values, before) =>
    rule(tx, await labelIdsRule(tx, values, before, scope), before)

// 표 → 규칙 (없으면 데이터 길 그대로)
export const TABLE_RULES: Record<string, Rule> = {
  'portal.keywords': withLabelIds(keywordRules),
  'portal.links': withLabelIds(linkRules),
  'portal.labels': labelRules,
  'portal.shortcuts': withLabelIds(shortcutRules), // 단축키 Cue (#116 덩이 2, shortcuts.ts)
  'portal.place_notes': withLabelIds(placeNoteRules), // 자리 메모 Cue (#116 덩이 2, place-notes.ts)
  'portal.library': withLabelIds(libraryRules, 'books'), // 책장 (#211, library.ts)
}

// 유일 색인에 걸렸을 때 (규칙이 먼저 보지만, 동시에 두 번 보낸 경우 등): 색인 이름 → 까닭 글
const UNIQUE_MESSAGES: Record<string, string> = {
  keywords_term_key_unique: '같은 키워드가 이미 있다 (대소문자 · 빈칸 · 전각 차이는 같게 본다)',
  links_url_unique: '같은 주소의 링크가 이미 있다',
  labels_scope_name_key_unique: '같은 이름의 레이블이 이미 있다 (대소문자 · 빈칸 · 전각 차이는 같게 본다)',
  shortcuts_app_os_keys_unique: '같은 단축키가 이미 있다 (같은 앱 · 같은 운영체제 · 같은 키)',
}

export function uniqueViolation(e: unknown): EditError | null {
  // DB 오류는 drizzle이 cause로 감싸 보낼 수 있다. 색인 이름의 칸은 postgres.js가 constraint_name, PGlite가 constraint
  for (let cur = e as { code?: string; constraint_name?: string; constraint?: string; cause?: unknown } | undefined, i = 0; cur && i < 3; cur = cur.cause as typeof cur, i++)
    if (cur.code === '23505') {
      const name = cur.constraint_name ?? cur.constraint
      return new EditError(409, UNIQUE_MESSAGES[name ?? ''] ?? `같은 값이 이미 있다 (${name ?? '유일 색인'})`)
    }
  return null
}
