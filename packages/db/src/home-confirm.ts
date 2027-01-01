// 확인 사본과 "넓어졌나" 판정 (docs/security/security-home-cards.md HC15 ~ HC24). 순수 함수 — 파일은 home-file.ts가 읽는다. API와 schema:check가 함께 쓴다.
// 사본 = 사람이 화면에서 마지막으로 확인한 카드들. 자물쇠가 아니라 실수를 알아채는 표시다: 파일을 고칠 수 있는 프로그램은 사본도 고칠 수 있다 (HC25)
// 판정은 "안전한 변화의 목록"이다 (HC20): 여기서 안전하다고 적지 않은 변화 — 새로 생긴 칸도 — 는 모두 기다린다
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { LOOK_FITS, LOOK_KEYS, lookReads, swapFiles, undrawnParts, type Dress, type FileImage, type LookColors, type LookImage } from '../../../schemas/card-look.ts'
import { readDots } from '../../../schemas/card-look-paint.ts'
import { isFileCard, NEW_OUTSIDE, type HomeCheck } from '../../../schemas/home-cards.ts'
import { LENS_TABLES } from '../../../schemas/home-reads.ts'
import type { HomeSection } from '../../../schemas/page-schema.ts'
import { quote, visible } from '../../../schemas/unknown-keys.ts'
import { SCHEMAS_ROOT } from './data.ts'
import { normalizeName } from './labels.ts'

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

