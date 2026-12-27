import { Navigate, useLocation, useSearchParams } from 'react-router'
import { useState } from 'react'
import { SITUATION_APP } from '@schemas/situation-schema'
import { baseOf, loadSituationId, useCurrentPersona, useFreshHome } from '@madeleine/foundry/persona'
import { stayOf, useSituations } from '@/entities/situation'

// `/` = 세션 확인 자리 (docs/spec/spec-entrance-modeling.md 9절). 지금은 로그인이 없어 바로 지금 페르소나의 홈으로 보낸다.
// 로그인이 생기면 (이슈 #18) 여기에 선다 — 로그인이 이어져 있으면 지금처럼 보내고, 아니면 로그인 화면.
// 지금 페르소나: 이 탭의 값 → 마지막에 고른 값 → 기본 (고름을 읽는 동안은 기다린다). 페르소나는 저장하지 않는다 — 주소 `/`는 어느 페르소나도 가리키지 않는다
// `/?go=<공통 화면 이름>` (docs/plan/plan-route-rule.md 정한 것 7): 앱을 모르는 고리(문서 사이트 등)가 쓰는 길 — 지금 페르소나의 앞머리 뒤 그 화면으로.
// 받는 이름은 goes(이 판의 공통 화면 이름)뿐이다. 목록 밖이면 무시하고 홈으로 — 바깥 주소나 다른 꼴로 튀지 않게.
// 그 화면의 줄(open=<번호>)과 절(#labels), 넘긴 상태는 함께 옮긴다 — 상황 안의 고리가 이 길로 온다 (foundry useOwnTo)
// 마지막에 상황에 있었으면 그 상황으로 (docs/spec/spec-situations.md 5-1절). 치웠거나 없으면 마지막 페르소나로. ?go=는 늘 페르소나의 화면이다 (SI8)
export function EntrancePage({ goes = [] }: { goes?: readonly string[] }) {
  const { persona, settled } = useCurrentPersona()
  const [params] = useSearchParams()
  const { hash, state } = useLocation()
  const go = params.get('go')
  const row = /^\d+$/.exec(params.get('open') ?? '')
  const [situation] = useState(loadSituationId)
  const stay = stayOf(useSituations(), go === null ? situation : null)
  useFreshHome() // `/`로 들어오면 홈은 처음부터 (이 탭에서 펼치고 접어 둔 것을 잊는다)
  if (!persona || !settled || stay === 'wait') return <p className="muted">읽는 중…</p>
  if (stay && situation) return <Navigate to={baseOf({ id: situation, app: SITUATION_APP })} replace />
  if (go === null || !goes.includes(go)) return <Navigate to={persona.home} replace />
  return <Navigate to={{ pathname: `${persona.base}/${go}`, search: row ? `?open=${row[0]}` : '', hash }} state={state} replace />
}
