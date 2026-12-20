import type { Changing, Character, CharacterSet, Fact, FieldValue, NoteFile, Scene, SceneOrder, SourceKind } from './types'

// 화면에서 고치기 (이슈 #85 걸음 3, docs/plan/plan-character-set.md 11-4절): 카드 ↔ 폼 값 ↔ 앞머리 칸. 순수 함수만.
// 폼 값의 이름은 대개 앞머리 칸 이름 그대로다 (규칙은 apps/gliam/api/sets/read.ts 머리 주석):
//   인물  name · role · aliases(줄마다 하나) · age · voice · habit · mes_example(줄마다 하나) · <칸>_src(자료 id 목록)
//         바뀌는 칸 look · goal · fear: 장면 1 = look, 장면 N = look@N (출처는 look@N_src)
//   장면  title · when · place('' = 적히지 않음) · present
//   사실  text(본문 첫 문단) · scope(common · private) · since · knower.<인물 id>(0 = 모름, N = 장면 N부터) · src · about
// 저장할 때는 사람이 바꾼 칸만 보낸다 — 바꾸지 않은 칸은 노트에 적힌 꼴(이름 · [[고리]] 등) 그대로 남는다
// 가리킴(자료 · 인물 · 장소)은 id로 보낸다. 서버가 노트에 적힌 꼴을 지키고 새로 고른 것만 [[노트]]로 적는다 (apps/gliam/api/sets/edit.ts keepRefs)

export type FormValues = Record<string, unknown>
export type NotePatchBody = { fields: Record<string, FieldValue>; text?: string }

export const SOURCE_KIND_LABEL: Record<SourceKind, string> = { book: '책', photo: '사진', field: '답사', oral: '구술', invented: '지어냄' }
export const SOURCE_KINDS: SourceKind[] = ['book', 'photo', 'field', 'oral', 'invented']

// 자료 카드 고르기의 보기: 갈래 다섯 순서(책 · 사진 · 답사 · 구술 · 지어냄)로, 이름 앞에 갈래 글자 (색만으로 가르지 않음)
export function sourceOptions(set: CharacterSet): { label: string; value: string }[] {
  return SOURCE_KINDS.flatMap((k) => set.sources.filter((s) => s.kind === k).map((s) => ({ label: `${SOURCE_KIND_LABEL[k]} · ${s.title}`, value: s.id })))
}

export const fileOf = (files: NoteFile[], kind: NoteFile['kind'], id: string) => files.find((f) => f.kind === kind && f.id === id)

// ── 폼 값 비교 · 앞머리 값으로 ──
const LINE_KEYS = new Set(['aliases', 'mes_example'])
const lines = (v: unknown) =>
  String(v ?? '')
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean)

export function toFieldValue(key: string, v: unknown): FieldValue {
  if (v === null || v === undefined) return null
  if (LINE_KEYS.has(key)) return lines(v)
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean)
  return String(v).trim()
}

const norm = (key: string, v: unknown) => JSON.stringify(toFieldValue(key, v))
export const sameValue = (key: string, a: unknown, b: unknown) => norm(key, a) === norm(key, b)

// 보이는 값 = 읽은 값 위에 사람이 고친 칸 (null = 그 칸을 뺌)
export const displayOf = (original: FormValues, edits: FormValues): FormValues => ({ ...original, ...edits })

// 폼이 넘긴 새 값에서 바뀐 칸만 고친 칸에 더한다 (읽은 값과 같아지면 고친 칸에서 뺀다)
export function applyChange(original: FormValues, edits: FormValues, next: FormValues): FormValues {
  const shown = displayOf(original, edits)
  const out = { ...edits }
  for (const [k, v] of Object.entries(next)) {
    if (JSON.stringify(shown[k]) === JSON.stringify(v)) continue
    if (k in original && JSON.stringify(original[k]) === JSON.stringify(v)) delete out[k]
    else out[k] = v
  }
  return out
}

// 고친 칸 → 앞머리 칸 (읽은 값과 뜻이 같은 칸은 보내지 않음, 없던 칸을 빼는 것도 보내지 않음)
export function changedFields(original: FormValues, edits: FormValues): Record<string, FieldValue> {
  const fields: Record<string, FieldValue> = {}
  for (const [k, v] of Object.entries(edits)) {
    if (v === null && !(k in original)) continue
    if (v !== null && sameValue(k, original[k], v)) continue
    fields[k] = toFieldValue(k, v)
  }
  return fields
}

