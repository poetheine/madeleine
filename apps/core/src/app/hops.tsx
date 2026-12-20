import { Navigate, useLocation } from 'react-router'
import { EmptyContentPage } from '@/pages/empty'
import { SchemaPage } from '@/pages/schema-page'
import { currentPersona, loadCurrentPersonaId, memoTo, orderedPersonas, useCurrentPersona, usePersona, usePersonaPrefs, usePersonas } from '@madeleine/foundry/persona'

// 주소를 옮기거나 받아내는 것 (화면이 아니다). 거는 주소는 always.tsx

// 모르는 주소 → **지금 페르소나**로 보내기 (`/`와 같은 곳으로).
// 고름을 읽는 동안은 기다린다 (작가로 갔다가 다시 튀지 않게). 기억이 없거나 모르는 id면 기본 페르소나로
export function DefaultRedirect() {
  const list = usePersonas()
  const { prefs, error } = usePersonaPrefs()
  if (prefs === null && !error) return <p className="muted">읽는 중…</p>
  return <Navigate to={currentPersona(list, prefs, loadCurrentPersonaId()).home} replace />
}

// 앱만 친 주소 (/cns · /gliam, docs/plan/plan-route-rule.md 정한 것 6): 지금 페르소나가 그 앱의 Lens면 그 홈, 아니면 그 앱의 첫 Lens(배지 메뉴의 차례, 켠 것 먼저) 홈.
// 첫 Lens는 고름(차례)에 달려 있어 고름을 읽는 동안은 기다린다. 넘기기만 하고 기억에는 적지 않는다 (껍데기 밖)
export function AppHop() {
  const app = useLocation().pathname.split('/')[1]
  const list = usePersonas()
  const { prefs, error } = usePersonaPrefs()
  const now = list.find((p) => p.id === loadCurrentPersonaId())
  if (now?.app === app) return <Navigate to={now.home} replace />
  if (prefs === null && !error) return <p className="muted">읽는 중…</p>
  const inApp = orderedPersonas(list, prefs).filter((c) => c.persona.app === app)
  const target = (inApp.find((c) => c.enabled) ?? inApp[0])?.persona ?? currentPersona(list, prefs, loadCurrentPersonaId())
  return <Navigate to={target.home} replace />
}

// Lens 없는 메모 주소 (/cns/memo): 이 탭의 페르소나의 메모로, 셸 없이. 기록에 남기지 않아 뒤로 가기에 걸리지 않는다
export function MemoHop() {
  const { persona, settled } = useCurrentPersona()
  if (!persona || !settled) return <p className="muted">읽는 중…</p>
  return <Navigate to={`${memoTo(persona.base)}?only=memo`} replace />
}

// 작가 밖 페르소나의 화면: 페이지 스키마가 있는 주소면 그 화면 (부모), 없으면 빈 화면. 제목은 지금 활동 이름
export function PersonaEmpty() {
  const { pathname } = useLocation()
  const persona = usePersona()
  const empty = <EmptyContentPage title={persona.titleOf?.(pathname) ?? persona.label} app={persona.brand === 'Gliam' ? persona.label : persona.brand} href={persona.externalUrl} />
  if (!persona.pages) return empty
  return <SchemaPage persona={persona.pages.persona} route={persona.pages.routeOf(pathname)} fallback={empty} />
}
