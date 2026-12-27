import { useCallback, useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import { personaOf, usePersonaListState, usePersonas, type PersonaDef } from './model'
import { defaultPersona, usePersonaPrefs, type PersonaPref } from './prefs'
import { useRestored } from './restored'
import { choosePersona, chooseSituation, leaveSituation, pinTab, readPersonaId, readSituationId, type Area } from './tab'

// "지금 페르소나" = 이 탭에서 마지막으로 고른 값 (docs/plan/plan-memo-list.md 4절 — docs/spec/spec-entrance-modeling.md 3-1절 정한 것 6 ~ 10을 탭마다로 바꿈).
// 읽기 · 쓰기가 모두 이 파일(저장 규칙은 tab.ts)에만 있다 — `/`가 보내는 곳 · 메모 · 모르는 주소가 어긋나지 않게 (정한 것 9).
// 탭의 값은 세션 저장소, 마지막에 고른 값(새 탭의 씨앗)은 localStorage. 값은 페르소나 id 하나뿐. 서버 · DB · 쿠키에는 적지 않는다 (로컬 UI 상태다)

const session: Area = () => window.sessionStorage
const local: Area = () => window.localStorage

export const loadCurrentPersonaId = () => readPersonaId(session, local)

export const saveCurrentPersonaId = (id: string) => choosePersona(session, local, id)

// 마지막에 있던 상황 (없으면 null = 페르소나에 있었다). 있고 쓰는 중인지는 부르는 쪽이 본다
export const loadSituationId = () => readSituationId(session, local)
export const saveSituationId = (id: string) => chooseSituation(session, local, id)
// 페르소나의 기억은 그대로 두고 상황에서만 나온다 — 돌아갈 페르소나를 아직 모를 때 (useOwnUnread)
export const forgetSituationId = () => leaveSituation(session, local)

// 저장된 id → 페르소나. 값이 없거나 모르는 id면 기본 페르소나 (정한 것 10 — 지워도 깨지지 않게)
export function currentPersona(list: PersonaDef[], prefs: PersonaPref[] | null, id: string | null): PersonaDef {
  return list.find((p) => p.id === id) ?? defaultPersona(list, prefs)
}

// 주소가 페르소나를 가리키지 않는 화면(`/` · 메모)이 쓰는 길: 이 탭의 페르소나.
// 물려받은 값은 읽는 순간 이 탭에 고정한다 (모르는 id · 기본 페르소나는 고정하지 않는다 — 고른 적이 없는 값이다).
// settled: 기본 페르소나가 아직 정해지지 않은 동안(고름이나 만든 페르소나를 API에서 읽는 중)만 거짓
export function useCurrentPersona(): { persona: PersonaDef | undefined; settled: boolean } {
  const list = usePersonas()
  const listed = usePersonaListState() !== 'loading'
  const { prefs, error } = usePersonaPrefs()
  const [id, setId] = useState<string | null>(loadCurrentPersonaId)
  useRestored(useCallback(() => setId(loadCurrentPersonaId()), []))
  const known = id !== null && list.some((p) => p.id === id)
  useEffect(() => {
    if (known) pinTab(session, id)
  }, [known, id])
  // 저장된 값이 없는 동안은 기본 페르소나를 따라간다 (고름을 API에서 읽는 중이면 그 답에 맞춰 바뀐다)
  return { persona: list.length > 0 ? currentPersona(list, prefs, id) : undefined, settled: known || (listed && (prefs !== null || error !== null)) }
}

// 껍데기가 쓰는 길: 페르소나 화면이 열릴 때 그 페르소나를 적는다 (정한 것 8-①) — 탭의 값과 다르면 주소가 이긴다 (plan-memo-list.md 4-4절).
// 주소가 Lens를 가리키지 않으면(/cns/dev/ligand처럼 지금 페르소나의 틀을 빌린 화면) 적지 않는다 — 빌린 값을 기억에 덮어쓰지 않게
export function useRememberPersona(enabled = true) {
  const list = usePersonas()
  const { pathname } = useLocation()
  const id = personaOf(list, pathname)?.id
  const remember = useCallback(() => {
    if (enabled && id) saveCurrentPersonaId(id)
  }, [enabled, id])
  useEffect(remember, [remember])
  useRestored(remember)
}
