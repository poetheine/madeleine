import type { Changing, Character, CharacterSet, Fact, Scene, SceneOrder, Sourced } from './types'

// 시점으로 거르는 순수 함수들 (시안 apps/dev/plan/character-set/model/select.ts에서 끌어올림). 모델이 없어도 "이 장면에서 이 인물이 아는 것"을 낸다 —
// 나중에 모델을 붙이면 이것이 곧 넘길 맥락의 바깥 선 (기획안 4절)

/** 이 시점의 값: since가 order 이하인 것 가운데 마지막 */
export function valueAt<T>(c: Changing<T>, order: SceneOrder): (Sourced<T> & { since: SceneOrder }) | null {
  let found: (Sourced<T> & { since: SceneOrder }) | null = null
  for (const v of c) if (v.since <= order && (!found || v.since >= found.since)) found = v
  return found
}

/** 이 사실을 이 인물이 이 시점에 아는가 */
export function knows(f: Fact, who: string, order: SceneOrder): boolean {
  if (f.scope === 'common') return f.since <= order
  return f.knowers.some((k) => k.who === who && k.since <= order)
}

/** 이 시점에 처음 알게 된 사실인가 (바로 앞 장면에는 몰랐음) */
export function learnedAt(f: Fact, who: string, order: SceneOrder): boolean {
  return knows(f, who, order) && !knows(f, who, order - 1)
}

export type Knowledge = { common: Fact[]; own: Fact[]; othersOnly: Fact[] }

/** 이 인물이 이 시점에 아는 것 · 다른 인물만 아는 것 (극적 아이러니 자리) */
export function knowledgeAt(set: CharacterSet, who: string, order: SceneOrder): Knowledge {
  const common: Fact[] = []
  const own: Fact[] = []
  const othersOnly: Fact[] = []
  for (const f of set.facts) {
    if (f.scope === 'common') {
      if (f.since <= order) common.push(f)
    } else if (knows(f, who, order)) own.push(f)
    else if (f.knowers.some((k) => k.since <= order)) othersOnly.push(f)
  }
  return { common, own, othersOnly }
}

/** 아는 것 수 (모두 아는 것 + 혼자 · 몇몇만 아는 것) */
export const knownCount = (k: Knowledge) => k.common.length + k.own.length

/** 이 시점의 관계 줄 (from = 이 인물) */
export function relationsAt(set: CharacterSet, who: string, order: SceneOrder) {
  return set.relations
    .filter((r) => r.from === who)
    .map((r) => ({ to: r.to, now: valueAt(r.label, order) }))
    .filter((r): r is { to: string; now: NonNullable<typeof r.now> } => r.now !== null)
}

/** 주소의 ?scene= 값이 고른 장면: 세트에 있는 순서면 그것, 아니면 첫 장면 (본문과 옆 패널이 같은 규칙) */
export const sceneAt = (scenes: Scene[], wanted: string | null): Scene | undefined => scenes.find((s) => s.order === Number(wanted)) ?? scenes[0]

export const nameOf = (set: CharacterSet, id: string) => set.characters.find((c) => c.id === id)?.name ?? id
export const placeOf = (set: CharacterSet, id: string) => set.places.find((p) => p.id === id)

// ── 인물 시트의 줄 (시안 SheetView의 rowsOf를 순수 함수로) ──
export type SheetRow = { group: string; label: string; value: string; sources: string[]; since?: SceneOrder }

export function sheetRows(c: Character): SheetRow[] {
  const one = (group: string, label: string, v: Sourced): SheetRow => ({ group, label, value: v.value, sources: v.sources })
  const many = (group: string, label: string, vs: Changing): SheetRow[] =>
    vs.map((v, i) => ({ group, label: i === 0 ? label : `${label} (바뀜)`, value: v.value, sources: v.sources, since: v.since }))
  return [
    one('어떤 사람인가', '나이', c.age),
    ...many('어떤 사람인가', '생김새', c.look),
    one('어떤 사람인가', '말투', c.voice),
    { group: '어떤 사람인가', label: '말투 예문', value: c.voiceSamples.value.map((s) => `“${s}”`).join(' '), sources: c.voiceSamples.sources },
    one('어떤 사람인가', '버릇', c.habit),
    ...many('무엇을 원하나', '목표', c.goal),
    ...many('무엇을 원하나', '두려움', c.fear),
  ]
}

/** 자료에 기댄 칸 수: 출처 가운데 "지어냄"이 아닌 것이 하나라도 있는 줄. 출처가 없는 줄은 기대지 않은 칸 */
export function groundedCount(set: CharacterSet, rows: SheetRow[]) {
  const invented = new Set(set.sources.filter((s) => s.kind === 'invented').map((s) => s.id))
  return rows.filter((r) => r.sources.some((id) => !invented.has(id))).length
}
