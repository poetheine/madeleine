// Cue 선언 (docs/plan/plan-cue-store.md 2-3 · 4절 · 11-1절, 바탕 docs/spec/spec-cue-types.md 5 · 6 · 9절, 이슈 #116 덩이 1)
// Cue는 저장 단위가 아니라 **읽는 꼴**이다 — 키워드 · 링크 · 단축키 · 자리 메모는 각자 자기 표에 살고, 읽을 때 같은 꼴로 모은다 (정한 것 1 (다)).
// Cue를 가리킬 때는 공통 번호 대신 "표 + 번호" 글 `keyword:12` · `link:40` · `shortcut:3` (정한 것 2 (가)).
//
// 순수 파일이다 — DB · 노드 전용 API를 부르지 않고 app-links.ts와 schemas/의 순수 파일만 가져온다. 화면도 @madeleine/db/cue로 가져다 쓴다 (정한 것 14 (가), @madeleine/db/links와 같은 꼴).
// entities/voice-cue(말할 때 움직이는 그림의 "알림 문장 신호")와는 **다른 뜻의 cue**다 (정할 것 13).
import { MY_PERSONA_LIMITS } from '../../../schemas/my-persona-schema.ts'
import { PERSONA_IDS } from '../../../schemas/persona-schema.ts'
import { classifyLink, DEFAULT_APP_LINKS, hasBadChar, type AppAction, type AppId } from './app-links.ts'

// ── 타입 ──

export const CUE_TYPES = ['keyword', 'link', 'app', 'shortcut', 'place-note'] as const
export type CueType = (typeof CUE_TYPES)[number]
// 화면 글 (명세 정한 것 1 — 영문 id와 화면 글 둘). 타입은 색만이 아니라 이 글자로 보인다
export const CUE_TYPE_LABEL: Record<CueType, string> = { keyword: '키워드', link: '링크', app: '앱 바로가기', shortcut: '단축키', 'place-note': '자리 메모' }

// Cue가 사는 표. `link`와 `app`은 같은 portal.links에 산다 — 판정이 가른다
export const CUE_TABLES = ['keyword', 'link', 'shortcut', 'place-note'] as const
export type CueTable = (typeof CUE_TABLES)[number]
export const CUE_TABLE_OF: Record<CueType, CueTable> = { keyword: 'keyword', link: 'link', app: 'link', shortcut: 'shortcut', 'place-note': 'place-note' }

// ── 가리키는 글 (ref) ──

export type CueRef = `${CueTable}:${number}`

// 번호의 끝 = DB의 정수 칸(serial). 넘는 번호로 물으면 DB가 질의를 통째로 거절해, 함께 물은 맞는 번호까지 못 읽는다
export const REF_ID_MAX = 2147483647
// 표 + 번호 → `keyword:12`. 번호는 1 ~ REF_ID_MAX
export function refOf(table: CueTable, id: number): CueRef {
  if (!(CUE_TABLES as readonly string[]).includes(table)) throw new RangeError(`Cue 표가 아니다: ${String(table)}`)
  if (!Number.isInteger(id) || id < 1 || id > REF_ID_MAX) throw new RangeError(`Cue 번호가 아니다: ${String(id)}`)
  return `${table}:${id}`
}

const REF = /^(keyword|link|shortcut|place-note):([1-9][0-9]{0,9})$/
// `keyword:12` → { table, id }. 꼴이 다르면 null (앞뒤 빈칸 · 0으로 시작하는 번호 · 모르는 표 · DB의 끝을 넘는 번호도 null)
export function parseRef(s: unknown): { table: CueTable; id: number } | null {
  if (typeof s !== 'string') return null
  const m = REF.exec(s)
  if (!m) return null
  const id = Number(m[2])
  if (id > REF_ID_MAX) return null
  return { table: m[1] as CueTable, id }
}

// ── 꼴 ──

