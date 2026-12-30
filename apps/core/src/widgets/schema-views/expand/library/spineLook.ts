import { useSyncExternalStore } from 'react'
import { browserKey } from '@madeleine/browser-keys'

// 우리가 그린 책등에 무엇을 적고 무늬를 넣을까 (이슈 #211, docs/plan/plan-book-info.md 2 · 3절). 고르는 자리는 설정 › 책장(widgets/library-settings)이고 이 브라우저에만 남는다 — 칸마다 낱말 하나, 책에 관한 글은 들지 않는다

export const SPINE_TEXTS = ['title', 'author', 'publisher'] as const // author = 제목과 지은이 · publisher = 제목과 출판사
export type SpineText = (typeof SPINE_TEXTS)[number]
export type SpineLook = { text: SpineText; art: boolean }

export const SPINE_TEXT_KEY = browserKey('library.spine-text')
export const SPINE_ART_KEY = browserKey('library.spine-art')

const FIRST: SpineLook = { text: 'author', art: false } // 처음 값 (기획안 2절 · 12절의 정함)

type Area = () => Pick<Storage, 'getItem' | 'setItem'>
const local: Area = () => window.localStorage

// 모르는 낱말 · 막힌 저장소는 처음 값으로
export function readSpineLook(area: Area): SpineLook {
  try {
    const [text, art] = [area().getItem(SPINE_TEXT_KEY), area().getItem(SPINE_ART_KEY)]
    return { text: SPINE_TEXTS.find((t) => t === text) ?? FIRST.text, art: art === 'on' || (art !== 'off' && FIRST.art) }
  } catch {
    return FIRST
  }
}

// 바뀐 칸만 적는다. 기억했으면 참
export function keepSpineLook(area: Area, change: Partial<SpineLook>): boolean {
  try {
    if (change.text !== undefined) area().setItem(SPINE_TEXT_KEY, change.text)
    if (change.art !== undefined) area().setItem(SPINE_ART_KEY, change.art ? 'on' : 'off')
    return true
  } catch {
    return false // 기억 못 해도 이 화면에서는 듣는다
  }
}

const listeners = new Set<() => void>()
let now: SpineLook | null = null
const show = (look: SpineLook) => {
  now = look
  for (const cb of listeners) cb()
}
// 다른 창에서 바꾸면 켜 둔 책장도 따라 바뀐다. key null = 저장소를 통째로 비움
const onOther = (e: StorageEvent) => {
  if (e.key === null || e.key === SPINE_TEXT_KEY || e.key === SPINE_ART_KEY) show(readSpineLook(local))
}
const subscribe = (cb: () => void) => {
  if (!listeners.size) window.addEventListener('storage', onOther)
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
    if (!listeners.size) window.removeEventListener('storage', onOther)
  }
}

const spineLook = () => (now ??= readSpineLook(local))
export function setSpineLook(change: Partial<SpineLook>): boolean {
  const kept = keepSpineLook(local, change)
  show({ ...spineLook(), ...change })
  return kept
}
export const useSpineLook = () => useSyncExternalStore(subscribe, spineLook)
