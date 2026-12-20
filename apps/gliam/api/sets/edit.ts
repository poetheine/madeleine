// 세트 카드 노트 고치기 (이슈 #85 걸음 3, docs/plan/plan-character-set.md 6절 · 11-4절). 모델 없음.
// 노트 하나의 YAML 앞머리 칸만 바꾼다 — 본문은 그대로 (사실 노트의 글 = 본문 첫 문단만 따로, 앞머리에 text 칸이 있으면 그 칸).
// 겹침 규칙 (11-4): 화면이 읽은 때의 고친 때(mtimeMs) · 크기를 함께 받고, 지금 파일이 다르면(Obsidian 등에서 고쳐짐) 409 — 덮어쓰지 않는다.
// 앞머리 다시 쓰기: 줄 단위로 칸(key 줄 + 그 아래 목록 · 들여쓴 줄)을 가르고, 바꿀 칸의 줄만 바꾼다.
//   - 모르는 칸 · 칸 순서 · 따로 선 주석 줄 · 빈 줄은 그대로. 값이 같은 칸은 손대지 않는다 (따옴표 · 꼴까지 그대로)
//   - 있던 칸은 그 꼴을 따른다: 한 줄 목록 [a, b]은 한 줄로, 블록 목록(줄마다 - a, Obsidian 속성 창이 쓰는 꼴)은 블록으로, 들여쓰기도 그대로
//   - 새 칸은 같은 갈래 칸 바로 뒤에 (look@4는 look 뒤, x_src는 x 뒤), 목록은 블록 꼴(Obsidian과 같음)
//   - 바꾼 목록 칸에서도 그대로 남은 값은 적힌 글자 그대로 (따옴표 · 블록 목록 줄의 줄 끝 주석까지). 새 값만 새로 적는다 — 한 줄 목록에 못 넣을 글은 큰따옴표로
//   - 잃는 것: 바꾼 한 줄 칸의 줄 끝 주석(값 # 메모) · 뺀 목록 값의 줄 · 바꾼 목록 사이에 낀 주석 줄. 바꾸지 않은 칸은 잃지 않는다
//   - 가리킴 칸 (refRule — 자료 *_src · src, 장면 present · place, 사실 about · knowers): 화면은 id를 보낸다. 노트에 적힌 꼴을 지키고, 새로 쓰는 것은 Obsidian에서도 이어지는 꼴로 (#85):
//       노트에 적혀 있던 가리킴(같은 id로 풀리는 것)은 적힌 꼴 그대로 — [[노트]] · [[노트|이름]] · id · 이름 무엇이든
//       새로 고른 가리킴은 [[노트 파일 이름]] (같은 파일 이름이 볼트에 둘이면 [[폴더/노트]], read.ts refs.link)
//       knowers는 적힌 인물 쪽 꼴 + @장면: 장면만 바뀌면 "[[한서하]]@4", 새로 고르면 "[[한서하]]@3" (YAML 큰따옴표)
//       풀지 못한 가리킴(볼트에 없는 노트 등 — 화면에 안 보여 화면이 보내지 못함)은 원래 글자 그대로 그 자리에 남기고 응답 warnings에 한 줄
//   - 다 쓴 글을 읽는 쪽(read.ts parseNote)으로 다시 읽어, 바꾼 칸만 바뀌고 나머지 칸 · 본문이 그대로인지 본 뒤에만 쓴다 (아니면 400, 쓰지 않음)
// 막이 (걸음 2와 같음): 원고 자리 · 볼트 밖 · 링크 · 점 이름 · 크기 상한 · 원자적 바꿔 쓰기(점 이름 임시 파일 → fsync → rename) · 쓰기 스위치(../switch.ts · ../sets.ts)
// 고칠 수 있는 노트: 인물 · 장소 · 장면 · 자료 · 사실. 세트 노트 · 인터뷰 노트는 고치지 않는다
import { randomBytes } from 'node:crypto'
import { closeSync, fsyncSync, lstatSync, openSync, readFileSync, realpathSync, renameSync, unlinkSync, writeSync } from 'node:fs'
import { dirname, join, sep } from 'node:path'
import { guardOf, MAX_BYTES, MAX_DEPTH, readSetFolder, REFUSED_REASON } from './folder.ts'
import { cleanText, WriteError } from './interview.ts'
import { buildSet, firstParagraph, inlineTokens, ITEM_LINE, KEY_LINE, kindOf, parseNote, scalar, type FmValue, type Kind, type RefIndex, type RefKind } from './read.ts'
import type { FieldValue, NotePatched, NotePatchRequest } from './types.ts'

