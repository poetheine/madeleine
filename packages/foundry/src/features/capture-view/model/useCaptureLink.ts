import type { MouseEvent } from 'react'
import { useNavigate } from 'react-router'
import { captureAddress, useMock } from '../../../shared/lib'

// 식별자가 든 앱 안 고리 (책 · 글 · 묶음): 켬이면 href는 촬영용 주소(마우스를 올리면 브라우저 아래에 뜨는 주소에도 실제 id가 없게, plan-capture-safe 4절 49),
// 누르면 실제 주소로 옮긴다(주소창은 CaptureAddress가 곧바로 촬영용으로 덮는다). 새 탭 · 새 창으로 열기(가운데 · ⌘ · Ctrl · Shift)는 촬영용 주소로 열린다.
// 끔이면 to 그대로 — 끈 화면은 지금과 같다. 시안 공간(/cns/dev/plan)의 늘 켬도 그대로
export type CaptureLinkProps = { to: string; onClick?: (e: MouseEvent<HTMLAnchorElement>) => void }

export function useCaptureLink(): (to: string) => CaptureLinkProps {
  const { on, forced } = useMock()
  const navigate = useNavigate()
  return (to) => {
    if (!on || forced) return { to } // 시안 공간의 늘 켬은 지어낸 자료뿐이라 지금 그대로
    const path = to.split(/[?#]/)[0]
    const shown = captureAddress(path)
    if (shown === null) return { to }
    return {
      to: shown,
      onClick: (e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        navigate(to)
      },
    }
  }
}
