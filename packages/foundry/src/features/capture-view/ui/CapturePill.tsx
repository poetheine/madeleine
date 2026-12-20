import { Icon } from '@madeleine/icons'
import { useMock } from '../../../shared/lib'

// 갈무리 보기의 표지 = 상태바의 알약 하나 (plan-capture-safe 정한 것 2 — 테두리 · 화면 전체 띠 없음, 갈무리에 찍혀도 "가짜 값" 표시가 된다).
// 옛 "목업 표시 중" 한 줄 알림을 품는다. 글 + 아이콘 (색만이 아님)
export function CapturePill() {
  const { on, tabOnly } = useMock()
  if (!on) return null
  return (
    <span className="status-bar__item" role="status">
      <span className="capture-pill" title={`화면 값만 가짜 · 가림 (DB · 파일은 그대로, 고치기 막힘)${tabOnly ? ' — 이 브라우저에 기억하지 못했다: 새로 고치면 꺼진다' : ''}`}>
        <Icon name="camera" />
        갈무리 보기{tabOnly && ' · 이 탭에서만'}
      </span>
    </span>
  )
}

// 집중 모드의 알약: 셸은 집중 모드에서 상태바를 투명(opacity 0 · visibility hidden)하게 숨긴다 — 투명도는 자식이 되살릴 수 없어서,
// 켬일 때만 상태바 밖(셸 틀의 after 자리)에 같은 알약을 화면 왼쪽 아래에 따로 띄운다. 끔이면 아무것도 없다 (집중 모드의 "끔")
export function CaptureFocusPill({ focus }: { focus: boolean }) {
  const { on, tabOnly } = useMock()
  if (!on || !focus) return null
  return (
    <span className="capture-pill capture-pill--focus" role="status" data-capture-focus-pill>
      <Icon name="camera" />
      갈무리 보기{tabOnly && ' · 이 탭에서만'}
    </span>
  )
}
