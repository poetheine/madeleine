// 갈무리 보기 단축키의 글 (shared/lib/capture.ts isCaptureShortcut과 같은 키): 맥 ⌘⇧. · 그 밖 Ctrl+Shift+.
export const MAC = /Mac|iPhone|iPad/.test(navigator.platform)
export const KEY_TEXT = MAC ? '⌘⇧.' : 'Ctrl+Shift+.'
export const ARIA_KEYS = MAC ? 'Meta+Shift+.' : 'Control+Shift+.'
