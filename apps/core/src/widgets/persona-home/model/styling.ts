import { cleanDress, layersOf, LOOK_KEYS, pictureOf, swapFiles, type CardLook, type Dress, type FileImage, type LookImage, type Picture, type PrintImage } from '@schemas/card-look'
import { LOOK_SET_KEYS, LOOK_SETS, type LookSetKey } from './looks'
import { patch, type RawCard } from './decl'
import { sameRaw } from './same'
import { readSvg } from './tidy-svg'

// 꾸밈 창의 셈 — 순수 함수 (이슈 #264, docs/plan/plan-card-style.md 6절). 고치는 것은 파일의 날것(raw.look)이고 손댄 칸만 바꾼다. 틀린 값은 손대기 전까지 그대로 남는다 (HC6)

// 창이 그려 보인 그림 하나의 지문. 저장할 때 카드와 함께 보낸다: 서버는 제가 읽은 지문과 같을 때만 확인한 것으로 받는다 (docs/security/security-card-style.md CS10 · CS12)
export type DrawnPicture = { svg: string; fit?: PrintImage['fit'] } | PrintImage
export type Seen = Record<string, DrawnPicture> // 날것의 그림(pictureKey) → 그것을 그려 보인 때의 지문
// 창을 닫았다 열어도 이어질 것: 적던 SVG의 글(받는 꼴이 아니어도) · 그 글이 잠깐 틀린 동안의 까는 법과 막 · 고르는 중인 그림의 갈래 · 어느 벌의 몇째 색에서 시작했나
export type Styling = { svg?: string; fit?: PrintImage['fit']; veil?: number; kind?: 'svg' | 'file'; set?: LookSetKey; at?: number }

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

export const dressIn = (raw: RawCard): Dress => cleanDress(raw).dress
export const pictureKey = (p: Picture) => JSON.stringify('svg' in p ? ['svg', p.svg, p.fit ?? ''] : ['file' in p ? 'file' : 'print', 'file' in p ? p.file : p.print, p.fit ?? ''])
export const picturesIn = ({ look }: Dress): Picture[] => (look ? layersOf(look).flatMap((l) => pictureOf(l) ?? []) : [])

// 꾸밈의 칸을 바꾸거나 뺀다 (undefined = 뺌). 남는 칸이 없으면 look째 뺀다
export function withPart(raw: RawCard, over: Partial<Record<(typeof LOOK_KEYS)[number], unknown>>): RawCard {
  const look = patch(isObj(raw.look) ? raw.look : {}, over)
  return patch(raw, { look: Object.keys(look).length ? look : undefined })
}
export const withImage = (raw: RawCard, image: LookImage | undefined): RawCard => withPart(raw, { image, ...(!image && { veil: undefined }) })
// 모두 초기화: 꾸밈과 손으로 적은 스타일을 함께 비운다
export const undress = (raw: RawCard): RawCard => patch(raw, { look: undefined, css: undefined })
export const cssLines = (raw: RawCard): number => (raw.css === undefined ? 0 : isObj(raw.css) ? Object.keys(raw.css).length : 1)

// ── 준비된 꾸밈 ──
const noDark = ({ dark: _, ...day }: CardLook) => day
// 지금의 꾸밈이 어느 벌의 몇째 색 그대로인가. 어두운 화면에서의 반응은 따로 고르는 것이라 보지 않는다
export function toneOf(look: CardLook | undefined): { set: LookSetKey; at: number } | null {
  if (look) for (const set of LOOK_SET_KEYS) {
    const at = LOOK_SETS[set].tones.findIndex((t) => sameRaw(noDark(t.look), noDark(look)))
    if (at >= 0) return { set, at }
  }
  return null
}
// 벌을 바꾸면 그 벌의 처음 값, 같은 벌의 다른 색으로 바꾸면 고른 반응을 지닌다
export function withTone(raw: RawCard, set: LookSetKey, at: number, from: LookSetKey | undefined): RawCard {
  const next = LOOK_SETS[set].tones[at].look
  const dark = dressIn(raw).look?.dark
  return patch(raw, { look: from === set && (dark === 'same' || dark === undefined) ? patch({ ...next }, { dark }) : { ...next } })
}

// ── 배경 그림 ──
export type ImageKind = 'none' | 'gradient' | 'svg' | 'file'
export const kindOfImage = (image: LookImage | undefined): ImageKind => (!image ? 'none' : 'gradient' in image ? 'gradient' : 'svg' in image ? 'svg' : 'file')