// 바이트 순서 표시 — 소스에 날 글자로 두지 않는다 (보이지 않는 글자가 소스에 들어가 API가 멈춘 일이 있다)
const BOM = String.fromCharCode(0xfeff)
export const MAX_FIELDS = 200
export const MAX_VALUE = 4_000 // 글자
export const MAX_ITEMS = 200
export const MAX_ITEM = 1_000 // 글자
export const MAX_PATH = 400
export const CONFLICT_REASON = '다른 곳에서 고쳐짐 — 화면이 읽은 뒤 노트가 바뀌어 덮어쓰지 않았다. 다시 읽은 뒤 저장한다'
export const INTERVIEW_REASON = '인터뷰 노트는 화면에서 고치지 않는다 (핫시팅 기록은 새 노트로만 쓴다)'
export const NOT_CARD_REASON = '세트 카드(인물 · 장소 · 장면 · 자료 · 사실) 노트만 고친다'
export const UNSAFE_REASON = 'Frontmatter를 안전하게 다시 쓸 수 없어 쓰지 않았다'

// ── 칸 규칙 ──
const AT = '(?:@\\d{1,6})?'
const REL_NAME = '[^@:#\\s\'"\\[\\]{}][^@:#\'"\\[\\]{}]{0,60}'
const ALLOWED: Partial<Record<Kind, RegExp[]>> = {
  character: [/^(?:name|aliases|role)$/, /^(?:age|voice|habit|mes_example)(?:_src)?$/, new RegExp(`^(?:look|goal|fear)${AT}(?:_src)?$`), new RegExp(`^rel\\.${REL_NAME}${AT}(?:_src)?$`)],
  place: [/^name$/, /^(?:look|sound)(?:_src)?$/],
  scene: [/^(?:title|when|place|present)$/],
  source: [/^(?:title|kind|where)$/],
  fact: [/^(?:knowers|since|src|about)$/],
}
// 목록 칸 (나머지는 글 한 줄)
export const isListKey = (key: string) => /_src$/.test(key) || ['aliases', 'mes_example', 'present', 'knowers', 'src', 'about'].includes(key)
const SOURCE_KINDS = new Set(['book', 'photo', 'field', 'oral', 'invented', '책', '사진', '답사', '구술', '지어냄'])

export function allowedKey(kind: Kind, key: string): boolean {
  if (key !== key.trim() || key.length > 80) return false
  return (ALLOWED[kind] ?? []).some((re) => re.test(key))
}