// 칸 차례가 달라도 같은 글
export function canonical(v: unknown): string {
  return JSON.stringify(v, (_k, x: unknown) => (isObj(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x)) ?? 'null'
}
export const printOf = (v: unknown) => createHash('sha256').update(canonical(v)).digest('hex')

// ── 사본의 꼴 (HC16) ──
// go = 확인할 때 바로가기의 갈 곳(호스트 · 앱 이름)의 지문만 — 주소도 호스트 글도 적지 않는다 (HC44)
// place = 파일에서의 차례와 배치(cols = 그 배치의 격자, 없으면 12) — 화면 밖에서 없어진 카드를 제자리로 되돌리려고. 확인한 선언이 아니라 견줌에는 쓰지 않는다
// files = 확인할 때의 그림 파일의 지문과 그때 센 색 (docs/security/security-card-style.md CS12). 줄이 없는 그림은 확인된 것이 아니다
export type KeptPicture = { file: string; fit?: FileImage['fit']; print: string; dots?: string }
export type ConfirmedCard = { card: unknown; base: string | null; place?: { at: number; box?: unknown; cols?: unknown }; go?: string; files?: KeptPicture[] }
export type FilePrint = (file: string) => string | null // 그 이름의 파일의 지금 지문. null = 없거나 받지 못할 파일
export const PRINT = /^[0-9a-f]{64}$/
export type Confirmed = { v: 1; persona: string; cards: Record<string, ConfirmedCard>; hidden: string[] }
export const emptyConfirmed = (persona: string): Confirmed => ({ v: 1, persona, cards: {}, hidden: [] })

// null = 믿을 꼴이 아님. 카드 하나하나는 쓸 때 내 파일과 같은 검사를 지난다 (home-file.ts)
export function parseConfirmed(raw: unknown, persona: string): Confirmed | null {
  if (!isObj(raw) || raw.v !== 1 || raw.persona !== persona || !isObj(raw.cards) || !Array.isArray(raw.hidden)) return null
  const entries = Object.entries(raw.cards)
  if (!entries.every(([, e]) => isObj(e) && 'card' in e && (e.base === null || typeof e.base === 'string') && (e.go === undefined || typeof e.go === 'string') && (e.place === undefined || (isObj(e.place) && Number.isInteger(e.place.at) && Number(e.place.at) >= 0)))) return null
  if (!raw.hidden.every((id) => typeof id === 'string')) return null
  const cards = (entries as [string, ConfirmedCard][]).map(([id, { files, ...e }]) => [id, { ...e, ...(files !== undefined && { files: keptOf(files) }) }])
  return { v: 1, persona, cards: Object.fromEntries(cards), hidden: raw.hidden as string[] }
}
// 틀린 줄은 없는 것으로 → 그 그림은 다시 기다린다
const keptOf = (raw: unknown): KeptPicture[] =>
  (Array.isArray(raw) ? raw : []).flatMap((f) => (isObj(f) && typeof f.file === 'string' && typeof f.print === 'string' && PRINT.test(f.print) && (f.fit === undefined || LOOK_FITS.some((x) => x === f.fit)) ? [{ file: f.file, ...(f.fit !== undefined && { fit: f.fit as KeptPicture['fit'] }), print: f.print, ...(readDots(f.dots) && { dots: f.dots as string }) }] : []))
export const keptFor = (files: readonly KeptPicture[] | undefined, i: FileImage) => files?.find((f) => f.file === i.file && f.fit === i.fit)

// ── 사람 말: 자료와 칸의 이름은 안내(home-cards.schema.json)에서 ──
type Described = { description: string; oneOf: { const: string; description: string }[] }
const told = (JSON.parse(readFileSync(join(SCHEMAS_ROOT, 'home-cards.schema.json'), 'utf8')) as { $defs: { fields: Record<string, Described> } }).$defs.fields
const tableWord = (t: unknown) => (typeof t === 'string' && Object.hasOwn(told, t) ? told[t].description.replace(/^.*? · /, '').split(' — ')[0] : quote(t))
const fieldWord = (t: unknown, k: unknown) => (typeof t === 'string' && Object.hasOwn(told, t) && told[t].oneOf.find((f) => f.const === k)?.description.split(' (')[0]) || quote(k)
const filterWord = (t: unknown, f: Obj) => {
  if (f.is === 'label') return `${quote(f.value)} 레이블이 붙은 것`
  if (f.is === 'keyword') return `키워드 하나(${quote(f.value)})에 붙은 것`
  if (f.is === 'situation') return '이 상황에 담긴 것'
  const is = { today: '오늘인 것', week: '이번 주인 것', empty: '빈 것', yes: '참인 것' }[String(f.is)] ?? quote(f.is)
  return `${fieldWord(t, f.field)} 칸이 ${is}`
}

// ── 판정 ──
type Change = { say: string; wait: boolean }
const CARD_SAFE: Record<string, string> = { title: '이름', empty: '빈 상태의 글', note: '메모', weight: '무게', area: '맡는 영역', activity: '누르면 가는 화면' }
const DATA_KEYS = ['table', 'order', 'filter', 'row', 'show']
const CALENDAR_KEYS = ['week', 'holidays'] // 사람의 자료를 읽지 않는 칸 — 바뀌어도 기다리지 않는다

// 보이는 꼴의 이름: [앞 모습일 때, 새 모습일 때]
const LOOKS: Record<string, [string, string] | undefined> = { list: ['목록', '목록으로'], table: ['표', '표로'], count: ['수', '수만'] }

// 아는 칸을 뺀 나머지가 다르면 모두 기다린다
function others(before: Obj, after: Obj, known: readonly string[], where: string): Change[] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((k) => !known.includes(k) && canonical(before[k]) !== canonical(after[k]))
    .map((k) => ({ say: `${where}${quote(k)} 칸이 바뀜`, wait: true }))
}

// a에 없는 b의 것 (같은 것이 여럿이면 수까지)
function missingFrom(a: readonly string[], b: readonly string[]): number[] {
  const left = [...a]
  return b.flatMap((x, i) => {
    const at = left.indexOf(x)
    if (at < 0) return [i]
    left.splice(at, 1)
    return []
  })
}

const filterKey = (f: Obj) => canonical(f.is === 'label' && typeof f.value === 'string' ? { ...f, value: normalizeName(f.value) } : f)
const firsts = (keys: readonly string[]) => keys.flatMap((k, i) => (keys.indexOf(k) === i ? [i] : []))
// 이름만 빼고. except.values는 차례와 겹침을 보지 않는다
const countKey = (c: Obj) => canonical({ ...c, label: undefined, ...(isObj(c.except) && Array.isArray(c.except.values) ? { except: { ...c.except, values: [...new Set(c.except.values)].sort() } } : {}) })

