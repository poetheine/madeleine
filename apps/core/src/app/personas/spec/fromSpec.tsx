import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { getSingle, type Row } from '@/entities/page-data'
import { baseOf, isCommonPath, resolveActivity, type PersonaDef, type ScopeItem } from '@madeleine/foundry/persona'
import { DATA_CHANGED } from '@/widgets/schema-views'
import { SideGroups } from '../../side-groups'
import { isMyPersonaId } from '@schemas/my-persona-schema'
import type { PersonaSpec } from './types'
import { PRODUCT_NAME } from '@/shared/config'

// 껍데기 스키마(PersonaSpec) → 껍데기가 읽는 정의(PersonaDef).
// 활동 · 깊이 2 · 옆 패널 · 탭 · 상태바가 전부 데이터에서 나온다 (design-persona-switch.md 5절 3, Schema-driven의 다음 걸음)
// 주소: <base>/<깊이 2>/<route>. route가 페이지 스키마의 route와 맞으면 그 화면 (spec.pages), 아니면 빈 화면
// 설정(spec.settings): 그 표의 줄 하나를 읽어 이름(엄마 · 아빠)과 맡는 영역(활동 흐림)에 쓴다

// 홈 선언(schemas/pages/<id>/home.json)이 있는 페르소나 — 파일 이름만 본다 (내용은 API가 준다)
const WITH_HOME = new Set(Object.keys(import.meta.glob('../../../../../../schemas/pages/*/home.json')).map((f) => f.split('/').at(-2)))

