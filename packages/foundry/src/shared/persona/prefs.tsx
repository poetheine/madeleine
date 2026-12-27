import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { getJson, putJson } from '../api'
import { useOwnPersona, usePersonas, type PersonaDef } from './model'

// 내 페르소나 고름 (docs/spec/spec-persona-admin.md): 배지 메뉴에 보일 것 · 순서. DB portal.personas (API /api/portal/personas)
// 줄이 없는 페르소나 = 켬, 정의 순서 뒤. API에 닿지 못하면 모두 보인다 (메뉴가 비지 않게)

export type PersonaPref = { id: string; enabled: boolean; position: number; isDefault: boolean }

type PrefsState = { prefs: PersonaPref[] | null; error: string | null; save: (next: PersonaPref[]) => Promise<void>; reload: () => void }
const PrefsContext = createContext<PrefsState>({ prefs: null, error: null, save: async () => undefined, reload: () => undefined })

// off = 읽지 않는다 — 페르소나를 쓰지 않는 페이지(떠 있는 앱의 투명 창)는 열쇠가 없어 401만 남는다
export function PersonaPrefsProvider({ children, off = false }: { children: ReactNode; off?: boolean }) {
  const [prefs, setPrefs] = useState<PersonaPref[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const turn = useRef(0) // 나중에 부른 것의 답만 받는다. 늦게 온 읽기가 방금 저장한 것을 옛 값으로 덮지 않게
  const reload = useCallback(() => {
    const mine = ++turn.current
    getJson<PersonaPref[]>('/api/portal/personas').then(
      (p) => {
        if (turn.current !== mine) return
        setPrefs(p)
        setError(null)
      },
      (e: unknown) => turn.current === mine && setError(e instanceof Error ? e.message : String(e)),
    )
  }, [])
  useEffect(() => {
    if (!off) reload()
  }, [off, reload])
  const save = useCallback(async (next: PersonaPref[]) => {
    const saved = await putJson<PersonaPref[]>('/api/portal/personas', next)
    turn.current++ // 저장된 뒤에 올린다 — 저장하지 못했으면 앞서 부른 읽기가 그대로 쓰인다
    setPrefs(saved)
    setError(null)
  }, [])
  const value = useMemo(() => ({ prefs, error, save, reload }), [prefs, error, save, reload])
  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>
}

export const usePersonaPrefs = () => useContext(PrefsContext)

export type PersonaChoice = { persona: PersonaDef; enabled: boolean; isDefault: boolean }

// 정의 목록에 고름을 얹은 것: 정한 순서 → 그다음 고름이 없는 것(정의 순서)
export function orderedPersonas(list: PersonaDef[], prefs: PersonaPref[] | null): PersonaChoice[] {
  const byId = new Map((prefs ?? []).map((p) => [p.id, p]))
  return list
    .map((persona, i) => {
      const p = byId.get(persona.id)
      return { persona, enabled: p ? p.enabled : true, isDefault: p?.isDefault ?? false, rank: p ? p.position : 10_000 + i }
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ persona, enabled, isDefault }) => ({ persona, enabled, isDefault }))
}

// 기본 페르소나 (처음 들어올 때 · 모르는 주소일 때 열림): "기본"으로 정한 것 → 없으면 메뉴 맨 위(켠 것 중 첫째) → 그것도 없으면 정의의 첫째
export function defaultPersona(list: PersonaDef[], prefs: PersonaPref[] | null): PersonaDef {
  const ordered = orderedPersonas(list, prefs)
  return (ordered.find((x) => x.isDefault && x.enabled) ?? ordered.find((x) => x.enabled) ?? ordered[0]).persona
}

// 배지 메뉴에 보일 것: 켠 것 + 지금 보고 있는 것(꺼져 있어도, hidden 표시)
export function useMenuPersonas(): { persona: PersonaDef; hidden: boolean; isDefault: boolean }[] {
  const list = usePersonas()
  const current = useOwnPersona()
  const { prefs } = usePersonaPrefs()
  return orderedPersonas(list, prefs)
    .filter((x) => x.enabled || x.persona.id === current.id)
    .map((x) => ({ persona: x.persona, hidden: !x.enabled, isDefault: x.isDefault }))
}