// 공통 칸 (명세 5절 · 기획안 4-2절). id 대신 ref. 때는 ISO 글
export type CueBase = {
  ref: CueRef
  type: CueType
  name: string // 보이는 이름. 비면 타입이 만든다 (링크: 호스트 · 파일 끝 조각)
  note: string
  labelIds: number[]
  lens: string[] // 비면 모든 페르소나
  createdAt: string
  updatedAt: string
  deletedAt: string | null
}

export type KeywordCue = CueBase & { type: 'keyword'; terms: string[] } // 첫 판은 낱말 하나 (둘 이상은 다음 덩이 — 정한 것 15)
// url = 저장된 주소 글(보이기용) · href = 판정(classifyLink)이 다시 짠 주소 — 열 때는 늘 href (security-cue-store.md C9, LinkBoard와 같은 꼴)
export type LinkCue = CueBase & { type: 'link'; url: string; href: string } // http · https
export type AppCue = CueBase & { type: 'app'; app: AppId; action: AppAction; href: string; place: string } // 다시 짠 주소만
export type ShortcutCue = CueBase & { type: 'shortcut'; app: string; keys: string[]; os: ShortcutOs }
export type PlaceNoteCue = CueBase & { type: 'place-note'; what: string; where: string }
export type Cue = KeywordCue | LinkCue | AppCue | ShortcutCue | PlaceNoteCue

// ── 줄 → Cue ──

// 줄의 때 칸: DB(drizzle)는 Date, 화면이 받은 JSON은 글
type When = Date | string
type Common = { id: number; labelIds?: readonly number[] | null; createdAt: When; deletedAt?: When | null }

export type KeywordRow = Common & { term: string; note?: string | null; lens?: readonly string[] | null; updatedAt: When }
// note · lens · updatedAt은 링크 표에 아직 없다 (덩이 2에서 더함 — 정한 것 4). 없으면 빈 글 · 빈 목록 · 만든 때
export type LinkRow = Common & { url: string; label?: string | null; note?: string | null; lens?: readonly string[] | null; updatedAt?: When | null }
export type ShortcutRow = Common & { app: string; keys: readonly string[]; os?: string | null; action: string; note?: string | null; lens?: readonly string[] | null; updatedAt: When }
export type PlaceNoteRow = Common & { what: string; where: string; note?: string | null; lens?: readonly string[] | null; updatedAt: When }

export type CueSource =
  | { table: 'keyword'; row: KeywordRow }
  | { table: 'link'; row: LinkRow; enabled?: ReadonlySet<string> } // enabled = 켜 둔 앱 링크 (classifyLink와 같음)
  | { table: 'shortcut'; row: ShortcutRow }
  | { table: 'place-note'; row: PlaceNoteRow }

const iso = (w: When): string => (w instanceof Date ? w.toISOString() : w)

function baseOf(table: CueTable, row: Common & { note?: string | null; lens?: readonly string[] | null; updatedAt?: When | null }, name: string) {
  return {
    ref: refOf(table, row.id),
    name,
    note: row.note ?? '',
    labelIds: [...(row.labelIds ?? [])],
    lens: [...(row.lens ?? [])],
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt ?? row.createdAt),
    deletedAt: row.deletedAt == null ? null : iso(row.deletedAt),
  }
}

// 웹 주소의 호스트 (www. 뺌 — 링크 화면 hostOf와 같은 규칙). 읽을 수 없으면 주소 그대로
function hostName(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, '') || url
  } catch {
    return url
  }
}

// 줄 하나를 Cue로. 링크는 지금 판정(@madeleine/db/links)으로 `link` / `app`을 붙이고, **막힌 링크는 null** (Cue로 내지 않음 — 지금 찾기와 같음)
export function toCue(src: CueSource): Cue | null {
  switch (src.table) {
    case 'keyword': {
      const r = src.row
      return { ...baseOf('keyword', r, r.term), type: 'keyword', terms: [r.term] }
    }
    case 'link': {
      const r = src.row
      const v = classifyLink(r.url, src.enabled ?? DEFAULT_APP_LINKS)
      const label = (r.label ?? '').trim()
      if (v.kind === 'blocked') return null
      if (v.kind === 'app') {
        return { ...baseOf('link', r, label || v.name || v.appName), type: 'app', app: v.app, action: v.action, href: v.href, place: v.place }
      }
      return { ...baseOf('link', r, label || hostName(v.href)), type: 'link', url: r.url, href: v.href }
    }
    case 'shortcut': {
      const r = src.row
      return { ...baseOf('shortcut', r, r.action), type: 'shortcut', app: r.app, keys: [...r.keys], os: parseShortcutOs(r.os) ?? DEFAULT_SHORTCUT_OS }
    }
    case 'place-note': {
      const r = src.row
      return { ...baseOf('place-note', r, r.what), type: 'place-note', what: r.what, where: r.where }
    }
  }
}