// ── 요청 고르기 (순수) ──
export function parseNotePatch(raw: unknown): NotePatchRequest {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new WriteError(400, '본문은 { path, base, fields, text? } JSON')
  const r = raw as Record<string, unknown>
  const path = typeof r.path === 'string' ? r.path.normalize('NFC') : ''
  if (!path || path.length > MAX_PATH) throw new WriteError(400, 'path(볼트 안 상대 경로)가 없다')
  const b = r.base as Record<string, unknown> | undefined
  const mtimeMs = b?.mtimeMs
  const size = b?.size
  if (typeof mtimeMs !== 'number' || !Number.isFinite(mtimeMs) || typeof size !== 'number' || !Number.isInteger(size) || size < 0)
    throw new WriteError(400, 'base는 { mtimeMs, size } — 화면이 읽은 때의 고친 때 · 크기')
  const f = r.fields ?? {}
  if (!f || typeof f !== 'object' || Array.isArray(f)) throw new WriteError(400, 'fields는 { 칸: 값 } 모음')
  const entries = Object.entries(f as Record<string, unknown>)
  if (entries.length > MAX_FIELDS) throw new WriteError(413, `칸은 한 번에 ${MAX_FIELDS}개까지`)
  const fields: Record<string, FieldValue> = {}
  for (const [rawKey, v] of entries) {
    const key = rawKey.normalize('NFC')
    if (v === null) fields[key] = null
    else if (typeof v === 'string') {
      if (isListKey(key)) throw new WriteError(400, `${key}: 목록 칸이다`)
      const s = cleanText(v)
      if (s.length > MAX_VALUE) throw new WriteError(413, `${key}: ${MAX_VALUE}자까지`)
      fields[key] = s
    } else if (Array.isArray(v)) {
      if (!isListKey(key)) throw new WriteError(400, `${key}: 글 한 줄 칸이다`)
      if (v.length > MAX_ITEMS) throw new WriteError(413, `${key}: ${MAX_ITEMS}개까지`)
      const items: string[] = []
      for (const x of v) {
        if (typeof x !== 'string') throw new WriteError(400, `${key}: 목록 값은 글`)
        const s = cleanText(x).replace(/\s*\n\s*/g, ' ')
        if (s.length > MAX_ITEM) throw new WriteError(413, `${key}: 한 값은 ${MAX_ITEM}자까지`)
        if (s) items.push(s)
      }
      fields[key] = items
    } else throw new WriteError(400, `${key}: 값은 글 · 글 목록 · null`)
  }
  if (typeof fields.since === 'string' && !/^\d{1,6}$/.test(fields.since)) throw new WriteError(400, 'since: 장면 순서(1 이상의 정수)')
  if (fields.since === '0') throw new WriteError(400, 'since: 장면 순서(1 이상의 정수)')
  if (typeof fields.kind === 'string' && !SOURCE_KINDS.has(fields.kind.toLowerCase())) throw new WriteError(400, 'kind: 책 · 사진 · 답사 · 구술 · 지어냄')
  let text: string | undefined
  if (r.text !== undefined) {
    if (typeof r.text !== 'string') throw new WriteError(400, 'text는 글')
    text = cleanText(r.text).replace(/\s*\n\s*/g, ' ')
    if (!text) throw new WriteError(400, '사실의 글이 비었다')
    if (text.startsWith('#')) throw new WriteError(400, '사실의 글은 # 으로 시작하지 않는다 (머리말로 읽힘)')
    if (text.length > MAX_VALUE) throw new WriteError(413, `사실의 글은 ${MAX_VALUE}자까지`)
  }
  if (!Object.keys(fields).length && text === undefined) throw new WriteError(400, '바꿀 칸이 없다')
  return { path, base: { mtimeMs, size }, fields, ...(text !== undefined ? { text } : {}) }
}

// 볼트 안 상대 경로 → 조각들. 점 이름 · .. · 절대 경로 · 역슬래시 · .md 아님 · 너무 깊음은 400
export function pathSegments(path: string): string[] {
  if (path.startsWith('/') || path.includes('\\') || /[\u0000-\u001F]/.test(path)) throw new WriteError(400, 'path는 볼트 안 상대 경로')
  const segs = path.split('/')
  if (segs.some((s) => !s || s.startsWith('.') || s.length > 255)) throw new WriteError(400, 'path에 빈 조각 · 점으로 시작하는 조각이 있다')
  if (segs.length > MAX_DEPTH + 1) throw new WriteError(400, 'path가 너무 깊다')
  if (!/\.md$/i.test(segs[segs.length - 1])) throw new WriteError(400, '.md 노트만 고친다')
  return segs
}

