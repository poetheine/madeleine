// 글로벌 검색의 단축키 (plan-top-header.md 4-3절): 맥은 ⌘K, 그 밖은 Ctrl+K. 글쇠 자리(code)로 본다 — 한글 자판이어도 같은 글쇠.
// 조합 중 · Shift · Alt · 이미 다른 자리가 받은 키는 넘긴다. 집중 모드인지는 보지 않는다 (plan-focus-search.md 11-1절 3 — 집중 모드에서도 칸으로 간다)
export type ShortcutKey = Pick<KeyboardEvent, 'code' | 'shiftKey' | 'altKey' | 'metaKey' | 'ctrlKey' | 'isComposing' | 'keyCode' | 'defaultPrevented'>

export function isFindShortcut(e: ShortcutKey, mac: boolean) {
  if (e.code !== 'KeyK' || e.shiftKey || e.altKey || e.isComposing || e.keyCode === 229 || e.defaultPrevented) return false
  return mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey
}