// ── 길이 (기획안 "이렇게 둔다" — 서버 규칙 상수) ──

export const SHORTCUT_APP_MAX = 50 // 단축키의 앱 이름
export const CUE_NAME_MAX = 200 // 단축키의 할 일(action) · 자리 메모의 무엇(what)
export const PLACE_WHERE_MAX = 500 // 자리 메모의 어디(where)
export const SHORTCUT_PRESS_MAX = 40 // 키 한 누름의 글 길이 (다듬기 전, 앞뒤 빈칸을 뺀 글)
export const SHORTCUT_PRESSES_MAX = 4 // 이어 누름 수
export const CUE_NOTE_MAX = 500 // 단축키 · 자리 메모의 메모(note) — 기획안에 없어 구현이 고름 (어디와 같게)
// 길이는 코드 포인트로 센다 (security-cue-store.md C13 — DB의 char_length와 같은 셈)
export const cpLength = (s: string) => [...s].length

// ── Cue 새 칸의 글자 검사 (security-cue-store.md C12 · N5 (가)) ──
// hasBadChar(app-links.ts — 앱 링크 판정이 함께 쓰므로 넓히지 않는다)가 모르는 보이지 않는 글자 · 꼴 고름 글자를 Cue 새 칸에서만 더 거른다.
// 범위는 숫자로 적는다 (파일 안에 보이지 않는 글자를 두지 않게): 소프트 하이픈 · 결합 문자 무시(CGJ) · 아랍 글자 표시 · 한글 채움 문자 넷(초성 · 중성 · 호환 · 반각) ·
// 몽골 꼴 고름 · 꼴 고름(VS1-16) · 주석 글자(interlinear annotation) · 태그 글자 · 꼴 고름 보충(VS17-256)
const CUE_EXTRA_BAD: readonly (readonly [number, number])[] = [
  [0x00ad, 0x00ad],
  [0x034f, 0x034f],
  [0x061c, 0x061c],
  [0x115f, 0x1160],
  [0x180b, 0x180f],
  [0x3164, 0x3164],
  [0xfe00, 0xfe0f],
  [0xffa0, 0xffa0],
  [0xfff9, 0xfffb],
  [0xe0000, 0xe007f],
  [0xe0100, 0xe01ef],
]
export function hasCueBadChar(s: string): boolean {
  if (hasBadChar(s)) return true
  for (const ch of s) {
    const c = ch.codePointAt(0) ?? 0
    if (CUE_EXTRA_BAD.some(([a, b]) => c >= a && c <= b)) return true
  }
  return false
}

export type TextResult = { ok: true; text: string } | { ok: false; reason: string }

// 렌즈(보이는 페르소나 id 목록) 다듬기 — Cue 새 표 · 링크의 새 lens 칸. 페르소나 id 꼴(영문 소문자 · 숫자 · -, 32자까지)만, 겹침 빼고 적은 차례. 있을 수 있는 페르소나의 수까지 — 앱에 든 것 + 만들 수 있는 것 (지운 것까지 센 수라 모두 골라도 넘지 않는다).
// 비면 모든 페르소나 (보기 거르기이지 숨김이 아니다 — C10)
export const LENS_MAX = PERSONA_IDS.length + MY_PERSONA_LIMITS.files
const PERSONA_ID = /^[a-z][a-z0-9-]{0,31}$/
export function cleanLens(raw: unknown): { ok: true; lens: string[] } | { ok: false; reason: string } {
  const list = raw === undefined || raw === null || raw === '' ? [] : raw
  if (!Array.isArray(list)) return { ok: false, reason: 'lens는 페르소나 id 목록이어야 한다' }
  const out: string[] = []
  for (const v of list) {
    if (typeof v !== 'string' || !PERSONA_ID.test(v)) return { ok: false, reason: 'lens는 페르소나 id(영문 소문자 · 숫자 · -) 목록' }
    if (!out.includes(v)) out.push(v)
  }
  if (out.length > LENS_MAX) return { ok: false, reason: `lens는 ${LENS_MAX}개까지` }
  return { ok: true, lens: out }
}