export function fromSpec(spec: PersonaSpec): PersonaDef {
  const base = baseOf(spec)
  const items: ScopeItem[] = spec.scope.items.map((s) => ({
    id: s.id,
    label: s.label,
    note: s.note,
    badge: s.badge ?? s.label.slice(0, 1),
    badgeClass: 'side-title__badge--spec',
    to: `${base}/${s.id}`,
  }))
  const scopeOf = (pathname: string) => items.find((s) => pathname === s.to || pathname.startsWith(`${s.to}/`)) ?? items[0]
  const routeOf = (pathname: string) => {
    const tail = pathname.slice(base.length + 1)
    if (tail === '' || isCommonPath(tail)) return tail // 공통 화면의 아직 없는 꼬리 (/ceo/keywords/recent)
    // 깊이 2 아래만 그 뒤를 자른다. 그 밖의 주소는 '/'를 남겨 어느 route와도 맞지 않게 — scopeOf는 못 찾으면 첫 깊이 2를 주므로, 길이만큼 자르면 짧은 주소가 홈('')이 된다
    const at = scopeOf(pathname).to
    return pathname === at || pathname.startsWith(`${at}/`) ? pathname.slice(at.length + 1) : `/${tail}`
  }
  const [first, ...rest] = spec.activities
  const sideGroups = [spec.side, ...(spec.sideMore ?? [])] // 옆 패널의 묶음 모두 (첫 묶음 = side)

  // 지금 주소 → 활동 이름 (+ 옆 패널 항목 이름)
  const titleOf = (pathname: string) => {
    const tail = routeOf(pathname).split('/')
    const activity = spec.activities.find((a) => a.path === (tail[0] ?? ''))
    const group = sideGroups.find((g) => g.items.some((i) => i.path === tail.join('/')))
    const side = group?.items.find((i) => i.path === tail.join('/'))
    // 옆 패널 항목이 활동 아래가 아니면 (예: 과목) 옆 패널 이름을 머리로
    return [activity?.label ?? (group ? group.label : first.label), side?.label].filter(Boolean).join(' · ')
  }

  // ── 설정 (줄 하나) ──
  const SettingsContext = createContext<Row | null>(null)
  function SettingsProvider({ children, paused = false }: { children: ReactNode; paused?: boolean }) {
    const [row, setRow] = useState<Row | null>(null)
    useEffect(() => {
      if (!spec.settings || paused) return
      const table = spec.settings.table
      const load = () => getSingle(table).then(setRow, () => undefined) // 다시 읽지 못하면 있던 것을 그대로 둔다
      load()
      const onChange = (e: Event) => (e as CustomEvent<{ table: string }>).detail?.table === table && load()
      window.addEventListener(DATA_CHANGED, onChange)
      return () => window.removeEventListener(DATA_CHANGED, onChange)
    }, [paused])
    return <SettingsContext.Provider value={row}>{children}</SettingsContext.Provider>
  }
  const useSettings = () => useContext(SettingsContext)
  const roleLabel = (row: Row | null) => {
    const role = spec.settings?.role
    const v = role && row ? row[role.key] : null
    return (typeof v === 'string' && role?.labels[v]) || spec.label
  }

  const baseActivities = [
    { label: first.label, icon: first.icon, ready: true, end: true }, // 첫 활동 = 깊이 2의 첫 화면
    ...rest.map((a) => ({ to: a.path, label: a.label, icon: a.icon, ready: true })),
  ]

  // 맡는 영역 목록 (설정 줄의 areas 필드). 못 읽었으면 null = 모두 맡는 것으로
  function useAreas() {
    const row = useSettings()
    const key = spec.settings?.areas
    return key && row && Array.isArray(row[key]) ? (row[key] as string[]) : null
  }

  // 맡지 않는 영역 — 활동 막대의 "(맡지 않음)"과 같은 판단. 페르소나 홈이 그 섹션 대신 맨 아래 한 줄로 (plan-persona-home.md 3-4절)
  function useOffAreas() {
    const areas = useAreas()
    if (!areas) return []
    return spec.activities.flatMap((a) => (a.area && !areas.includes(a.area) ? [{ area: a.area, label: a.label }] : []))
  }

  // 맡지 않는 영역의 활동은 흐리게 (눌러서 갈 수는 있음)
  function useActivities() {
    const areas = useAreas()
    if (!areas) return baseActivities
    return baseActivities.map((a, i) => {
      const area = spec.activities[i].area
      return area && !areas.includes(area) ? { ...a, muted: true, label: `${a.label} (맡지 않음)` } : a
    })
  }

  function SideBody({ pathname, scope }: { pathname: string; scope: ScopeItem }) {
    const groups = sideGroups.map((g) => ({ label: g.label, items: g.items.map((i) => ({ label: i.label, to: resolveActivity(i.path, scope.to, base) })) }))
    return <SideGroups groups={groups} pathname={pathname} />
  }

  function StatusItems() {
    const scope = scopeOf(useLocation().pathname)
    const row = useSettings()
    return (
      <>
        <span className="status-bar__item status-bar__persona" style={{ background: spec.accent }} title={`페르소나: ${spec.label}`}>
          {roleLabel(row)}
        </span>
        <span className="status-bar__item status-bar__muted">
          {spec.scope.label}: {scope.label} · {spec.pages ? '이 PC의 DB' : '데이터 없음'}
        </span>
      </>
    )
  }

  return {
    id: spec.id,
    app: spec.app,
    brand: spec.brand ?? 'Gliam',
    label: spec.label,
    badge: spec.badge,
    group: spec.group,
    accent: spec.accent,
    contentReady: false,
    titleOf,
    base,
    home: `${items[0].to}`,
    // 사용자가 만든 페르소나의 홈 선언은 파일이 아니라 코드가 준다 (schemas/my-persona-home.ts)
    // 깊이 2의 첫 화면마다 같은 홈이 뜬다 (route '' — 부모의 /parent/kids도)
    homePaths: spec.pages && (WITH_HOME.has(spec.id) || isMyPersonaId(spec.id)) ? items.map((s) => s.to) : undefined,
    scope: { label: spec.scope.label, items },
    scopeOf,
    activities: baseActivities,
    useActivities: spec.settings ? useActivities : undefined,
    useOffAreas: spec.settings?.areas ? useOffAreas : undefined,
    pages: spec.pages ? { persona: spec.id, routeOf } : undefined,
    source: spec.source ?? '데이터 apps/core/src/app/personas/spec/specs.ts',
    note: spec.note,
    messages: spec.messages ?? [{ text: spec.note, icon: 'info-circle' }],
    tabs: spec.tabs.map((name, i) => ({ key: String(i), name, ready: false })),
    SideBody,
    StatusItems,
    statusEnd: spec.privacy ? `원천: ${spec.privacy}` : PRODUCT_NAME,
    Provider: spec.settings ? SettingsProvider : undefined,
  }
}
