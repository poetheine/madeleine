import { baseOf, COMMON_SCREENS, resolveActivity, type PersonaDef } from '@madeleine/foundry/persona'
import type { Edition } from '../edition'
import type { PersonaSpec } from './spec/types'

// 이 판에 내놓을 것 고르기 (../edition.ts). 기준은 하나다: 누르면 되는가. 순수 함수이고, 스위치가 꺼져 있으면 받은 것을 그대로 돌려준다

// ── 데이터로 만드는 페르소나 ── 활동과 옆 패널에서 그릴 화면이 없는 길을 뺀다.
// screens = 정의 파일이 그린다고 선언된 주소 (always.tsx shells, 자리 표기). 화면이 생겨 거기에 적히면 저절로 다시 나온다
export function specsFor(specs: readonly PersonaSpec[], screens: readonly string[], edition: Edition): PersonaSpec[] {
  const list = edition.personas ? specs.filter((s) => edition.personas!.includes(s.id)) : [...specs]
  if (!edition.onlyWorking) return list
  return list.map((spec) => {
    const base = baseOf(spec)
    const opens = new Set([...screens.map((p) => p.replace('<앱>', `/${spec.app}`)), ...COMMON_SCREENS.map((s) => `${base}/${s.path}`)])
    const works = (path: string) => opens.has(resolveActivity(path, `${base}/${spec.scope.items[0].id}`, base))
    const [first, ...rest] = spec.activities // 첫 활동은 깊이 2의 첫 화면이라 늘 있다
    const activities = [first, ...rest.filter((a) => works(a.path))]
    // 활동이 빠졌으면 깊이 2의 곁글은 이 판에 없는 것까지 말하는 글이라 뺀다 (회사 "저장소 · 이슈 · 팀")
    const scope = activities.length < spec.activities.length ? { ...spec.scope, items: spec.scope.items.map(({ note: _note, ...i }) => i) } : spec.scope
    const sideMore = spec.sideMore?.map((g) => ({ ...g, items: g.items.filter((i) => works(i.path)) })).filter((g) => g.items.length > 0)
    const next = { ...spec, scope, activities, side: { ...spec.side, items: spec.side.items.filter((i) => works(i.path)) }, ...(sideMore && { sideMore }) }
    // 맡는 영역을 나누는 일은 영역이 둘은 있어야 뜻이 있다
    if (!spec.settings?.areas || activities.filter((a) => a.area).length > 1) return next
    const { areas: _areas, ...settings } = spec.settings
    return { ...next, settings, ...(spec.messages && { messages: spec.messages.filter((m) => m.needs !== 'areas') }) }
  })
}

// ── 모든 페르소나의 정의 ──
export function personasFor(defs: readonly PersonaDef[], edition: Edition): PersonaDef[] {
  const order = edition.personas
  const list = order ? defs.filter((d) => order.includes(d.id)).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)) : [...defs]
  return edition.onlyWorking ? list.map((d) => working(d, edition.hide)) : list
}

function working(def: PersonaDef, hide: readonly string[]): PersonaDef {
  const ready = <T extends { ready: boolean }>(list: T[]) => list.filter((x) => x.ready)
  const { useActivities } = def
  return {
    ...def,
    activities: ready(def.activities),
    ...(def.endActivities && { endActivities: ready(def.endActivities) }),
    ...(useActivities && { useActivities: () => ready(useActivities()) }),
    tabs: ready(def.tabs),
    scope: { ...def.scope, items: def.scope.items.filter((i) => !hide.includes(i.to)), addLabel: null },
    // 출처가 우리 문서(docs/)면 말풍선을 달지 않는다 — 이 판에는 그 문서가 없다
    ...(def.messages && { messages: def.messages.map(({ source, ...m }) => (source && !source.startsWith('docs/') ? { ...m, source } : m)) }),
  }
}