// Cue 새 칸 하나 다듬기: 글자 검사 → 앞뒤 빈칸 지움 → 비었나 → 길이(코드 포인트).
// multiline = 줄바꿈 `\n`만 더 받는다 (`\r\n`은 `\n`으로 바꾼 뒤 · 홀로 선 `\r`은 거절). 한 줄 칸(app · action · what)은 줄바꿈도 거절.
// 까닭 글에는 받은 값을 넣지 않는다 (C14 — 칸 이름과 상한만). required가 아니면 빈 글을 돌려준다
export function cleanCueText(raw: unknown, label: string, max: number, opts: { multiline?: boolean; required?: boolean } = {}): TextResult {
  if (raw === undefined || raw === null) raw = ''
  if (typeof raw !== 'string') return { ok: false, reason: `${label}는 글이어야 한다` }
  const s = opts.multiline ? raw.replace(/\r\n/g, '\n') : raw
  const probe = opts.multiline ? s.replace(/\n/g, '') : s
  if (hasCueBadChar(probe)) return { ok: false, reason: `${label}에 받지 않는 글자가 있다 (보이지 않는 글자 · 제어 글자${opts.multiline ? '' : ' · 줄바꿈'})` }
  const text = s.trim()
  if (!text && opts.required) return { ok: false, reason: `${label}는 비울 수 없다` }
  if (cpLength(text) > max) return { ok: false, reason: `${label}는 ${max}자까지` }
  return { ok: true, text }
}

// ── 운영체제 (정한 것 7) ──

export const SHORTCUT_OSES = ['mac', 'windows', 'any'] as const
export type ShortcutOs = (typeof SHORTCUT_OSES)[number]
export const DEFAULT_SHORTCUT_OS: ShortcutOs = 'mac'
export const SHORTCUT_OS_LABEL: Record<ShortcutOs, string> = { mac: 'macOS', windows: 'Windows', any: '모두' }

// 비었거나 없으면 기본 `mac`, 목록 밖이면 null (서버가 400으로). 대소문자 · 다른 이름은 받지 않는다
export function parseShortcutOs(v: unknown): ShortcutOs | null {
  if (v === undefined || v === null || v === '') return DEFAULT_SHORTCUT_OS
  return typeof v === 'string' && (SHORTCUT_OSES as readonly string[]).includes(v) ? (v as ShortcutOs) : null
}

// ── 단축키 키 다듬기 (정한 것 6 — 누름마다 한 칸, 글쇠 이름 · 차례를 다듬어 저장) ──