// ── 적던 SVG ── 글이 잠깐 틀리면 카드에서 그림이 빠진다. 까는 법과 막은 styling이 지녔다가 글이 맞으면 함께 돌아온다
const svgIn = (raw: RawCard) => {
  const look = dressIn(raw).look
  return look?.image && 'svg' in look.image ? { svg: look.image.svg, fit: look.image.fit, veil: look.veil } : null
}
export const heldSvg = (raw: RawCard, styling: Styling): Pick<Styling, 'svg' | 'fit' | 'veil'> => {
  const now = svgIn(raw)
  return { svg: styling.svg ?? now?.svg, fit: now ? now.fit : styling.fit, veil: now ? now.veil : styling.veil }
}
export function svgImage(text: string, fit: Styling['fit']): { image: LookImage } | { why: string } {
  const got = readSvg(text)
  if ('why' in got) return got
  const image: LookImage = { svg: got.svg, ...(fit && { fit }) }
  const why = cleanDress({ look: { image } }).problems[0]?.replace(/^look\.image[.\w]*: /, '')
  return why ? { why } : { image }
}
// 글이나 까는 법을 바꾼 카드. 받지 못할 글이면 그림 없는 카드이고, 창이 저장을 막는다 (svgWhy)
export function withSvg(raw: RawCard, styling: Styling, over: Pick<Styling, 'svg' | 'fit'>): { raw: RawCard; styling: Styling } {
  const held: Styling = { ...styling, ...heldSvg(raw, styling), ...over, kind: 'svg' }
  const got = svgImage(held.svg ?? '', held.fit)
  return { raw: 'image' in got ? withPart(raw, { image: got.image, veil: held.veil }) : withImage(raw, undefined), styling: held }
}
export const svgWhy = (styling: Styling): string => {
  const got = svgImage(styling.svg ?? '', styling.fit)
  return 'why' in got ? got.why : '그림을 카드에 넣지 못했다. 코드를 다시 붙여 넣는다'
}
// 그림의 갈래를 바꾼다. 막은 앞 그림에 맞춘 것이라 빼고, 적던 SVG는 지닌다
export function withKind(raw: RawCard, styling: Styling, to: ImageKind, first: LookImage): { raw: RawCard; styling: Styling } {
  const { svg, fit } = heldSvg(raw, styling)
  const held: Styling = { ...styling, svg, fit, veil: undefined, kind: to === 'file' ? 'file' : undefined }
  const bare = withImage(raw, undefined)
  return to === 'svg' ? withSvg(bare, held, {}) : { raw: to === 'gradient' ? withPart(bare, { image: first }) : bare, styling: held }
}

// 저장하려면 먼저 보여야 하는 그림: 고치기 전의 카드에도 없고, 이 카드의 창이 그려 보인 적도 없다.
// same = 그 이름의 파일이 본 그대로인가. 창을 쓰는 사이 내용이 바뀌었으면 이름을 알아도 다시 보인다
export const unseenIn = (raw: RawCard, before: RawCard | undefined, seen: Seen, same: (i: FileImage) => boolean = () => true): Picture[] => {
  const known = new Set(before ? picturesIn(dressIn(before)).map(pictureKey) : [])
  return picturesIn(dressIn(raw)).filter((p) => (!known.has(pictureKey(p)) && !Object.hasOwn(seen, pictureKey(p))) || ('file' in p && !same(p)))
}
// 카드와 함께 보낼 것: 지금 카드에 든 그림의 것만
export function shownFor(raw: RawCard, seen: Seen | undefined): DrawnPicture[] {
  if (!seen) return []
  return [...new Set(picturesIn(dressIn(raw)).map(pictureKey))].flatMap((k) => (Object.hasOwn(seen, k) ? [seen[k]] : []))
}

// 파일의 이름을 지문으로 바꾼 꾸밈: 화면은 지문으로만 그린다. printOf가 모르는 이름이 하나라도 있으면 null
export function printed(dress: Dress, printOf: (i: FileImage) => PrintImage | null): Dress | null {
  let lost = false
  const next = swapFiles(dress, (i) => {
    const p = printOf(i)
    if (!p) lost = true
    return p
  })
  return lost ? null : next
}
// 이미 본 그림의 지문. 그려 보인 것이 먼저이고, 없으면 홈의 답이 준 것(같은 이름 · 같은 까는 법을 그대로 둔 카드)
export const printsFrom = (seen: Seen, was?: { raw: RawCard; look?: CardLook }) => {
  const names = was ? layersIn(dressIn(was.raw).look) : []
  const prints = layersIn(was?.look)
  return (i: FileImage): PrintImage | null => {
    const one = seen[pictureKey(i)]
    if (one && 'print' in one) return one
    const at = names.findIndex((l, n) => l && 'file' in l && pictureKey(l) === pictureKey(i) && prints[n] && 'print' in prints[n])
    return at < 0 ? null : (prints[at] as PrintImage)
  }
}
const layersIn = (look: CardLook | undefined) => (look ? layersOf(look).map((l) => pictureOf(l)) : [])