const showsLinks = (s: Obj) => s.kind === 'table' && s.table === 'portal.links' && s.show !== 'count'
const list = (v: unknown): Obj[] => (Array.isArray(v) ? (v as Obj[]) : [])
const shownOf = (row: Obj | undefined) => (row ? [row.label, row.text, ...(Array.isArray(row.meta) ? row.meta : [])].filter((k) => k !== undefined) : [])

// 둘 다 채운 선언 · 검사를 지난 것. held = 상황의 홈: 키워드 거름이 붙으면 줄은 줄어도 그 키워드의 이름이 카드에 보인다 → 기다린다 (docs/security/security-home-live.md HL7)
export function changesBetween(before: HomeSection, after: HomeSection, held = false): Change[] {
  const [a, b] = [before, after] as unknown as [Obj, Obj]
  const out: Change[] = []
  for (const [k, word] of Object.entries(CARD_SAFE)) if (canonical(a[k]) !== canonical(b[k])) out.push({ say: k === 'title' ? `이름이 ${quote(a.title)}에서 ${quote(b.title)}으로` : `${word}이 바뀜`, wait: false })
  // 그림과 색은 안전한 목록에 넣지 않는다 — 한 칸 아이콘에서는 그림이 곧 이름이다 (HC45)
  for (const [k, word] of [['icon', '그림'], ['color', '그림의 색']]) if (canonical(a[k]) !== canonical(b[k])) out.push({ say: `${word}이 바뀜`, wait: true })
  out.push(...others(a, b, ['source', 'icon', 'color', ...Object.keys(CARD_SAFE)], ''))
  const [s, t] = [a.source, b.source] as [Obj, Obj]
  // 링크의 줄에는 사이트 주소가 늘 함께 선다. 칸으로 적히지 않으므로 따로 말한다. 이 갈래는 모두 이미 기다린다 (#269)
  if (showsLinks(t) && !showsLinks(s)) out.push({ say: '줄마다 갈 곳(사이트 주소)이 함께 보임', wait: true })
  if (s.ref !== t.ref) out.push({ say: '출처 글이 바뀜', wait: false })
  if (s.kind !== t.kind) {
    // 자료 카드 → 안내 카드 · 구분 제목 · 달력만 안전하다 (더 읽지 않는다). 안내 → 자료 · 바로가기가 낀 것은 기다린다
    const safe = s.kind === 'table' && ['file', 'spec', 'external', 'heading', 'calendar'].includes(String(t.kind)) && !isFileCard(t) // 이슈 사본 · 서비스 목록은 안내가 아니라 새로 읽는 자료다
    return [...out, { say: safe ? `${tableWord(s.table)} 자료를 더는 읽지 않음` : t.kind === 'table' ? `이제 ${tableWord(t.table)} 자료를 읽음` : t.kind === 'document' ? '이제 문서를 읽음' : '카드의 종류가 바뀜', wait: !safe }, ...(safe ? others(s, t, ['kind', 'ref', 'of', ...CALENDAR_KEYS, ...DATA_KEYS], 'source의 ') : [])]
  }
  if (s.to !== t.to) out.push({ say: `바로가기의 갈 곳이 ${quote(s.to)}에서 ${quote(t.to)}으로`, wait: true })
  if (canonical(s.doc) !== canonical(t.doc)) out.push({ say: '보이는 문서가 바뀜', wait: true })
  if (canonical(s.from) !== canonical(t.from)) out.push({ say: t.from === 'end' ? '문서를 끝에서부터 보임' : '문서를 처음부터 보임', wait: true })
  if (canonical(s.of) !== canonical(t.of)) out.push({ say: t.of === undefined ? '페르소나의 자료가 아니라 이 상황의 자료를 읽음' : '다른 페르소나의 자료를 읽음', wait: true })
  if (s.kind === 'calendar') {
    // 안 적은 것은 일요일 · 보임과 같다
    if ((s.week ?? 'sunday') !== (t.week ?? 'sunday')) out.push({ say: `한 주가 ${t.week === 'monday' ? '월요일' : '일요일'}부터 시작함`, wait: false })
    if ((s.holidays ?? true) !== (t.holidays ?? true)) out.push({ say: t.holidays === false ? '공휴일을 안 보임' : '공휴일을 보임', wait: false })
    return [...out, ...others(s, t, ['kind', 'ref', ...CALENDAR_KEYS], 'source의 ')]
  }
  if (s.kind !== 'table') return [...out, ...others(s, t, ['kind', 'ref', 'of', 'to', 'doc', 'from'], 'source의 ')]
  if (s.table !== t.table) return [...out, { say: `자료가 ${tableWord(s.table)}에서 ${tableWord(t.table)}으로`, wait: true }]
  const { table } = t
  out.push(...others(s, t, ['kind', 'ref', 'of', 'to', ...DATA_KEYS], 'source의 '))
  if (canonical(s.order ?? []) !== canonical(t.order ?? [])) out.push({ say: '차례가 바뀜', wait: false })

  // 거름: field · is · value가 한 벌. 있던 벌이 하나라도 없어지면 기다린다
  const [was, now] = [list(s.filter), list(t.filter)]
  // 같은 벌을 두 번 적은 것은 한 번과 같고, 레이블 이름은 레이블을 만들 때의 규칙으로 같게 본다
  const [wasKeys, nowKeys] = [was.map(filterKey), now.map(filterKey)]
  for (const i of firsts(wasKeys).filter((i) => !nowKeys.includes(wasKeys[i]))) out.push({ say: `"${filterWord(table, was[i])}" 조건이 빠짐`, wait: true })
  for (const i of firsts(nowKeys).filter((i) => !wasKeys.includes(nowKeys[i]))) out.push({ say: `"${filterWord(table, now[i])}" 조건이 더해짐`, wait: held && now[i].is === 'keyword' })

  // 보이는 꼴
  if (s.show !== t.show) {
    // 목록 ↔ 표는 같은 줄을 다르게 놓을 뿐이다 (칸이 늘면 아래가 따로 말한다). 모르는 꼴이 끼면 기다린다 (HC57)
    const [from, to] = [LOOKS[String(s.show ?? 'list')], LOOKS[String(t.show ?? 'list')]]
    const safe = !!from && !!to && s.show !== 'count'
    out.push({ say: from && to ? `${from[0]} 대신 ${to[1]} 보임` : '보이는 꼴이 바뀜', wait: !safe })
  }
  const [r0, r1] = [s.row, t.row] as [Obj | undefined, Obj | undefined]
  out.push(...others(r0 ?? {}, r1 ?? {}, ['label', 'text', 'meta', 'counts'], 'row의 '))
  const [v0, v1] = [shownOf(r0), shownOf(r1)]
  for (const k of new Set(v1)) if (!v0.includes(k)) out.push({ say: `${fieldWord(table, k)} 칸이 더 보임`, wait: true })
  if (r1) {
    const gone = [...new Set(v0)].filter((k) => !v1.includes(k))
    for (const k of gone) out.push({ say: `${fieldWord(table, k)} 칸이 안 보임`, wait: false })
    if (r0 && !gone.length && v1.every((k) => v0.includes(k)) && canonical(v0) !== canonical(v1)) out.push({ say: '보이는 칸의 자리가 바뀜', wait: false })
  }
  // 세기: 이름만 빼고 표 · by · except · alive가 한 벌
  const [c0, c1] = [list(r0?.counts), list(r1?.counts)]
  const fresh = missingFrom(c0.map(countKey), c1.map(countKey))
  for (const i of fresh) out.push({ say: `${tableWord(c1[i].table)}을 새로 셈 (또는 세는 조건이 바뀜)`, wait: true })
  const dropped = missingFrom(c1.map(countKey), c0.map(countKey))
  if (r1) for (const i of dropped) out.push({ say: `${quote(c0[i].label)} 세기가 빠짐`, wait: false })
  if (!fresh.length && !dropped.length && canonical(c0) !== canonical(c1)) out.push({ say: '세기의 이름이나 차례가 바뀜', wait: false })
  return out
}

