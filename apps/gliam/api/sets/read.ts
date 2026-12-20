// 세트 볼트 읽기 (이슈 #85 걸음 1, docs/plan/plan-character-set.md 3절 · 11-1절 정한 것 1 · 2 · 5). 모델 없음 · 쓰기 없음.
// 노트 하나 = 카드 하나(세트 · 자료 · 인물 · 장소 · 장면 · 사실). 카드의 칸은 모두 YAML 앞머리에, 사실의 글만 본문 첫 문단.
// 앞머리는 Obsidian 속성 창에서 손으로 고칠 수 있는 꼴만 쓴다 — 글 한 줄 · 글 목록. 겹친 맵(속성 창이 못 고침)은 쓰지 않는다:
//   칸마다 출처     <칸>_src: [src-book, …]
//   장면부터 바뀜   <칸>@<장면>: 값  ·  <칸>@<장면>_src: […]       (@ 없는 칸 = 장면 1부터)
//   관계            rel.<인물>: 값  ·  rel.<인물>@<장면>: 값      (방향 = 이 노트의 인물 → <인물>)
//   사실의 아는 사람 knowers: [jinmok@1, seoha@3]  (없으면 모두 아는 사실, since: <장면>)
// 가리키는 값(인물 · 장소 · 자료)은 id · 이름 · 파일 이름 · [[노트]] · [[노트|보이는 이름]] · [[폴더/노트]](볼트 안 경로) 어느 것으로 적어도 된다.
//   아는 사람은 "[[한서하]]@3"처럼 [[노트]] 뒤에 @장면 (YAML에서 [ 로 시작하니 큰따옴표로 감싼다 — Obsidian 속성 창이 쓰는 꼴).
//   화면에서 고칠 때(./edit.ts)는 적힌 꼴을 지키고, 새로 고른 가리킴은 [[노트 파일 이름]]으로 쓴다 (Obsidian에서도 링크로 이어지게)
// 세트 노트의 books: [<책 id>, …] = 이 세트를 쓰는 책 (이슈 #162 걸음 1, docs/plan/plan-writing-environment.md 4-3절). 글자로만 읽는다 — 그 책이 있는지, 원고가 어디인지 이쪽은 모른다
// 핫시팅 (걸음 2): 세트 노트의 questions: [질문, …] = 세트의 질문 목록.
//   인터뷰 노트 type: interview · character: "[[인물]]" · scene: <장면> · date: YYYY-MM-DD · mentions: ["[[노트]]", …] · questions: […] · answers: […] (같은 자리끼리 짝).
//   mentions = 대답에 나온 [[노트]]들 (Obsidian 속성 창이 값마다 링크로 그리게 따로 모은 칸), answers = 링크 표시를 벗긴 글.
//   앞머리가 원본이다 — 본문의 Q/A는 사람이 읽으라고 같은 글을 한 번 더 적은 것 (sets/interview.ts가 쓴다)
// 이 파일은 파일 시스템을 모른다 (순수) — 폴더를 걷는 쪽은 ./folder.ts, 쓰는 쪽은 ./interview.ts
import type { Changing, Character, CharacterSet, Fact, Interview, InterviewMention, Knower, Place, Question, Relation, Scene, Source, SourceKind, Sourced, SetWarning } from './types.ts'

export type FmValue = string | string[]
export type Frontmatter = Record<string, FmValue>
// mtimeMs · size = 읽은 때의 파일 고친 때 · 크기 (걸음 3 겹침 규칙). 순수 시험에서는 없어도 된다
export type NoteText = { path: string; text: string; mtimeMs?: number; size?: number }