// ── 인물 ──
export const CHANGING = [
  { field: 'look', label: '생김새', group: '어떤 사람인가' },
  { field: 'goal', label: '목표', group: '무엇을 원하나' },
  { field: 'fear', label: '두려움', group: '무엇을 원하나' },
] as const
export type ChangingField = (typeof CHANGING)[number]['field']
export const changingKey = (field: string, since: SceneOrder) => (since === 1 ? field : `${field}@${since}`)

export function characterForm(c: Character): FormValues {
  const v: FormValues = {
    name: c.name,
    role: c.role,
    aliases: c.aliases.join('\n'),
    age: c.age.value,
    age_src: c.age.sources,
    voice: c.voice.value,
    voice_src: c.voice.sources,
    mes_example: c.voiceSamples.value.join('\n'),
    mes_example_src: c.voiceSamples.sources,
    habit: c.habit.value,
    habit_src: c.habit.sources,
  }
  const put = (field: string, ch: Changing) => {
    for (const x of ch) {
      const k = changingKey(field, x.since)
      v[k] = x.value
      v[`${k}_src`] = x.sources
    }
  }
  put('look', c.look)
  put('goal', c.goal)
  put('fear', c.fear)
  return v
}

// 폼 값에 있는 바뀌는 칸의 장면들 (뺀 칸 = null은 빼고), 장면 순
export function changingSinces(values: FormValues, field: string): SceneOrder[] {
  const re = new RegExp(`^${field}(?:@(\\d{1,6}))?$`)
  const out: SceneOrder[] = []
  for (const [k, v] of Object.entries(values)) {
    const m = re.exec(k)
    if (m && v !== null && v !== undefined) out.push(m[1] ? Number(m[1]) : 1)
  }
  return [...new Set(out)].sort((a, b) => a - b)
}

// "장면 N부터" 값 더하기 · 빼기: 고친 칸에 넣을 것
export const addChanging = (field: string, since: SceneOrder): FormValues => ({ [changingKey(field, since)]: '', [`${changingKey(field, since)}_src`]: [] })
export const removeChanging = (field: string, since: SceneOrder): FormValues => ({ [changingKey(field, since)]: null, [`${changingKey(field, since)}_src`]: null })

export const characterPatch = (original: FormValues, edits: FormValues): NotePatchBody => ({ fields: changedFields(original, edits) })

// ── 장면 ──
export const sceneForm = (s: Scene): FormValues => ({ title: s.title, when: s.when, place: s.place, present: s.present })
export const scenePatch = (original: FormValues, edits: FormValues): NotePatchBody => ({ fields: changedFields(original, edits) })

// ── 사실 ──
export const KNOWER_PREFIX = 'knower.'

export function factForm(f: Fact, set: CharacterSet): FormValues {
  const v: FormValues = { text: f.text, scope: f.scope, since: f.scope === 'common' ? f.since : 1, src: f.sources, about: f.about ?? [] }
  for (const c of set.characters) v[`${KNOWER_PREFIX}${c.id}`] = f.scope === 'private' ? (f.knowers.find((k) => k.who === c.id)?.since ?? 0) : 0
  return v
}

// 사실 폼 → 앞머리: 아는 사람이 정해졌으면 knowers: [인물@장면] (since 칸은 뺌), 모두 아는 사실이면 since: N (knowers 칸은 뺌)
export function factPatch(original: FormValues, edits: FormValues, set: CharacterSet): NotePatchBody {
  const shown = displayOf(original, edits)
  const fields: Record<string, FieldValue> = {}
  for (const k of ['src', 'about']) if (k in edits && !sameValue(k, original[k], edits[k])) fields[k] = toFieldValue(k, edits[k])
  const knowerKeys = set.characters.map((c) => `${KNOWER_PREFIX}${c.id}`)
  const scopeTouched = ['scope', 'since', ...knowerKeys].some((k) => k in edits && !sameValue(k, original[k], edits[k]))
  if (scopeTouched) {
    if (shown.scope === 'private') {
      fields.knowers = set.characters.flatMap((c) => {
        const n = Number(shown[`${KNOWER_PREFIX}${c.id}`] ?? 0)
        return n > 0 ? [`${c.id}@${n}`] : []
      })
      if (original.scope !== 'private') fields.since = null
    } else {
      fields.since = String(Number(shown.since) || 1)
      if (original.scope === 'private') fields.knowers = null
    }
  }
  const text = String(shown.text ?? '').trim()
  return { fields, ...('text' in edits && text !== String(original.text ?? '').trim() ? { text } : {}) }
}

export const isEmptyPatch = (p: NotePatchBody) => !Object.keys(p.fields).length && p.text === undefined
