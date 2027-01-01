import type { CardLook } from '@schemas/card-look'
import { DRAWN_PARTS, pictureOf, withoutPictures } from '@schemas/card-look'
import { imageFor, paintLook, type Dots } from '@schemas/card-look-paint'
import { useSyncExternalStore, type CSSProperties } from 'react'
import type { DotsOf } from './picture'

// 카드 꾸밈을 입히기 (이슈 #264, docs/plan/plan-card-style.md 4절). 색의 셈은 schemas/card-look-paint.ts, 색을 쓰는 규칙은 ui/card-look.css

// 카드 상자에 얹을 것. null = 꾸미지 않은 카드
export type Worn = { style: CSSProperties; attrs: { 'data-look': true; 'data-look-face'?: true; 'data-look-tile'?: true; 'data-look-clear'?: true; 'data-look-back'?: true }; photo?: { print: string; image: string; hold: string } } // photo = 받아서 면에 끼울 그림 파일 (ui/LookFace.tsx)
// dotsOf = 그림의 색 (model/picture.ts). 아직 모르거나 못 풀면 그림 없이, 배경색에 맞춘 글자색으로 그린다 (CS17)
const done = new WeakMap<CardLook, { dark: boolean; dots: Dots | null; worn: Worn | null }>()
export function wear(look: CardLook | undefined, dark: boolean, dotsOf?: DotsOf, id?: string): Worn | null {
  if (!look) return null
  try {
    const image = pictureOf({ image: imageFor(look, dark) })
    const can = !!image && (('svg' in image && DRAWN_PARTS.svg) || ('print' in image && DRAWN_PARTS.file)) // 이름만 있는 파일 그림은 그리지 않는다: 확인된 것은 지문으로 온다
    const dots = can && dotsOf ? dotsOf(image, id) : null
    const was = done.get(look)
    if (was && was.dark === dark && was.dots === dots) return was.worn
    const worn = paint(dots ? look : withoutPictures(look), dark, dots, dots && image && 'print' in image ? image.print : undefined)
    done.set(look, { dark, dots, worn })
    return worn
  } catch {
    return null // 꾸밈을 그리다 난 오류는 그 카드의 꾸밈만 끈다 (CS17)
  }
}
function paint(drawn: CardLook, dark: boolean, dots: Dots | null, print?: string): Worn | null {
  if (!Object.keys(drawn).some((k) => k !== 'dark' && k !== 'veil') && typeof drawn.dark !== 'object') return null
  const p = paintLook(drawn, dark, dots ?? undefined)
  const vars: Record<`--look-${string}`, string> = {
    '--look-side': p.side,
    '--look-back': p.back,
    ...(p.image && !print && { '--look-image': p.image }),
    ...(p.borderWidth !== undefined && { '--look-edge-w': `${p.borderWidth}px` }),
    ...(p.borderColor && { '--look-edge': p.borderColor }),
    '--look-title': p.title,
    '--look-text': p.text,
    '--look-on': p.onText,
    '--look-muted': p.muted,
    '--look-line': p.line,
    '--look-red': p.red,
    '--look-link': p.link,
    '--look-focus': p.focus,
    '--look-safe': p.safe,
  }
  return { style: vars as CSSProperties, attrs: { 'data-look': true, ...(p.faced && { 'data-look-face': true }), ...(p.tile && { 'data-look-tile': true }), ...(!p.solid && { 'data-look-clear': true }), ...(p.backed && { 'data-look-back': true }) }, ...(print && { photo: { print, image: p.image!, hold: p.hold! } }) }
}

// 주소에 ?plain이 있으면 꾸밈을 모두 끄고 연다 (CS17)
export const isPlain = (search = typeof window === 'undefined' ? '' : window.location.search) => new URLSearchParams(search).has('plain')

const night = () => (typeof window === 'undefined' ? undefined : window.matchMedia?.('(prefers-color-scheme: dark)'))
const watch = (changed: () => void) => {
  const q = night()
  q?.addEventListener?.('change', changed)
  return () => q?.removeEventListener?.('change', changed)
}
export const useNight = (): boolean => useSyncExternalStore(watch, () => !!night()?.matches, () => false)