// ── YAML 값 쓰기 ──
const RESERVED = /^(true|false|yes|no|on|off|null|~|-?\d+(\.\d+)?)$/i
// 따옴표 없이 둘 수 있으면 그대로, 아니면 큰따옴표 (JSON 글은 YAML 큰따옴표 글로 읽힌다)
export function yamlScalar(v: string): string {
  const plain =
    v !== '' &&
    v === v.trim() &&
    !v.includes('\n') &&
    !/^[-?:,[\]{}#&*!|>'"%@`]/.test(v) &&
    !/: |\s#/.test(v) &&
    !v.endsWith(':') &&
    !RESERVED.test(v)
  return plain ? v : JSON.stringify(v)
}
const inlineSafe = (v: string) => /^[^\s,[\]{}'"#:]+$/.test(v) && yamlScalar(v) === v

// 한 줄 목록 [a, b]의 값 하나: 따옴표 없이 둘 수 있으면 그대로, 아니면 큰따옴표 ("[[노트]]" · 쉼표가 든 글)
const inlineItem = (v: string) => (inlineSafe(v) ? v : JSON.stringify(v))

type Style = { form: 'scalar' | 'inline' | 'block' | 'empty'; indent: string }
// 있던 목록 칸의 값마다 적힌 글: 블록 목록은 줄 전체(들여쓰기 · 줄 끝 주석까지), 한 줄 목록은 낱낱의 글(따옴표 그대로)
type Written = { value: string; text: string }

function writtenItems(seg: Seg, style: Style): Written[] {
  if (style.form === 'block')
    return seg.lines.slice(1).flatMap((line) => {
      const m = ITEM_LINE.exec(line)
      const value = m ? scalar(m[1] ?? '') : ''
      return value === '' ? [] : [{ value, text: line }]
    })
  if (style.form === 'inline')
    return inlineTokens(KEY_LINE.exec(seg.lines[0])?.[2] ?? '').flatMap((text) => {
      const value = scalar(text)
      return value === '' ? [] : [{ value, text }]
    })
  return []
}

// 값이 같은 것은 적힌 글자 그대로 (앞에서부터 한 번씩), 나머지만 새로 적는다
function renderField(key: string, value: string | string[], style: Style | null, written: Written[] = []): string[] {
  if (!Array.isArray(value)) return [`${key}: ${yamlScalar(value)}`]
  if (!value.length) return style?.form === 'empty' ? [`${key}:`] : [`${key}: []`]
  const left = [...written]
  const take = (x: string) => {
    const i = left.findIndex((w) => w.value === x)
    return i < 0 ? null : left.splice(i, 1)[0].text
  }
  if (style?.form === 'inline') return [`${key}: [${value.map((x) => take(x) ?? inlineItem(x)).join(', ')}]`]
  const indent = style?.form === 'block' ? style.indent : '  '
  return [`${key}:`, ...value.map((x) => take(x) ?? `${indent}- ${yamlScalar(x)}`)]
}

// ── 가리킴 칸 ──
// 이 칸의 값이 무엇을 가리키나 (읽는 쪽 buildSet과 같은 갈래). at = knowers처럼 인물 뒤에 @장면
type RefRule = { kinds: RefKind[]; at: boolean }
export function refRule(kind: Kind | undefined, key: string): RefRule | null {
  if (/_src$/.test(key) || (kind === 'fact' && key === 'src')) return { kinds: ['source'], at: false }
  if (kind === 'scene' && key === 'present') return { kinds: ['character'], at: false }
  if (kind === 'scene' && key === 'place') return { kinds: ['place'], at: false }
  if (kind === 'fact' && key === 'about') return { kinds: ['character', 'place'], at: false }
  if (kind === 'fact' && key === 'knowers') return { kinds: ['character'], at: true }
  return null
}

const AT_TAIL = /^(.*?)\s*@\s*(\d{1,6})$/
type RefItem = { raw: string; who: string; since: number; hasAt: boolean; id: string | null }

function refItem(refs: RefIndex, rule: RefRule, raw: string): RefItem {
  const m = rule.at ? AT_TAIL.exec(raw) : null
  const who = m ? m[1] : raw
  let id: string | null = null
  for (const k of rule.kinds) if ((id = refs.resolve(k, who))) break // about: 인물 먼저, 다음 장소 (읽는 쪽과 같음)
  return { raw, who, since: m ? Number(m[2]) : 1, hasAt: !!m, id }
}

// 새로 고른 가리킴의 글: [[노트]] (못 만들면 id 그대로)
function refLink(refs: RefIndex, rule: RefRule, id: string): string {
  for (const k of rule.kinds) if (refs.has(k, id)) return refs.link(k, id) ?? id
  return id
}

// 화면이 보낸 값(id · id@장면) → 노트에 적을 글. was = 노트에 적혀 있던 값. warn = 응답 warnings에 한 줄
function keepRefs(refs: RefIndex, rule: RefRule, key: string, value: string | string[], was: FmValue | undefined, warn: (reason: string) => void): string | string[] {
  if (!Array.isArray(value)) {
    if (value === '') return value
    const want = refItem(refs, rule, value)
    if (!want.id) {
      warn(`${key}: 모르는 가리킴 "${value}" — 받은 글 그대로 적음`)
      return value
    }
    if (typeof was === 'string' && was && refItem(refs, rule, was).id === want.id) return was
    return refLink(refs, rule, want.id)
  }
  const olds = (was === undefined ? [] : Array.isArray(was) ? was : was === '' ? [] : [was]).map((raw) => ({ ...refItem(refs, rule, raw), used: false }))
  const out: Array<{ text: string; from: number | null }> = []
  for (const v of value) {
    const want = refItem(refs, rule, v)
    if (!want.id) {
      const i = olds.findIndex((o) => !o.used && o.raw === v)
      if (i >= 0) olds[i].used = true
      else warn(`${key}: 모르는 가리킴 "${v}" — 받은 글 그대로 적음`)
      out.push({ text: v, from: i >= 0 ? i : null })
      continue
    }
    const i = olds.findIndex((o) => !o.used && o.id === want.id)
    if (i >= 0) {
      const o = olds[i]
      o.used = true
      // 적혀 있던 꼴 그대로. knowers의 장면만 바뀌었으면 인물 쪽 글은 두고 @장면만 새로
      out.push({ text: rule.at && o.since !== want.since ? `${o.who}@${want.since}` : o.raw, from: i })
      continue
    }
    const link = refLink(refs, rule, want.id)
    out.push({ text: rule.at && want.hasAt ? `${link}@${want.since}` : link, from: null })
  }
  // 풀지 못한 가리킴: 화면에 안 보여 보내지 못한 것 — 원래 글자 그대로, 앞에 있던 값 바로 뒤에 (없으면 맨 앞)
  olds.forEach((o, i) => {
    if (o.id !== null || o.used) return
    warn(`${key}: 모르는 가리킴 "${o.raw}" — 그대로 남김`)
    let at = 0
    for (let j = i - 1; j >= 0; j--) {
      const pos = out.findIndex((x) => x.from === j)
      if (pos >= 0) {
        at = pos + 1
        break
      }
    }
    out.splice(at, 0, { text: o.raw, from: i })
  })
  return out.map((x) => x.text)
}

// ── 앞머리 칸 가르기 ──
type Seg = { key: string | null; lines: string[] }
const isKeyLine = (line: string) => !/^\s/.test(line) && !line.startsWith('#') && KEY_LINE.test(line)
const isGapLine = (line: string) => !line.trim() || line.startsWith('#')

function segments(lines: string[]): Seg[] {
  const segs: Seg[] = []
  for (const line of lines) {
    if (isKeyLine(line)) {
      segs.push({ key: KEY_LINE.exec(line)![1].trim().normalize('NFC'), lines: [line] })
      continue
    }
    const last = segs[segs.length - 1]
    if (isGapLine(line)) {
      if (last && last.key === null) last.lines.push(line)
      else segs.push({ key: null, lines: [line] })
      continue
    }
    // 목록 줄 · 들여쓴 줄: 앞 칸에 붙인다 (사이에 빈 줄 · 주석이 끼었으면 그것까지 그 칸으로 — 읽는 쪽도 같은 목록으로 읽는다)
    if (last && last.key !== null) last.lines.push(line)
    else if (last && last.key === null && segs.length >= 2 && segs[segs.length - 2].key !== null) {
      segs.pop()
      segs[segs.length - 1].lines.push(...last.lines, line)
    } else if (last) last.lines.push(line)
    else segs.push({ key: null, lines: [line] })
  }
  return segs
}

function styleOf(seg: Seg): Style {
  const raw = KEY_LINE.exec(seg.lines[0])?.[2] ?? ''
  const item = seg.lines.slice(1).find((l) => ITEM_LINE.test(l))
  if (raw.trim() === '') return item ? { form: 'block', indent: /^(\s*)-/.exec(item)![1] } : { form: 'empty', indent: '  ' }
  const s = raw.trim()
  return s.startsWith('[') && !s.startsWith('[[') ? { form: 'inline', indent: '  ' } : { form: 'scalar', indent: '  ' }
}

// 칸 이름의 같은 뜻: look ↔ look@1 (_src도). 노트에 있는 이름을 따른다
function existingKey(keys: Set<string>, key: string): string {
  if (keys.has(key)) return key
  const m = /^(.*?)(@1)?(_src)?$/.exec(key)!
  const alt = m[2] ? `${m[1]}${m[3] ?? ''}` : `${m[1]}@1${m[3] ?? ''}`
  return keys.has(alt) ? alt : key
}

// 새 칸을 둘 자리: x_src는 x 뒤, look@4 · rel.a@3은 같은 갈래(look · rel.a) 마지막 칸 뒤, 없으면 끝(끝의 빈 줄 앞)
const family = (key: string) => key.replace(/_src$/, '').replace(/@\d{1,6}$/, '')
function insertAt(segs: Seg[], key: string): number {
  const fam = family(key)
  let at = -1
  segs.forEach((s, i) => {
    if (s.key !== null && family(s.key) === fam) at = i
  })
  if (at >= 0) return at + 1
  let end = segs.length
  while (end > 0 && segs[end - 1].key === null && segs[end - 1].lines.every((l) => !l.trim())) end--
  return end
}

const same = (a: FmValue | undefined, b: string | string[]) => {
  if (Array.isArray(b)) {
    const cur = a === undefined ? [] : Array.isArray(a) ? a : a === '' ? [] : [a]
    return cur.length === b.length && cur.every((x, i) => x.normalize('NFC').trim() === b[i])
  }
  const cur = a === undefined ? '' : Array.isArray(a) ? a.join(', ') : a
  return cur.normalize('NFC').trim() === b
}

// 본문 첫 문단만 바꾼다 (읽는 쪽 firstParagraph와 같은 가름). 첫 문단이 없으면 끝에 더한다
export function replaceFirstParagraph(body: string, text: string): string {
  const parts = body.split(/(\n\s*\n)/)
  for (let i = 0; i < parts.length; i += 2) {
    const lines = parts[i].split('\n')
    const first = lines.findIndex((l) => l.trim() && !l.trim().startsWith('#'))
    if (first < 0) continue
    // 첫 문단의 다른 글줄은 새 글로 바뀐다. 머리말 줄 · 빈 줄(끝 줄바꿈)은 남긴다
    const after = lines.slice(first + 1).filter((l) => !l.trim() || l.trim().startsWith('#'))
    parts[i] = [...lines.slice(0, first), text, ...after].join('\n')
    return parts.join('')
  }
  const kept = body.replace(/\s+$/, '')
  return `${kept ? `${kept}\n\n` : ''}${text}\n`
}

// values = 실제로 바꾼 칸(노트에 있는 이름) → 새 값 (null = 지움, 가리킴 칸은 노트에 적은 글). text가 본문 첫 문단을 바꿨으면 changed에 '#text'
// warnings = 모르는 가리킴 등 (응답 warnings)
export type Rewrite = { text: string; changed: string[]; values: Record<string, FieldValue>; warnings: string[] }

// 노트 글 → 고친 글 (순수). fields = 앞머리 칸, text = 사실의 글. 바꿀 것이 없으면 changed가 비고 글은 그대로
// refs = 세트의 가리킴 풀기 (read.ts buildSet). 없으면 가리킴 칸도 받은 글 그대로 적는다
export function rewriteNote(source: string, fields: Record<string, FieldValue>, text?: string, refs?: RefIndex): Rewrite {
  const bom = source.startsWith(BOM)
  const crlf = /\r\n/.test(source)
  const src = (bom ? source.slice(1) : source).replace(/\r\n?/g, '\n')
  const lines = src.split('\n')
  if (lines[0] !== '---') throw new WriteError(400, 'Frontmatter(---)가 없는 노트')
  const end = lines.findIndex((l, i) => i > 0 && (l.trimEnd() === '---' || l.trimEnd() === '...'))
  if (end < 0) throw new WriteError(400, 'Frontmatter가 닫히지 않은 노트')
  const segs = segments(lines.slice(1, end))
  const { fm } = parseNote(src)
  const keys = new Set(segs.flatMap((s) => (s.key === null ? [] : [s.key])))
  const changed: string[] = []
  const values: Record<string, FieldValue> = {}
  const warnings: string[] = []
  const noteKind = kindOf(fm)

  const all: Record<string, FieldValue> = { ...fields }
  let body = lines.slice(end + 1).join('\n')
  if (text !== undefined) {
    if ('text' in fm) all.text = text // 앞머리 text 칸이 글의 원본인 노트
    else if (firstParagraph(body) !== text) {
      body = replaceFirstParagraph(body, text)
      changed.push('#text')
    }
  }

  for (const [want, sent] of Object.entries(all)) {
    const key = existingKey(keys, want)
    const idx = segs.flatMap((s, i) => (s.key === key ? [i] : []))
    // 가리킴 칸: 화면이 보낸 id를 노트에 적힌 꼴 · [[노트]] 꼴로 (모르는 가리킴은 남김)
    const rule = refs && sent !== null ? refRule(noteKind, key) : null
    const value = rule && refs && sent !== null ? keepRefs(refs, rule, key, sent, fm[key], (r) => warnings.push(r)) : sent
    if (value === null) {
      if (!idx.length) continue
      for (const i of idx.reverse()) segs.splice(i, 1)
      keys.delete(key)
    } else {
      if (idx.length === 1 && same(fm[key], value)) continue // 값이 같으면 줄을 건드리지 않는다
      if (!idx.length && (value === '' || (Array.isArray(value) && !value.length))) continue // 없는 칸을 빈 값으로 만들지 않는다
      if (idx.length) {
        const first = segs[idx[0]]
        const style = styleOf(first)
        first.lines = renderField(key, value, style, writtenItems(first, style))
        for (const i of idx.slice(1).reverse()) segs.splice(i, 1) // 같은 칸이 둘이면 하나로
      } else {
        segs.splice(insertAt(segs, key), 0, { key, lines: renderField(key, value, null) })
        keys.add(key)
      }
    }
    changed.push(key)
    values[key] = value
  }
  if (!changed.length) return { text: source, changed, values, warnings }
  let out = ['---', ...segs.flatMap((s) => s.lines), lines[end], body].join('\n')
  if (crlf) out = out.replace(/\n/g, '\r\n')
  return { text: bom ? `${BOM}${out}` : out, changed, values, warnings }
}

// 다 쓴 글을 읽는 쪽으로 다시 읽어 본다: 바꾼 칸만 바뀌고 · 나머지 칸 · 본문(첫 문단 말고) · 갈래 · id가 그대로인가
export function verifyRewrite(before: string, after: string, r: Rewrite, text: string | undefined): boolean {
  const a = parseNote(before)
  const b = parseNote(after)
  if (b.bad > a.bad) return false
  if (kindOf(a.fm) !== kindOf(b.fm) || String(a.fm.id ?? '') !== String(b.fm.id ?? '')) return false
  const touched = new Set(Object.keys(r.values))
  for (const k of Object.keys(a.fm)) if (!touched.has(k) && JSON.stringify(a.fm[k]) !== JSON.stringify(b.fm[k])) return false
  for (const k of Object.keys(b.fm)) if (!touched.has(k) && !(k in a.fm)) return false
  for (const [k, want] of Object.entries(r.values)) {
    if (want === null) {
      if (k in b.fm) return false
    } else {
      const got = b.fm[k]
      if (got === undefined || !same(got, want)) return false
      if (typeof want === 'string' && Array.isArray(got)) return false
      if (Array.isArray(want) && want.length > 0 && !Array.isArray(got)) return false
    }
  }
  if (r.changed.includes('#text')) {
    if (firstParagraph(b.body) !== text) return false
  } else if (b.body !== a.body) return false
  return true
}

// ── 파일 시스템 ──
const within = (child: string, parent: string) => child === parent || child.startsWith(parent.endsWith(sep) ? parent : parent + sep)
const code = (e: unknown) => (e as NodeJS.ErrnoException)?.code

// 노트 하나를 고친다. dir = 목록 파일의 세트 경로(절대), manuscripts = 원고 자리 상수
export function patchNote(dir: string, manuscripts: string[], req: NotePatchRequest): NotePatched {
  const guard = guardOf(dir, manuscripts)
  if (guard.status === 'refused') throw new WriteError(403, guard.reason)
  if (guard.status === 'missing') throw new WriteError(404, guard.reason)
  const root = realpathSync(dir)
  const segs = pathSegments(req.path)
  let cur = root
  for (const s of segs.slice(0, -1)) {
    cur = join(cur, s)
    let st
    try {
      st = lstatSync(cur)
    } catch (e) {
      if (code(e) === 'ENOENT') throw new WriteError(404, '볼트에 없는 노트')
      throw e
    }
    if (st.isSymbolicLink() || !st.isDirectory()) throw new WriteError(403, `${s}: 링크이거나 폴더가 아니라 쓰지 않는다`)
  }
  const file = join(cur, segs[segs.length - 1])
  let st
  try {
    st = lstatSync(file)
  } catch (e) {
    if (code(e) === 'ENOENT') throw new WriteError(404, '볼트에 없는 노트')
    throw e
  }
  if (st.isSymbolicLink()) throw new WriteError(403, '링크 노트라 쓰지 않는다')
  if (!st.isFile()) throw new WriteError(404, '볼트에 없는 노트')
  if (!within(realpathSync(file), root)) throw new WriteError(403, '실제 경로가 세트 볼트 밖이라 쓰지 않는다')
  if (guardOf(dirname(file), manuscripts).status === 'refused') throw new WriteError(403, REFUSED_REASON)
  if (st.size > MAX_BYTES) throw new WriteError(413, `노트가 ${MAX_BYTES / 1024}KB보다 커서 고치지 않는다`)
  if (st.mtimeMs !== req.base.mtimeMs || st.size !== req.base.size) throw new WriteError(409, CONFLICT_REASON)
  const before = readFileSync(file, 'utf8')
  if (Buffer.byteLength(before) !== st.size) throw new WriteError(409, CONFLICT_REASON)

  const kind = kindOf(parseNote(before).fm)
  if (kind === 'interview') throw new WriteError(403, INTERVIEW_REASON)
  if (!kind || !ALLOWED[kind]) throw new WriteError(403, NOT_CARD_REASON)
  for (const key of Object.keys(req.fields)) if (!allowedKey(kind, key)) throw new WriteError(400, `${key}: 이 노트에서 고칠 수 있는 칸이 아니다`)
  if (req.text !== undefined && kind !== 'fact') throw new WriteError(400, 'text(본문 첫 문단)는 사실 노트에서만')

  // 가리킴 풀기: 세트 볼트 전체를 읽는 쪽과 같은 규칙으로 (이 노트는 방금 읽은 글로 바꿔 넣는다)
  const vault = readSetFolder(root).notes.map((n) => (n.path === segs.join('/') ? { ...n, text: before } : n))
  const { refs } = buildSet('edit', vault)
  const rewrite = rewriteNote(before, req.fields, req.text, refs)
  const { text: after, changed } = rewrite
  const warnings = rewrite.warnings.length ? { warnings: rewrite.warnings.map((reason) => ({ path: req.path, reason })) } : {}
  if (!changed.length) return { path: req.path, mtimeMs: st.mtimeMs, size: st.size, changed, ...warnings }
  if (Buffer.byteLength(after) > MAX_BYTES) throw new WriteError(413, `고친 노트가 ${MAX_BYTES / 1024}KB를 넘는다`)
  if (!verifyRewrite(before, after, rewrite, req.text)) throw new WriteError(400, UNSAFE_REASON)

  // 원자적 바꿔 쓰기: 같은 폴더의 점 이름 임시 파일(읽기에서 건너뜀)에 다 쓰고 fsync → 한 번 더 겹침을 보고 → rename
  const tmp = join(cur, `.edit-${randomBytes(6).toString('hex')}.tmp`)
  const fd = openSync(tmp, 'wx', st.mode & 0o777)
  try {
    try {
      writeSync(fd, after)
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
    const again = lstatSync(file)
    if (again.isSymbolicLink() || again.mtimeMs !== st.mtimeMs || again.size !== st.size) throw new WriteError(409, CONFLICT_REASON)
    renameSync(tmp, file)
  } catch (e) {
    try {
      unlinkSync(tmp)
    } catch {
      // rename이 끝났으면 임시 이름은 이미 없다
    }
    throw e
  }
  const now = lstatSync(file)
  return { path: req.path, mtimeMs: now.mtimeMs, size: now.size, changed, ...warnings }
}
