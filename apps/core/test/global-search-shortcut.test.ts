// 글로벌 검색 단축키 시험 (docs/plan/plan-top-header.md 4-3절 · plan-focus-search.md 11-1절 3). 돌리는 길은 related.test.ts와 같다
import { isFindShortcut, type ShortcutKey } from '../src/widgets/global-search/model/shortcut'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (v: unknown) => { toBe: (x: unknown) => void; toEqual: (x: unknown) => void }

const key = (more: Partial<ShortcutKey> = {}): ShortcutKey => ({ code: 'KeyK', shiftKey: false, altKey: false, metaKey: false, ctrlKey: false, isComposing: false, keyCode: 75, defaultPrevented: false, ...more })

describe('⌘K · Ctrl+K', () => {
  it('맥은 ⌘K, 그 밖은 Ctrl+K — 서로 바꿔 누르면 아님', () => {
    expect(isFindShortcut(key({ metaKey: true }), true)).toBe(true)
    expect(isFindShortcut(key({ ctrlKey: true }), true)).toBe(false)
    expect(isFindShortcut(key({ ctrlKey: true }), false)).toBe(true)
    expect(isFindShortcut(key({ metaKey: true }), false)).toBe(false)
    expect(isFindShortcut(key({ metaKey: true, ctrlKey: true }), true)).toBe(false)
  })
  it('글쇠 자리로 본다 — 한글 자판(ㅏ)이어도 KeyK면 같음, 다른 글쇠는 아님', () => {
    expect(isFindShortcut(key({ metaKey: true, keyCode: 75 }), true)).toBe(true)
    expect(isFindShortcut(key({ metaKey: true, code: 'KeyJ' }), true)).toBe(false)
  })
  it('Shift · Alt · 조합 중 · 이미 받은 키는 넘긴다', () => {
    for (const more of [{ shiftKey: true }, { altKey: true }, { isComposing: true }, { keyCode: 229 }, { defaultPrevented: true }]) expect(isFindShortcut(key({ metaKey: true, ...more }), true)).toBe(false)
  })
})
