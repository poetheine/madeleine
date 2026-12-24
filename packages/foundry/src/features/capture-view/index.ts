// 갈무리 보기 (이슈 #103, docs/plan/plan-capture-safe.md): 머리 단추 · 상태바 알약 · 단축키 · 주소창 · 식별자 고리. 켬 값과 기억은 shared/lib(MockProvider · useMock)
export { useCaptureLink, type CaptureLinkProps } from './model/useCaptureLink'
export { KEY_TEXT as CAPTURE_KEY_TEXT } from './model/keys'
export { CaptureAddress, coverHrefs, rewriteAddress } from './ui/CaptureAddress'
export { CaptureFocusPill, CapturePill } from './ui/CapturePill'
export { CaptureShortcut } from './ui/CaptureShortcut'
export { CaptureToggle } from './ui/CaptureToggle'
export { CaptureCover, CaptureGate, COVER_TEXT } from './ui/CaptureGate'