// 꾸밈 글쇠: 정해진 이름과 차례 (Ctrl · Alt · Shift · 넷째 자리). 맥 기호 차례(⌃ ⌥ ⇧ ⌘)와 같다
// 넷째 자리(메타 글쇠)의 이름은 운영체제를 따른다 (기획안 11-2 — 덩이 2에서 고침): `windows`는 `Win`, `mac` · `any`는 `Cmd`.
// 윈도에서 주 글쇠는 Ctrl이고 Win은 따로인 글쇠라, Win을 Cmd로 적으면 틀린 단축키가 보인다
export const MODIFIERS = ['Ctrl', 'Alt', 'Shift', 'Cmd'] as const
export type Modifier = (typeof MODIFIERS)[number] | 'Win'
type Slot = 'Ctrl' | 'Alt' | 'Shift' | 'Meta'
const SLOTS: readonly Slot[] = ['Ctrl', 'Alt', 'Shift', 'Meta']
export const metaKeyName = (os: ShortcutOs): 'Cmd' | 'Win' => (os === 'windows' ? 'Win' : 'Cmd')
const slotName = (slot: Slot, os: ShortcutOs): Modifier => (slot === 'Meta' ? metaKeyName(os) : slot)
// 받는 다른 이름 (소문자로 견줌). cmd · command · meta · super · win · windows는 넷째 자리 하나로 모은다
const MODIFIER_ALIAS: Record<string, Slot> = {
  ctrl: 'Ctrl', control: 'Ctrl', ctl: 'Ctrl', '⌃': 'Ctrl',
  alt: 'Alt', option: 'Alt', opt: 'Alt', '⌥': 'Alt',
  shift: 'Shift', '⇧': 'Shift',
  cmd: 'Meta', command: 'Meta', meta: 'Meta', super: 'Meta', win: 'Meta', windows: 'Meta', '⌘': 'Meta',
}
// 이름 있는 글쇠 (소문자로 견줌 → 정해진 이름). 이 밖의 여러 글자 이름은 거절한다 (같은 단축키 막기가 흔들리지 않게)
const NAMED_KEY: Record<string, string> = {
  enter: 'Enter', return: 'Enter', '↩': 'Enter',
  esc: 'Esc', escape: 'Esc', '⎋': 'Esc',
  tab: 'Tab', '⇥': 'Tab',
  space: 'Space', spacebar: 'Space', '␣': 'Space',
  backspace: 'Backspace', '⌫': 'Backspace',
  delete: 'Delete', del: 'Delete', '⌦': 'Delete',
  up: 'Up', arrowup: 'Up', '↑': 'Up',
  down: 'Down', arrowdown: 'Down', '↓': 'Down',
  left: 'Left', arrowleft: 'Left', '←': 'Left',
  right: 'Right', arrowright: 'Right', '→': 'Right',
  home: 'Home', end: 'End',
  pageup: 'PageUp', pgup: 'PageUp', pagedown: 'PageDown', pgdn: 'PageDown',
  plus: '+',
}
const F_KEY = /^f([1-9]|1[0-9]|2[0-4])$/i
// 맥 기호 (화면 그리기용)
const MAC_SYMBOL: Record<string, string> = {
  Ctrl: '⌃', Alt: '⌥', Shift: '⇧', Cmd: '⌘',
  Enter: '↩', Esc: '⎋', Tab: '⇥', Backspace: '⌫', Delete: '⌦',
  Up: '↑', Down: '↓', Left: '←', Right: '→', PageUp: '⇞', PageDown: '⇟', Home: '↖', End: '↘',
}

export type KeysResult = { ok: true; keys: string[] } | { ok: false; reason: string }
type PressResult = { ok: true; press: string } | { ok: false; reason: string }

// 글쇠 하나의 정해진 이름. 모르는 이름이면 null
function keyName(raw: string): string | null {
  const low = raw.toLowerCase()
  if (NAMED_KEY[low]) return NAMED_KEY[low]
  if (F_KEY.test(raw)) return raw.toUpperCase()
  // 글자 하나는 인쇄 가능한 ASCII(`!` ~ `~`)만 (security-cue-store.md C11 · N4 (가)): 영문은 대문자로, 숫자 · 기호는 그대로.
  // 키릴 `К` · 한글 채움 문자 · 태그 글자처럼 눈에 같거나 안 보이는 글자로 같은 단축키 막기(409)를 비켜 가지 못하게. 그 밖의 글쇠는 위 이름 목록에 더해서 받는다
  if (/^[!-~]$/.test(raw)) return raw.toUpperCase()
  return null
}