// 바뀐 글의 줄 (HC23): 해석한 선언을 같은 차례로 다시 적어 견준다 — 날 파일에 같은 칸이 두 번 있어도 쓰이는 것만 보인다
const LINES_MAX = 40
const LINE_MAX = 160
const KEY_ORDER = ['id', 'title', 'weight', 'source', 'kind', 'ref', 'of', 'to', 'doc', 'from', 'week', 'holidays', 'table', 'filter', 'field', 'is', 'value', 'order', 'show', 'row', 'label', 'text', 'meta', 'counts', 'by', 'except', 'values', 'alive', 'icon', 'pic', 'color', 'empty', 'activity', 'area', 'note']
function linesOf(card: unknown): string[] {
  const at = (k: string) => (KEY_ORDER.includes(k) ? KEY_ORDER.indexOf(k) : KEY_ORDER.length)
  const text = JSON.stringify(card, (_k, x: unknown) => (isObj(x) ? Object.fromEntries(Object.keys(x).sort((m, n) => at(m) - at(n) || (m < n ? -1 : 1)).map((k) => [k, x[k]])) : x), 2)
  return text.split('\n').map((l) => l.replace(/,$/, ''))
}
// whole = 자르지 않는다: 꾸밈은 적힌 것이 모두 보여야 한다 (docs/security/security-card-style.md CS10). 크기는 칸마다의 한도가 막는다
export function changedLines(before: unknown, after: unknown, whole = false): string[] {
  const [a, b] = [linesOf(before), linesOf(after)]
  const count = (lines: string[]) => lines.reduce((m, l) => m.set(l, (m.get(l) ?? 0) + 1), new Map<string, number>())
  const only = (lines: string[], other: Map<string, number>) => lines.filter((l) => {
    const n = other.get(l) ?? 0
    if (n) other.set(l, n - 1)
    return !n
  })
  const out = [...only(a, count(b)).map((l) => `- ${l.trim()}`), ...only(b, count(a)).map((l) => `+ ${l.trim()}`)]
  if (whole) return out.map(visible)
  const cut = (l: string) => visible(l.length > LINE_MAX ? `${l.slice(0, LINE_MAX)}…` : l)
  return out.length > LINES_MAX ? [...out.slice(0, LINES_MAX).map(cut), `외 ${out.length - LINES_MAX}줄`] : out.map(cut)
}

