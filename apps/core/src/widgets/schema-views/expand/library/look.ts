import type { Swatch } from '@madeleine/foundry/ui'
import type { Book } from '../libraryRows'

// 적은 자료에서 그럴듯한 책을 만드는 셈 (docs/plan/plan-bookshelf.md 4-4절). 같은 책은 어디서나 같은 모습이고, 모습은 적어 두지 않는다 — 작가가 고른 바탕색과 글자색만 책의 칸에 있다 (docs/plan/plan-book-info.md 16-5절)

// 바탕 · 무늬 둘. 글자색은 적지 않는다 — inkOn이 검정 · 흰색 가운데 더 또렷한 쪽을 고른다
export const CLOTHS = [
  ['#e5322d', '#ffd23f', '#7d1010'],
  ['#f26b3a', '#fff1dc', '#1f4e8c'],
  ['#ff9f1c', '#c1121f', '#fff3c4'],
  ['#ffd400', '#1a1a1a', '#e5322d'],
  ['#f6ee9b', '#2a9d5c', '#e76f51'],
  ['#c5e84d', '#1f5c3a', '#ffffff'],
  ['#2e9f4e', '#f7e463', '#0e4a2a'],
  ['#12594a', '#e8b04a', '#bfe3c8'],
  ['#58d0c4', '#f25f5c', '#0b4f6c'],
  ['#9bd7f0', '#1d4e9e', '#ffe066'],
  ['#1f63e0', '#ffffff', '#ffcf33'],
  ['#1c2b5a', '#f28482', '#8ecae6'],
  ['#6a3fb5', '#f9c80e', '#e0c3fc'],
  ['#cdb4f0', '#5b2a86', '#ff8fab'],
  ['#f58ac0', '#7a1f4f', '#fff0a8'],
  ['#ffffff', '#e5322d', '#1c2b5a'],
  ['#ffffff', '#2e9f4e', '#ffcf33'],
  ['#fbf7ee', '#1f63e0', '#f28482'],
  ['#f3efe6', '#3a3a3a', '#f26b3a'],
  ['#1a1a1c', '#f7e463', '#e5322d'],
] as const

// 책의 높이(mm). 흔한 판형이 자주 나오게 거듭 적는다
const HEIGHTS = [225, 225, 210, 210, 188, 188, 200, 215] as const

export const ARTS = 11 // Faces.tsx의 무늬 수 (시험이 견준다)
const FONTS = 3

export type Look = { cloth: number; h: number; t: number; art: number; font: number }

// 제목 + 지은이 → 씨앗 (FNV-1a). 빈칸 · 대소문자의 차이는 같은 책으로 본다
function seedOf(book: Pick<Book, 'title' | 'author'>): number {
  let h = 0x811c9dc5
  for (const c of `${book.title}|${book.author}`.normalize('NFC').toLowerCase().replace(/\s+/g, '')) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193)
  return h >>> 0
}

// 씨앗 하나에서 서로 얽히지 않는 수 여럿 (mulberry32)
function dice(seed: number) {
  let a = seed
  return (n: number) => {
    a = (a + 0x6d2b79f5) >>> 0
    let x = Math.imul(a ^ (a >>> 15), 1 | a)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) % n
  }
}

// 두께(mm 눈금): 실제 종이보다 두 배쯤 두껍게 — 제목이 들어가야 한다. 쪽수를 모르면 보통 두께
const PAGES_UNKNOWN = 280
const thickness = (pages: number | null) => Math.round(Math.min(56, Math.max(24, 12 + (pages || PAGES_UNKNOWN) * 0.052)))

export function lookOf(book: Pick<Book, 'title' | 'author' | 'pages'>): Look {
  const roll = dice(seedOf(book))
  const cloth = roll(CLOTHS.length)
  const h = HEIGHTS[roll(HEIGHTS.length)]
  return { cloth, h: h - roll(7), t: thickness(book.pages), art: roll(ARTS), font: roll(FONTS) }
}

// 바탕 위의 글자색: 검정과 흰색 가운데 대비가 큰 쪽 (어느 바탕이든 4.5를 넘는다)
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
export const inkOn = (hex: string) => (contrast(hex, '#000000') > contrast(hex, '#ffffff') ? '#000000' : '#ffffff')

// 책 한 권의 색: 고른 것이 있으면 그것, 없으면 저절로. 책등과 표지가 함께 쓴다.
// 바탕을 골랐으면 무늬는 글자색을 옅게 섞어 그린다 — 표의 무늬 색은 저절로의 바탕과 짝이라 다른 바탕에서 묻힐 수 있다
export type ColorBook = Pick<Book, 'title' | 'author'> & Partial<Pick<Book, 'coverColor' | 'inkColor'>>
export type Colors = { cloth: string; ink: string; a: string; b: string }
export function colorsOf(book: ColorBook): Colors {
  const [own, a, b] = CLOTHS[lookOf({ ...book, pages: null }).cloth]
  const cloth = book.coverColor || own
  const ink = (book.coverColor && book.inkColor) || inkOn(cloth)
  return book.coverColor ? { cloth, ink, a: blend(cloth, ink, 0.2), b: blend(cloth, ink, 0.4) } : { cloth, ink, a, b }
}
const blend = (from: string, to: string, part: number) =>
  `#${[1, 3, 5].map((i) => Math.round(parseInt(from.slice(i, i + 2), 16) * (1 - part) + parseInt(to.slice(i, i + 2), 16) * part).toString(16).padStart(2, '0')).join('')}`

// 고치는 동안의 두 색 (16-5절): 글자색만 고르면 그때의 바탕색도 함께 적는다 — 제목을 고쳐 저절로의 바탕이 바뀌어도 글자가 묻히지 않는다. 바탕을 저절로로 되돌리면 글자색도 비운다
export function pairColors<F extends Record<string, unknown>>(next: F, before: Record<string, unknown>): F {
  if (next.coverColor || !next.inkColor) return next
  return before.coverColor ? { ...next, inkColor: '' } : { ...next, coverColor: colorsOf({ title: String(next.title ?? ''), author: String(next.author ?? '') }).cloth }
}

// 늘어놓은 색. 바탕은 책등의 색에서 흰색 둘을 하나로
const NAMES = ['빨강', '주황', '귤색', '노랑', '연노랑', '연두', '초록', '짙은 초록', '청록', '하늘', '파랑', '남색', '보라', '연보라', '분홍', '흰색', '', '미색', '모래', '먹색']
export const COVER_SWATCHES: Swatch[] = CLOTHS.flatMap(([css], i) => (NAMES[i] ? [{ value: css, label: NAMES[i], css }] : []))
export const INK_SWATCHES: Swatch[] = [['#000000', '검정'], ['#ffffff', '흰색'], ['#ffd400', '노랑'], ['#7d1010', '짙은 빨강'], ['#1c2b5a', '남색']].map(([css, label]) => ({ value: css, label, css }))
export const READS = 4.5 // 글자와 바탕의 대비가 이보다 낮으면 알린다
