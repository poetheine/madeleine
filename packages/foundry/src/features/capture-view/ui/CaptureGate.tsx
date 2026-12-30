import type { ReactNode } from 'react'
import { useMock } from '../../../shared/lib'

// 덮개 (plan-capture-safe 정한 것 13 · 용어 사전 "덮개"): 갈무리 보기를 켰을 때 "갈무리 준비됨"이 아닌 화면의 본문 자리. 본문을 그리지 않는다 — 가려 놓고 밑에서 그리지 않고, 요청도 안 나간다.
// 끄면 본문을 새로 그린다 (켜기 전 화면 상태는 날아갈 수 있다). 시안 공간의 늘 켬(forced)은 덮지 않는다 — 지어낸 자료뿐
export const COVER_TEXT = '갈무리 보기 — 이 화면은 아직 갈무리 보기를 모른다 · 본문 숨김'

export function CaptureCover() {
  return (
    <div className="page">
      <p className="capture-cover" role="note" data-capture-cover>
        {COVER_TEXT}
      </p>
    </div>
  )
}

// cover = 본문 밖의 자리(화면이 준 옆 패널의 몸)에 덮개 대신 세울 것
export function CaptureGate({ ready, cover = <CaptureCover />, children }: { ready: boolean; cover?: ReactNode; children: ReactNode }) {
  const { on, forced } = useMock()
  if (!on || forced || ready) return <>{children}</>
  return <>{cover}</>
}