// 누름 하나를 다듬는다: "cmd+shift+p" · "⌘⇧P" · "Cmd + Shift + P" → 정해진 이름 · 차례 "Shift+Cmd+P".
// 차례는 Ctrl · Alt · Shift · Cmd(윈도는 Win) 다음에 글쇠 하나. 글쇠는 꼭 하나 (꾸밈 글쇠만 · 글쇠 둘은 거절). 같은 꾸밈 글쇠가 두 번이면 하나로.
// 거절 차례 (C11): 보이지 않는 글자(hasBadChar + Cue 덧 목록) → 길이(코드 포인트) → NFKC → 조각 → 글쇠 이름
export function normalizePress(raw: string, os: ShortcutOs = DEFAULT_SHORTCUT_OS): PressResult {
  if (typeof raw !== 'string') return { ok: false, reason: '키는 글이어야 한다' }
  if (hasCueBadChar(raw.replace(/^ +| +$/g, ''))) return { ok: false, reason: '키에 받지 않는 글자가 있다 (보이지 않는 글자 · 제어 글자)' }
  const s = raw.trim()
  if (!s) return { ok: false, reason: '키는 비울 수 없다' }
  if (cpLength(s) > SHORTCUT_PRESS_MAX) return { ok: false, reason: `키 한 누름은 ${SHORTCUT_PRESS_MAX}자까지` }
  const t = s.normalize('NFKC')
  // 조각 나누기: `+`로 잇되, 맨 끝 `+`(빈 조각 뒤)는 + 글쇠. 맥 기호 꾸밈 글쇠는 붙여 써도 떼어 낸다 (⌘⇧P)
  const pieces: string[] = []
  const parts = t.split('+').map((p) => p.trim())
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]
    if (p === '') {
      // "Cmd++" → 끝의 빈 조각 둘 = + 글쇠 하나. 홑 "+"도 같음. 그 밖의 빈 조각("Cmd++Shift" · "+P")은 꼴이 틀림
      if (i === parts.length - 2 && parts[i + 1] === '' && (i > 0 || parts.length === 2)) {
        pieces.push('+')
        break
      }
      return { ok: false, reason: '키 꼴이 아니다 (글쇠를 +로 잇는다 — 예: Cmd+Shift+P)' }
    }
    let rest = p
    while (rest.length > 1 && /^[⌃⌥⇧⌘]/.test(rest)) {
      pieces.push(rest[0])
      rest = rest.slice(1).trim()
    }
    pieces.push(rest)
  }
  const mods = new Set<Slot>()
  let main: string | null = null
  for (const p of pieces) {
    const mod = MODIFIER_ALIAS[p.toLowerCase()]
    if (mod) {
      mods.add(mod)
      continue
    }
    const name = keyName(p)
    if (!name) return { ok: false, reason: `모르는 글쇠 이름 (${[...p].slice(0, 20).join('')})` }
    if (main !== null) return { ok: false, reason: `한 누름에 글쇠는 하나 (꾸밈 글쇠 Ctrl · Alt · Shift · ${metaKeyName(os)} 말고)` }
    main = name
  }
  if (main === null) return { ok: false, reason: '꾸밈 글쇠만으로는 단축키가 아니다 (글쇠 하나를 더한다)' }
  return { ok: true, press: [...SLOTS.filter((m) => mods.has(m)).map((m) => slotName(m, os)), main].join('+') }
}

// 누름 차례 전체를 다듬는다. 한 누름이 한 칸 (["Cmd+K", "Cmd+S"]는 두 번 이어 누름). 빈 목록 · 4번 넘음 · 한 칸이라도 틀리면 거절.
// os는 넷째 꾸밈 글쇠의 이름만 가른다 (windows → Win)
export function normalizeKeys(raw: unknown, os: ShortcutOs = DEFAULT_SHORTCUT_OS): KeysResult {
  if (!Array.isArray(raw)) return { ok: false, reason: '키는 누름마다 한 칸인 목록이어야 한다' }
  if (raw.length === 0) return { ok: false, reason: '키는 비울 수 없다' }
  if (raw.length > SHORTCUT_PRESSES_MAX) return { ok: false, reason: `이어 누름은 ${SHORTCUT_PRESSES_MAX}번까지` }
  const keys: string[] = []
  for (const [i, k] of raw.entries()) {
    const r = normalizePress(k as string, os)
    if (!r.ok) return { ok: false, reason: raw.length > 1 ? `${i + 1}번째 누름: ${r.reason}` : r.reason }
    keys.push(r.press)
  }
  return { ok: true, keys }
}

