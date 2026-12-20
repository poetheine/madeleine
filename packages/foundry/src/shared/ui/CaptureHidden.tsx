import { HIDDEN_TEXT } from '../lib'

// 갈무리 보기에서 자유 글 칸(메모 · 세션 본문)을 숨긴 자리의 한 줄 (plan-capture-safe 정한 것 8 (가)).
// 칸 자체를 그리지 않는다 — 숨긴 동안 쳐서 저장된 글을 덮어쓰는 길이 없게. what: 무엇을 숨겼나 (읽어 주는 이름)
export function CaptureHidden({ what }: { what: string }) {
  return (
    <p className="capture-hidden" data-capture-hidden>
      {HIDDEN_TEXT} — {what}
    </p>
  )
}