// 견줄 앞 모습이 없는 새 카드: 페르소나의 홈에서는 바로 보인다. 상황의 홈에서는 이 상황의 것만 읽을 때 바로 보이고, 나머지는 기다린다 (docs/security/security-situations.md SI18 · security-home-live.md HL7)
const NEW_DRAWN = '페르소나의 자료를 읽는 새 카드'
const NOW_OUTSIDE = '이제 이 상황 밖의 자료를 읽음'
// 판정과 같이 "안전한 것의 목록"이다: 여기에 없는 종류 · 칸 · 거름은 새로 생긴 것도 기다린다
const HELD_KEYS = ['kind', 'ref', 'table', 'order', 'filter', 'row', 'show']
const HELD_ROW_KEYS = ['label', 'text', 'meta'] // counts는 없다 — 세는 표를 거름 없이 통째로 읽는다
const HELD_FILTERS = ['situation', 'today', 'week', 'empty', 'yes', 'label'] // keyword는 없다 — 담기지 않은 키워드의 이름도 카드에 보인다
// 바로 보여도 되는 칸 (12-5절 정할 것 8). 상황의 홈은 다른 사람과 함께 보는 화면이라, 혼자 적은 글(메모)과 보이는 페르소나는 사람이 받아들인 뒤에 보인다. 여기에 없는 칸은 새로 생긴 것도 기다린다
const HELD_FIELDS: Record<string, readonly string[]> = {
  'portal.links': ['id', 'url', 'label', 'labelIds', 'fetchedAt', 'createdAt', 'updatedAt'],
  'portal.keywords': ['id', 'term', 'expansion', 'searchWith', 'aliases', 'labelIds', 'createdAt', 'updatedAt'],
}
const within = (o: Obj, keys: readonly string[]) => Object.keys(o).every((k) => o[k] === undefined || keys.includes(k))
// 읽는 자료가 이 상황의 것인가. 무엇을 보이는지는 heldBack이 따로 본다
function staysInside(card: HomeSection, situation: string): boolean {
  const s = card.source as unknown as Obj
  if (s.of !== undefined) return false
  if (s.kind === 'shortcut' || s.kind === 'heading' || s.kind === 'calendar') return true
  if (s.kind === 'document') return s.doc === situation
  if (s.kind === 'file' || s.kind === 'spec' || s.kind === 'external') return !isFileCard(s)
  const filter = list(s.filter)
  return s.kind === 'table' && LENS_TABLES.includes(String(s.table)) && within(s, HELD_KEYS) && (!isObj(s.row) || within(s.row, HELD_ROW_KEYS)) && filter.some((f) => f.is === 'situation') && filter.every((f) => HELD_FILTERS.includes(String(f.is)))
}