// 다듬은 누름 하나를 맥 기호로: "Shift+Cmd+P" → "⇧⌘P". 다듬지 않은 글이 오면 다듬어 보고, 안 되면 그대로 돌려준다
export function macSymbols(press: string): string {
  const r = normalizePress(press)
  if (!r.ok) return press
  const parts = r.press === '+' ? ['+'] : r.press.endsWith('++') ? [...r.press.slice(0, -2).split('+'), '+'] : r.press.split('+')
  return parts.map((p) => MAC_SYMBOL[p] ?? p).join('')
}

// 누름 차례를 맥 기호로 (한 칸에 한 누름)
export const keysAsMacSymbols = (keys: readonly string[]): string[] => keys.map(macSymbols)

// 화면에 보일 누름 글 (11-2 — 운영체제에 따라 보이는 이름을 가름): mac은 맥 기호(⇧⌘P), windows · any는 저장 글 그대로(Ctrl+Shift+P · Win+E)
export const keysForOs = (keys: readonly string[], os: ShortcutOs): string[] => (os === 'mac' ? keysAsMacSymbols(keys) : [...keys])

// ── 렌즈 판정 (정한 것 4 (가) · security-cue-store.md C10) ──
// 화면의 scopeTo(entities/keyword/model/find.ts)와 서버의 GET /api/cues가 이 두 함수를 같이 쓴다 — 같은 답이 나오게.
// 렌즈는 보기 거르기다 (다른 페르소나에서 고르면 보인다 — 숨김이 아니다)

// 키워드 · 단축키 · 자리 메모: lens가 비면 모든 페르소나, 있으면 든 페르소나만
export const lensShows = (lens: readonly string[] | null | undefined, persona: string): boolean => !lens || lens.length === 0 || lens.includes(persona)

// 링크가 어느 키워드에 붙었나: none = 아무 키워드에도 안 붙음 · shown = 붙은 키워드 가운데 이 페르소나에 보이는 것이 있음 ·
// hidden = 붙었지만 보이는 키워드가 없음 (다른 페르소나의 키워드 · 휴지통의 키워드에만)
export type LinkAttach = 'none' | 'shown' | 'hidden'
// 링크: 자기 lens가 채워져 있으면 그것만 본다(붙은 키워드와 상관없이). 비면 지금 규칙 — 안 붙었으면 모두, 붙었으면 보이는 키워드가 있을 때만
export function linkShows(lens: readonly string[] | null | undefined, persona: string, attached: LinkAttach): boolean {
  if (lens && lens.length > 0) return lens.includes(persona)
  return attached !== 'hidden'
}

// ── GET /api/cues 물음 (security-cue-store.md C8 · C14) ──

export type CueQuery = { types: CueType[] | null; persona: string | null; labels: number[] }
export const CUE_QUERY_LABELS_MAX = 20
// 페르소나 id 꼴 (cleanLens와 같은 규칙). 페르소나 목록은 화면 코드에만 있어 서버는 꼴로 본다 — 모르는 id는 어느 lens에도 없으니 빈 lens 줄만 나온다
const QUERY_PERSONA = PERSONA_ID
const POSITIVE_INT = /^[1-9][0-9]{0,8}$/

