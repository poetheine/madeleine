import { useEffect, useRef } from 'react'

// 글쇠 (docs/plan/plan-studio-desk.md 4-4절): 글자가 아니라 자리(event.code)를 본다 — 한글 자판에서도 듣는다.
// 글자 칸 · 버튼 · 막대에 초점이 있으면 그 자리의 원래 글쇠가 먼저다. Ctrl · ⌘ · Alt와 함께 누른 것은 받지 않는다
type Keys = { [code: string]: ((e: KeyboardEvent) => void) | undefined }
const ARROWS = /^(Arrow|Home|End|Page)/
function takes(at: Element | null, code: string): boolean {
  if (!(at instanceof HTMLElement)) return false
  if (at instanceof HTMLInputElement && at.type === 'range') return ARROWS.test(code)
  if (at.isContentEditable || at.matches('input, textarea, select')) return true
  return !!at.closest('button, summary, [role="button"], a') && (code === 'Space' || code === 'Enter')
}
export function useKeys(keys: Keys) {
  const now = useRef(keys)
  now.current = keys
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return
      if (document.querySelector('dialog[open]')) return // 펴 둔 글이 먼저 — Esc는 브라우저가 닫는다
      if (e.code !== 'Escape' && takes(document.activeElement, e.code)) return
      const act = now.current[e.code]
      if (!act) return
      e.preventDefault()
      act(e)
    }
    document.addEventListener('keydown', on)
    return () => document.removeEventListener('keydown', on)
  }, [])
}