// 사람이 받아들인 뒤에 보일 칸
function heldBack(card: HomeSection): string[] {
  const { kind, table = '', row } = card.source
  if (kind !== 'table' || !LENS_TABLES.includes(table)) return []
  return [...new Set(shownOf(row as Obj | undefined).map(String))].filter((k) => !HELD_FIELDS[table]?.includes(k))
}

// 카드 하나의 판정. basis = 견줄 바탕(사본의 카드, 없으면 같은 id의 기본 카드 — HC21), known = 사본에 있나, situation = 상황의 홈이면 그 상황 id
export function judge(basis: HomeSection | undefined, now: HomeSection, known: boolean, baseChanged: boolean, situation?: string): HomeCheck | null {
  const outside = situation !== undefined && !staysInside(now, situation)
  const back = situation === undefined ? [] : heldBack(now)
  const fresh: Change[] = [
    ...(outside ? [{ say: now.source.of === undefined ? NEW_OUTSIDE : NEW_DRAWN, wait: true }] : []),
    ...back.map((k) => ({ say: `${fieldWord(now.source.table, k)} 칸을 보이는 새 카드`, wait: true })),
  ]
  const changes: Change[] = basis ? changesBetween(basis, now, situation !== undefined) : fresh
  // 고친 카드: 앞 모습은 상황 안이었는데 이제 밖을 읽으면, 위에서 안전하다고 본 변화여도 기다린다. 앞 모습이 이미 밖이었으면(받아들인 카드) 다시 묻지 않는다
  if (basis && outside && staysInside(basis, situation) && !changes.some((c) => c.wait)) changes.push({ say: NOW_OUTSIDE, wait: true })
  const waiting = changes.some((c) => c.wait)
  if (known && !changes.length && !baseChanged) return null
  return {
    state: waiting ? 'waiting' : !known ? 'new' : changes.length ? 'changed' : 'same',
    changes: [...changes].sort((a, b) => Number(b.wait) - Number(a.wait)).map((c) => c.say),
    lines: basis && changes.length ? changedLines(basis, now) : [],
    ...(waiting && !basis ? { fresh: true as const } : {}),
    ...(baseChanged ? { baseChanged: true as const } : {}),
  }
}