// ── 앞머리 (YAML의 좁은 부분) ──
// 받는 것: `칸: 값` · `칸: [가, 나]` · `칸:` 다음 줄들 `  - 가`. 따옴표("…" · '…') · 줄 끝 ` #` 풀이. 그 밖의 줄(겹친 맵 등)은 bad로 세고 버린다
// 앞머리를 다시 쓰는 쪽(./edit.ts)도 같은 줄 규칙으로 칸을 가른다
export const KEY_LINE = /^([^\s#'"[\]{}\-][^:]*?):(?:[ \t]+(.*))?$/
export const ITEM_LINE = /^\s*-(?:[ \t]+(.*))?$/

export function scalar(raw: string): string {
  const s = raw.trim()
  if (s.startsWith('"')) {
    const end = closing(s, '"')
    if (end > 0) {
      try {
        return JSON.parse(s.slice(0, end + 1)) as string
      } catch {
        return s.slice(1, end)
      }
    }
    return s.slice(1)
  }
  if (s.startsWith("'")) {
    const end = closing(s, "'")
    return (end > 0 ? s.slice(1, end) : s.slice(1)).replace(/''/g, "'")
  }
  const hash = s.search(/\s#/)
  return (hash >= 0 ? s.slice(0, hash) : s).trim()
}

// 따옴표가 닫히는 자리 ("…"는 \" 를 건너뜀, '…'는 '' 를 건너뜀). 못 찾으면 -1
function closing(s: string, q: string): number {
  for (let i = 1; i < s.length; i++) {
    if (q === '"' && s[i] === '\\') i++
    else if (s[i] === q) {
      if (q === "'" && s[i + 1] === "'") i++
      else return i
    }
  }
  return -1
}

// [가, "나, 다", [[노트]]] → 낱낱의 적힌 글(따옴표 그대로, 앞뒤 빈칸만 뺌). 따옴표 · 대괄호 안의 쉼표는 가르지 않는다
// 다시 쓰는 쪽(./edit.ts)이 바꾸지 않은 값을 적힌 글자 그대로 남기는 데도 쓴다
export function inlineTokens(raw: string): string[] {
  const inner = raw.trim().slice(1, -1)
  const out: string[] = []
  let cur = ''
  let quote = ''
  let depth = 0
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i]
    if (quote) {
      cur += ch
      if (ch === '\\' && quote === '"') cur += inner[++i] ?? ''
      else if (ch === quote) quote = ''
    } else if (ch === '"' || ch === "'") {
      quote = ch
      cur += ch
    } else if (ch === '[') {
      depth++
      cur += ch
    } else if (ch === ']') {
      depth--
      cur += ch
    } else if (ch === ',' && depth === 0) {
      out.push(cur)
      cur = ''
    } else cur += ch
  }
  out.push(cur)
  return out.map((x) => x.trim())
}
const inlineList = (raw: string): string[] => inlineTokens(raw).map(scalar).filter((x) => x !== '')

const isInlineList = (raw: string) => {
  const s = raw.trim()
  return s.startsWith('[') && s.endsWith(']') && !s.startsWith('[[')
}

export function parseNote(text: string): { fm: Frontmatter; body: string; bad: number } {
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  if (!src.startsWith('---\n')) return { fm: {}, body: src, bad: 0 }
  const lines = src.split('\n')
  const end = lines.findIndex((l, i) => i > 0 && (l.trimEnd() === '---' || l.trimEnd() === '...'))
  if (end < 0) return { fm: {}, body: src, bad: 1 }
  const fm: Frontmatter = {}
  let bad = 0
  let listKey: string | null = null
  for (const line of lines.slice(1, end)) {
    if (!line.trim() || line.trim().startsWith('#')) continue
    const item = ITEM_LINE.exec(line)
    if (item && listKey) {
      const v = scalar(item[1] ?? '')
      if (v !== '') (fm[listKey] as string[]).push(v)
      continue
    }
    const kv = /^\s/.test(line) ? null : KEY_LINE.exec(line)
    if (!kv) {
      bad++
      continue
    }
    const key = kv[1].trim().normalize('NFC')
    const raw = kv[2] ?? ''
    if (raw.trim() === '') {
      fm[key] = []
      listKey = key
    } else {
      fm[key] = isInlineList(raw) ? inlineList(raw) : scalar(raw)
      listKey = null
    }
  }
  return { fm, body: lines.slice(end + 1).join('\n'), bad }
}

// ── 칸 꺼내기 ──
const str = (fm: Frontmatter, key: string): string => {
  const v = fm[key]
  return (Array.isArray(v) ? v.join(', ') : (v ?? '')).normalize('NFC').trim()
}
const list = (fm: Frontmatter, key: string): string[] => {
  const v = fm[key]
  if (v === undefined) return []
  return (Array.isArray(v) ? v : v === '' ? [] : [v]).map((x) => x.normalize('NFC').trim()).filter(Boolean)
}
const int = (s: string): number | null => (/^\d{1,6}$/.test(s.trim()) ? Number(s.trim()) : null)

const baseName = (path: string) => (path.split('/').pop() ?? path).replace(/\.md$/i, '').normalize('NFC')
// 볼트 안 경로에서 .md를 뺀 것 — [[폴더/노트]] 꼴의 가리킴 (같은 파일 이름이 둘일 때 Obsidian이 쓰는 꼴)
const notePath = (path: string) => path.replace(/\.md$/i, '').normalize('NFC')

// [[노트|보이는 이름]] · [[노트#머리말]] → 노트. 비교는 대소문자 무시
const refKey = (raw: string) =>
  raw
    .trim()
    .replace(/^\[\[/, '')
    .replace(/\]\]$/, '')
    .split('|')[0]
    .split('#')[0]
    .trim()
    .normalize('NFC')
    .toLowerCase()

function resolver(items: Array<{ id: string; names: string[] }>) {
  const map = new Map<string, string>()
  for (const { id, names } of items) for (const n of [id, ...names]) if (n && !map.has(refKey(n))) map.set(refKey(n), id)
  return (raw: string) => map.get(refKey(raw)) ?? null
}

// ── 대답 속 가리킴 (인터뷰 mentions 칸 — docs/plan/plan-character-set.md "인터뷰 mentions 칸") ──
// [[노트]] · [[노트|이름]] · [[노트#머리]] · [[노트#머리|이름]] · ![[노트]](끼워 넣기). 줄을 넘는 괄호는 링크가 아니다
const WIKI_LINK = /!?\[\[([^[\]\n]+?)\]\]/g
// 괄호 안 글 → 가리키는 노트(# · | 앞) · 보이는 글(| 뒤, 없으면 노트, 노트가 비면 # 뒤 머리)
function wikiParts(inner: string): { target: string; shown: string } {
  const bar = inner.indexOf('|')
  const left = bar >= 0 ? inner.slice(0, bar) : inner
  const alias = bar >= 0 ? inner.slice(bar + 1).trim() : ''
  const target = left.split('#')[0].trim()
  return { target, shown: alias || target || left.replace(/^\s*#/, '').trim() }
}
// 글 안의 [[…]]를 보이는 글로 벗긴다: [[홍길동]] → 홍길동 · [[노트|이름]] → 이름 · [[노트#머리]] → 노트
export const unlinkText = (text: string): string => text.replace(WIKI_LINK, (_, inner: string) => wikiParts(inner).shown)
// 글들 안의 [[…]]가 가리키는 노트 이름 — 적힌 차례, 겹침 없이 (Obsidian처럼 대소문자 무시로 견줌, 처음 적힌 꼴을 남김). 노트가 빈 [[#머리]]는 뺀다
export function mentionTargets(texts: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const t of texts)
    for (const m of t.matchAll(WIKI_LINK)) {
      const target = wikiParts(m[1]).target.normalize('NFC')
      const key = target.toLowerCase()
      if (!target || seen.has(key)) continue
      seen.add(key)
      out.push(target)
    }
  return out
}
// 앞머리 mentions 칸의 값 하나 → 노트 이름 ([[…]] 꼴이면 괄호 안 노트, 아니면 적힌 글자 그대로)
export function mentionText(raw: string): string {
  const s = raw.trim()
  const m = /^\[\[([^[\]\n]+?)\]\]$/.exec(s)
  return (m ? wikiParts(m[1]).target || s : s).normalize('NFC')
}

// 노트의 type 이름: 영어 · 한국어 둘 다
const TYPES: Record<string, Kind> = {
  set: 'set', 세트: 'set',
  source: 'source', 자료: 'source',
  character: 'character', 인물: 'character',
  place: 'place', 장소: 'place',
  scene: 'scene', 장면: 'scene',
  fact: 'fact', 사실: 'fact',
  interview: 'interview', 인터뷰: 'interview',
}
export type Kind = 'set' | 'source' | 'character' | 'place' | 'scene' | 'fact' | 'interview'
export const kindOf = (fm: Frontmatter): Kind | undefined => TYPES[str(fm, 'type').toLowerCase()]

// 책 id로 쓸 수 있는 꼴 (주소의 한 칸에 그대로 선다): 글자 · 숫자 · _ · - 만
export const BOOK_ID = /^[A-Za-z0-9_가-힣][A-Za-z0-9_가-힣-]{0,80}$/

const KINDS: Record<string, SourceKind> = {
  book: 'book', 책: 'book',
  photo: 'photo', 사진: 'photo',
  field: 'field', 답사: 'field',
  oral: 'oral', 구술: 'oral',
  invented: 'invented', 지어냄: 'invented',
}

type Parsed = { path: string; fm: Frontmatter; body: string; id: string; base: string }

// characterNotes = 인물 id → 그 인물 노트의 파일 이름(.md 뺌). 응답에 싣지 않는다 — 인터뷰 노트를 쓸 때 [[고리]] · 폴더 이름으로만 쓴다
// cards = 고칠 수 있는 카드 노트의 자리 (걸음 3). 인터뷰 노트는 싣지 않는다
export type CardRef = { kind: CardKind; id: string; path: string }
export type CardKind = Exclude<Kind, 'interview'>
// refs = 가리킴 풀기 · 쓰기 (걸음 3, ./edit.ts가 앞머리를 다시 쓸 때). 응답에 싣지 않는다
//   resolve(갈래, 적힌 글) = 읽는 쪽과 같은 규칙으로 푼 id (못 풀면 null) · has(갈래, id) = 그 갈래에 그 id가 있나
//   link(갈래, id) = 새로 고른 가리킴을 적을 글: [[파일 이름]] — 볼트 안에 같은 파일 이름이 둘이면 [[폴더/파일 이름]], 그것도 다른 것으로 풀리면 id
export type RefKind = 'source' | 'character' | 'place'
export type RefIndex = { resolve: (kind: RefKind, raw: string) => string | null; has: (kind: RefKind, id: string) => boolean; link: (kind: RefKind, id: string) => string | null }
export type BuildResult = { set: CharacterSet; warnings: SetWarning[]; notes: number; characterNotes: Record<string, string>; cards: CardRef[]; refs: RefIndex }

// 노트들 → 세트 하나. name = 목록 파일의 세트 이름 (세트 노트에 title이 없으면 제목으로)
export function buildSet(name: string, notes: NoteText[]): BuildResult {
  const warnings: SetWarning[] = []
  const warn = (path: string, reason: string) => warnings.push({ path, reason })
  const byKind: Record<Kind, Parsed[]> = { set: [], source: [], character: [], place: [], scene: [], fact: [], interview: [] }

  for (const n of notes) {
    const { fm, body, bad } = parseNote(n.text)
    if (bad) warn(n.path, `Frontmatter에서 읽지 못한 줄 ${bad}개를 건너뜀`)
    const kind = kindOf(fm)
    if (!kind) continue // type이 없는 노트는 세트 카드가 아니다 (자유 노트)
    const base = baseName(n.path)
    const id = str(fm, 'id') || base
    if (byKind[kind].some((p) => p.id === id)) {
      warn(n.path, `같은 id(${id})의 ${kind} 노트가 먼저 있어 건너뜀`)
      continue
    }
    byKind[kind].push({ path: n.path, fm, body, id, base })
  }

  // 자료 먼저 — 다른 카드의 출처 칸이 가리킨다
  const sources: Source[] = []
  for (const p of byKind.source) {
    const kind = KINDS[str(p.fm, 'kind').toLowerCase()]
    if (!kind) {
      warn(p.path, '자료 갈래(kind)가 책 · 사진 · 답사 · 구술 · 지어냄이 아니라 건너뜀')
      continue
    }
    const where = str(p.fm, 'where')
    sources.push({ id: p.id, kind, title: str(p.fm, 'title') || p.base, ...(where ? { where } : {}) })
  }
  // 노트 이름들: 파일 이름 · 볼트 안 경로(.md 뺌)
  const noteNames = (kind: Kind, id: string): string[] => {
    const p = byKind[kind].find((x) => x.id === id)
    return p ? [p.base, notePath(p.path)] : []
  }
  const sourceOf = resolver(sources.map((s) => ({ id: s.id, names: [s.title, ...noteNames('source', s.id)] })))
  const srcOf = (p: Parsed, key: string): string[] =>
    list(p.fm, key).flatMap((raw) => {
      const id = sourceOf(raw)
      if (!id) warn(p.path, `${key}: 모르는 자료 "${raw}"`)
      return id ? [id] : []
    })
  const sourced = (p: Parsed, key: string): Sourced => ({ value: str(p.fm, key), sources: srcOf(p, `${key}_src`) })
  // <칸> · <칸>@<장면> → 장면 순으로. 같은 장면이 둘이면 앞의 것
  const changing = (p: Parsed, field: string): Changing => {
    const out: Changing = []
    const re = new RegExp(`^${field.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:@(\\d{1,6}))?$`)
    for (const key of Object.keys(p.fm)) {
      const m = re.exec(key)
      if (!m) continue
      const since = m[1] ? Number(m[1]) : 1
      if (out.some((v) => v.since === since)) {
        warn(p.path, `${field}: 장면 ${since}의 값이 둘이라 뒤의 것을 건너뜀`)
        continue
      }
      out.push({ since, value: str(p.fm, key), sources: srcOf(p, `${key}_src`) })
    }
    return out.sort((a, b) => a.since - b.since)
  }

  const characters: Character[] = byKind.character.map((p) => ({
    id: p.id,
    name: str(p.fm, 'name') || p.base,
    aliases: list(p.fm, 'aliases'),
    role: str(p.fm, 'role'),
    age: sourced(p, 'age'),
    look: changing(p, 'look'),
    voice: sourced(p, 'voice'),
    voiceSamples: { value: list(p.fm, 'mes_example'), sources: srcOf(p, 'mes_example_src') },
    habit: sourced(p, 'habit'),
    goal: changing(p, 'goal'),
    fear: changing(p, 'fear'),
  }))
  const whoOf = resolver(characters.map((c) => ({ id: c.id, names: [c.name, ...c.aliases, ...noteNames('character', c.id)] })))

  const places: Place[] = byKind.place.map((p) => ({
    id: p.id,
    name: str(p.fm, 'name') || p.base,
    look: sourced(p, 'look'),
    ...('sound' in p.fm ? { sound: sourced(p, 'sound') } : {}),
  }))
  const placeOf = resolver(places.map((x) => ({ id: x.id, names: [x.name, ...noteNames('place', x.id)] })))

  // 관계: 인물 노트의 rel.<인물>[@장면] 칸
  const relations: Relation[] = []
  for (const p of byKind.character) {
    const targets = new Set<string>()
    for (const key of Object.keys(p.fm)) {
      const m = /^rel\.(.+?)(?:@\d{1,6})?$/.exec(key)
      if (m && !key.endsWith('_src')) targets.add(m[1])
    }
    for (const raw of targets) {
      const to = whoOf(raw)
      if (!to) {
        warn(p.path, `rel.${raw}: 모르는 인물`)
        continue
      }
      const label = changing(p, `rel.${raw}`)
      if (label.length) relations.push({ from: p.id, to, label })
    }
  }

  const scenes: Scene[] = []
  for (const p of byKind.scene) {
    const order = int(str(p.fm, 'order')) ?? int(/^(\d{1,6})/.exec(p.base)?.[1] ?? '')
    if (order === null || order < 1) {
      warn(p.path, '장면 순서(order)가 1 이상의 정수가 아니라 건너뜀')
      continue
    }
    if (scenes.some((s) => s.order === order)) {
      warn(p.path, `장면 순서 ${order}가 겹쳐 건너뜀`)
      continue
    }
    const placeRaw = str(p.fm, 'place')
    const place = placeOf(placeRaw)
    if (placeRaw && !place) warn(p.path, `place: 모르는 장소 "${placeRaw}"`)
    const present = list(p.fm, 'present').flatMap((raw) => {
      const id = whoOf(raw)
      if (!id) warn(p.path, `present: 모르는 인물 "${raw}"`)
      return id ? [id] : []
    })
    scenes.push({ id: p.id, order, title: str(p.fm, 'title') || p.base.replace(/^\d+\s*[.)·-]?\s*/, ''), when: str(p.fm, 'when'), place: place ?? '', present })
  }
  scenes.sort((a, b) => a.order - b.order)

  const facts: Fact[] = []
  for (const p of byKind.fact) {
    const text = str(p.fm, 'text') || firstParagraph(p.body)
    if (!text) {
      warn(p.path, '사실의 글(본문 첫 문단)이 비어 건너뜀')
      continue
    }
    const about = list(p.fm, 'about').flatMap((raw) => {
      const id = whoOf(raw) ?? placeOf(raw)
      if (!id) warn(p.path, `about: 모르는 인물 · 장소 "${raw}"`)
      return id ? [id] : []
    })
    const base = { id: p.id, text, sources: srcOf(p, 'src'), ...(about.length ? { about } : {}) }
    if ('knowers' in p.fm) {
      const knowers: Knower[] = list(p.fm, 'knowers').flatMap((raw) => {
        const m = /^(.*?)\s*@\s*(\d{1,6})$/.exec(raw)
        const who = whoOf(m ? m[1] : raw)
        if (!who) {
          warn(p.path, `knowers: 모르는 인물 "${raw}"`)
          return []
        }
        return [{ who, since: m ? Number(m[2]) : 1 }]
      })
      facts.push({ ...base, scope: 'private', knowers })
    } else facts.push({ ...base, scope: 'common', since: int(str(p.fm, 'since')) ?? 1 })
  }

  // 인터뷰 노트 (걸음 2): 모르는 인물 · 장면 순서가 틀린 노트는 건너뛴다. 질문과 대답은 같은 자리끼리 짝, 수가 다르면 짧은 쪽까지
  const interviews: Interview[] = []
  for (const p of byKind.interview) {
    const rawWho = str(p.fm, 'character')
    const character = whoOf(rawWho)
    if (!character) {
      warn(p.path, `character: 모르는 인물 "${rawWho}"이라 인터뷰를 건너뜀`)
      continue
    }
    const at = int(str(p.fm, 'scene'))
    if (at === null || at < 1) {
      warn(p.path, '인터뷰의 장면(scene)이 1 이상의 정수가 아니라 건너뜀')
      continue
    }
    const qs = list(p.fm, 'questions')
    const as = list(p.fm, 'answers')
    if (qs.length !== as.length) warn(p.path, `질문 ${qs.length}개와 대답 ${as.length}개의 수가 달라 짧은 쪽까지만 읽음`)
    const entries = qs.slice(0, Math.min(qs.length, as.length)).map((question, i) => ({ question, answer: as[i] }))
    const date = str(p.fm, 'date')
    // mentions: 대답에 나온 가리킴 — 인물 → 장소 → 자료 차례로 풀어 보고, 못 풀면 글자만 (알림 없음 — 작가가 아직 안 만든 노트일 수 있다)
    const mentions: InterviewMention[] = list(p.fm, 'mentions').map((raw) => {
      const text = mentionText(raw)
      const who = whoOf(raw)
      if (who) return { text, kind: 'character' as const, id: who }
      const place = placeOf(raw)
      if (place) return { text, kind: 'place' as const, id: place }
      const source = sourceOf(raw)
      return source ? { text, kind: 'source' as const, id: source } : { text }
    })
    interviews.push({ id: p.path.replace(/\.md$/i, ''), character, at, date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '', note: p.path, entries, ...(mentions.length ? { mentions } : {}) })
  }
  // 새것 먼저: 날짜 → 경로 (같은 날 번호가 붙은 것은 뒤 번호가 위로)
  interviews.sort(newestFirst)

  const head = byKind.set[0]
  for (const extra of byKind.set.slice(1)) warn(extra.path, '세트 노트가 둘 이상이라 첫 것만 씀')
  const wantedBooks = head ? list(head.fm, 'books') : []
  const books = [...new Set(wantedBooks.filter((x) => BOOK_ID.test(x)))]
  const badBooks = wantedBooks.filter((x) => !BOOK_ID.test(x)).length
  // 적힌 값은 싣지 않는다 — 책 id 대신 원고 폴더의 경로를 적었을 수 있다
  if (head && badBooks) warn(head.path, `books: 책 id로 쓸 수 없는 값 ${badBooks}개를 뺌 — 글자 · 숫자 · - · _ 만, 여럿이면 [가, 나] 꼴`)
  const questions: Question[] = head ? list(head.fm, 'questions').map((text, i) => ({ id: `q-set-${i + 1}`, text })) : []
  const set: CharacterSet = {
    id: name,
    title: (head && str(head.fm, 'title')) || name,
    books,
    era: head ? sourced(head, 'era') : { value: '', sources: [] },
    sources,
    characters,
    places,
    facts,
    relations,
    scenes,
    questions,
    interviews,
  }
  const characterNotes = Object.fromEntries(byKind.character.map((p) => [p.id, p.base]))
  const cards: CardRef[] = (['set', 'source', 'character', 'place', 'scene', 'fact'] as const).flatMap((kind) => byKind[kind].map((p) => ({ kind, id: p.id, path: p.path })))

  // 가리킴 풀기 · 쓰기 (걸음 3). 같은 파일 이름은 볼트의 모든 노트(카드 아닌 것까지)를 센다 — Obsidian이 [[이름]]을 그렇게 푼다
  const baseCount = new Map<string, number>()
  for (const n of notes) {
    const b = baseName(n.path).toLowerCase()
    baseCount.set(b, (baseCount.get(b) ?? 0) + 1)
  }
  const resolveRef = (kind: RefKind, raw: string) => (kind === 'source' ? sourceOf(raw) : kind === 'character' ? whoOf(raw) : placeOf(raw))
  const hasRef = (kind: RefKind, id: string) => (kind === 'source' ? sources : kind === 'character' ? characters : places).some((x) => x.id === id)
  const link = (kind: RefKind, id: string): string | null => {
    if (!hasRef(kind, id)) return null
    const p = byKind[kind].find((x) => x.id === id)
    if (!p) return null
    const tries = [...((baseCount.get(p.base.toLowerCase()) ?? 0) > 1 ? [] : [`[[${p.base}]]`]), `[[${notePath(p.path)}]]`]
    return tries.find((t) => resolveRef(kind, t) === id) ?? null // 다시 풀어 같은 id가 되는 꼴만
  }
  const refs: RefIndex = { resolve: resolveRef, has: hasRef, link }
  return { set, warnings, notes: notes.length, characterNotes, cards, refs }
}

// 인터뷰 순서: 날짜가 늦은 것 → 같은 날은 노트 이름(.md 뺌)을 숫자로 견줘 뒤의 것 (…장면3-2가 …장면3 위). 화면 apps/gliam/src/entities/character-set/model/hotseat.ts와 같은 규칙
export function newestFirst(a: Interview, b: Interview): number {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1
  return b.id.localeCompare(a.id, 'ko', { numeric: true })
}

// 본문의 첫 문단 (머리말 줄 · 인용 표시는 빼고). 줄은 빈칸 하나로 잇는다
export function firstParagraph(body: string): string {
  for (const chunk of body.split(/\n\s*\n/)) {
    const lines = chunk
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))
    if (lines.length) return lines.join(' ').normalize('NFC')
  }
  return ''
}
