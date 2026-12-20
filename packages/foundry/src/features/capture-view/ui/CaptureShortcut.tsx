import { useEffect } from 'react'
import { isCaptureShortcut, isTypingTarget, useMock } from '../../../shared/lib'
import { MAC } from '../model/keys'

// 갈무리 보기 단축키 (plan-capture-safe 정한 것 2): 맥 ⌘⇧. · 그 밖 Ctrl+Shift+. — 앱 어디서나 (껍데기 밖 /memo도). 글 칸 안에서는 듣지 않는다
export function CaptureShortcut() {
  const { available, toggle } = useMock()
  useEffect(() => {
    if (!available) return
    const onKey = (e: KeyboardEvent) => {
      if (!isCaptureShortcut(e, MAC) || isTypingTarget(e.target as HTMLElement | null)) return
      e.preventDefault()
      toggle()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [available, toggle])
  return null
}