// ── 꾸밈의 판정 (docs/security/security-card-style.md CS9 · CS11 · 5-2절) ── 자료의 판정과 따로다. before · after는 검사를 지난 꾸밈
// 바로 보이는 것은 둘뿐이다: 모두 뺀 것, 그리고 색 · 그라디언트 · 테두리뿐이고 글이 읽히는 것을 셀 수 있는 것. 나머지는 새로 생긴 칸도 기다린다
export type DressCheck = { wait: boolean; says: string[]; off?: true; gone?: true } // off = 이 판이 그리지 못하는 갈래가 들었다 · gone = 그림 파일이 없거나 받지 못할 것이다
const layersOf = ({ look }: Dress): LookColors[] => (look ? [look, ...(isObj(look.dark) ? [look.dark as LookColors] : [])] : [])
const picturesOf = (d: Dress, kind: 'svg' | 'file'): (LookImage | null)[] => layersOf(d).map(({ image }) => (image && kind in image ? image : null))
const colorsOf = (d: Dress) => [d.look?.dark === 'same', ...layersOf(d).map(({ image, ...rest }) => ({ ...rest, dark: undefined, image: image && 'gradient' in image ? image : undefined }))]
// 이름인지 내용인지만 말한다. 이름은 싣지 않는다 (CS18)
function fileWord(before: Dress, after: Dress): string {
  const was = picturesOf(before, 'file') as (FileImage | null)[]
  const now = picturesOf(after, 'file') as (FileImage | null)[]
  if (now.some((n) => n && !n.stamp)) return NO_PICTURE
  const pairs = now.flatMap((n, i) => (n && canonical(n) !== canonical(was[i]) ? [{ n, w: was[i] }] : []))
  const all = (ok: (w: FileImage, n: FileImage) => boolean) => pairs.length > 0 && pairs.every(({ n, w }) => !!w && ok(w, n))
  if (all((w, n) => w.file === n.file && w.stamp !== n.stamp)) return '그림 파일의 내용이 바뀜 (이름은 그대로다)'
  if (all((w, n) => w.file !== n.file && w.stamp === n.stamp)) return '그림 파일의 이름이 바뀜 (그림은 같다)'
  return all((w, n) => w.file === n.file) ? '그림을 까는 법이 바뀜' : '그림 파일이 바뀜'
}
const NO_PICTURE = '그림 파일이 없거나 받지 못할 파일이다'
// 파일 그림에 지문을 붙인다. 홈의 답에 싣는 꼴은 worn
export const stamp = (d: Dress, print: (i: FileImage) => string): Dress => swapFiles(d, (i) => ({ ...i, stamp: print(i) }))
export function judgeDress(before: Dress, after: Dress, reads: typeof lookReads = lookReads): DressCheck | null {
  if (canonical(before) === canonical(after)) return null
  if (!after.look && !after.css) return { wait: false, says: ['꾸밈을 모두 뺌'] }
  const says: string[] = []
  const say = (of: (d: Dress) => unknown, word: string) => void (canonical(of(before)) !== canonical(of(after)) && says.push(word))
  say((d) => picturesOf(d, 'svg').filter(Boolean), '꾸밈의 그림(SVG)이 바뀜')
  say((d) => picturesOf(d, 'file').filter(Boolean), fileWord(before, after))
  say((d) => d.css ?? null, '손으로 적은 스타일이 바뀜')
  say(colorsOf, '꾸밈의 색이나 테두리가 바뀜')
  const { look, css } = after
  const countable = !css && look !== undefined && within(look as Obj, LOOK_KEYS) && layersOf(after).every(({ image }) => !image || 'gradient' in image)
  return countable && reads(look) === true ? { wait: false, says } : { wait: true, says: countable ? [...says, '글이 잘 읽히는지 셀 수 없거나 읽기 어려움'] : says, ...(undrawnParts(after).length ? { off: true as const } : {}), ...(says.includes(NO_PICTURE) ? { gone: true as const } : {}) }
}

// 자료의 판정에 꾸밈의 판정을 얹는다. isNew = 견줄 앞 모습이 없는 카드 · lines = 꾸밈에서 바뀐 줄
export function withDressCheck(check: HomeCheck | null, dress: DressCheck | null, lines: string[], isNew: boolean): HomeCheck | null {
  if (!dress || (!dress.wait && isNew)) return check // 새 카드의 꾸밈은 바뀐 것이 아니다
  const was: HomeCheck = check ?? { state: 'same', changes: [], lines: [] }
  const all = { ...was, lines: [...was.lines, ...lines] }
  if (!dress.wait) return { ...all, state: was.state === 'same' ? 'changed' : was.state, changes: [...was.changes, ...dress.says] }
  const off = { ...(dress.off && { lookOff: true as const }), ...(dress.gone && { lookGone: true as const }) }
  if (was.state === 'waiting') return { ...all, changes: [...was.changes, ...dress.says], ...off }
  return { ...all, ...off, state: 'waiting', changes: [...dress.says, ...(isNew ? ['아직 확인하지 않은 새 카드'] : []), ...was.changes], lookOnly: true }
}