// 물음 값 → CueQuery. 값은 쉼표로 잇거나(type=keyword,link) 되풀이해(type=keyword&type=link) 보낸다. 빈 값은 없는 것과 같다.
// 틀리면 까닭 한 줄 (받은 값을 되풀이하지 않는다 — C14)
export function parseCueQuery(raw: { type?: readonly string[]; persona?: readonly string[]; labels?: readonly string[] }): { ok: true; query: CueQuery } | { ok: false; reason: string } {
  const split = (vs: readonly string[] | undefined) => (vs ?? []).flatMap((v) => v.split(',')).map((v) => v.trim()).filter(Boolean)
  const types = split(raw.type)
  if (types.length > CUE_TYPES.length * 2) return { ok: false, reason: 'type이 너무 많다' }
  for (const t of types) if (!(CUE_TYPES as readonly string[]).includes(t)) return { ok: false, reason: `type은 ${CUE_TYPES.join(' · ')} 가운데` }
  const personas = split(raw.persona)
  if (personas.length > 1) return { ok: false, reason: 'persona는 하나만' }
  if (personas.length === 1 && !QUERY_PERSONA.test(personas[0])) return { ok: false, reason: 'persona는 페르소나 id(영문 소문자 · 숫자 · -, 32자까지)' }
  const labelsRaw = split(raw.labels)
  if (labelsRaw.length > CUE_QUERY_LABELS_MAX) return { ok: false, reason: `labels는 ${CUE_QUERY_LABELS_MAX}개까지` }
  const labels: number[] = []
  for (const l of labelsRaw) {
    if (!POSITIVE_INT.test(l)) return { ok: false, reason: 'labels는 1 이상의 정수 목록' }
    const n = Number(l)
    if (!labels.includes(n)) labels.push(n)
  }
  return { ok: true, query: { types: types.length ? [...new Set(types)] as CueType[] : null, persona: personas[0] ?? null, labels } }
}

// ── 읽은 줄 → 거른 Cue 목록 (GET /api/cues의 순수한 몸 — packages/db/src/cues.ts가 DB에서 읽어 넘긴다) ──

export type CueTables = {
  keywords: readonly KeywordRow[] // 휴지통 아닌 줄
  links: readonly LinkRow[] // 휴지통 아닌 줄
  keywordLinks: readonly { keywordId: number; linkId: number }[]
  shortcuts: readonly ShortcutRow[] // 휴지통 아닌 줄 (표가 없으면 빈 것)
  placeNotes: readonly PlaceNoteRow[] // 휴지통 아닌 줄 (표가 없으면 빈 것)
  enabled?: ReadonlySet<string> // 켜 둔 앱 링크 (classifyLink와 같음)
}

// 지운 줄 빼기 → Cue로(막힌 링크 빠짐) → 렌즈(persona가 있을 때, scopeTo와 같은 규칙) → 타입 → 레이블(모두 가진 줄) → 고친 때 최근 것부터 (같으면 ref)
export function gatherCues(t: CueTables, q: CueQuery): Cue[] {
  const live = <R extends { deletedAt?: When | null }>(rows: readonly R[]) => rows.filter((r) => r.deletedAt == null)
  const keywords = live(t.keywords)
  // 링크가 붙은 키워드 · 이 페르소나에 보이는 키워드 (렌즈는 타입 거르기와 상관없이 모든 키워드로 판정)
  const visibleKeyword = new Set(keywords.filter((k) => q.persona === null || lensShows(k.lens, q.persona)).map((k) => k.id))
  const attachedTo = new Map<number, number[]>()
  for (const kl of t.keywordLinks) attachedTo.set(kl.linkId, [...(attachedTo.get(kl.linkId) ?? []), kl.keywordId])
  const attachOf = (linkId: number): LinkAttach => {
    const on = attachedTo.get(linkId)
    if (!on) return 'none'
    return on.some((id) => visibleKeyword.has(id)) ? 'shown' : 'hidden'
  }
  const out: Cue[] = []
  const push = (c: Cue | null) => {
    if (c) out.push(c)
  }
  for (const r of keywords) if (q.persona === null || lensShows(r.lens, q.persona)) push(toCue({ table: 'keyword', row: r }))
  for (const r of live(t.links)) if (q.persona === null || linkShows(r.lens, q.persona, attachOf(r.id))) push(toCue({ table: 'link', row: r, enabled: t.enabled }))
  for (const r of live(t.shortcuts)) if (q.persona === null || lensShows(r.lens, q.persona)) push(toCue({ table: 'shortcut', row: r }))
  for (const r of live(t.placeNotes)) if (q.persona === null || lensShows(r.lens, q.persona)) push(toCue({ table: 'place-note', row: r }))
  return out
    .filter((c) => q.types === null || q.types.includes(c.type))
    .filter((c) => q.labels.every((id) => c.labelIds.includes(id)))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || (a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0))
}
