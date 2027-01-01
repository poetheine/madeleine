// 꾸밈 하나 → 그릴 색 (이슈 #264, docs/design/design-card-looks.md 4 · 5절, docs/security/security-card-style.md CS11 · CS13). 의존 없는 순수 TS
// 서버(기다릴지 — card-look.ts lookReads)와 화면(그리기)이 이 셈 하나를 함께 쓴다. 글이 놓일 면의 색들을 모아 가장 안 읽히는 곳의 대비를 잰다
// 그림은 화면만 풀 수 있다: 화면이 센 점(Dots)을 주면 함께 보고, 안 주면 없는 것으로 보고 배경색에 맞춘다 (CS17). 서버는 그림이 든 꾸밈을 세지 않는다 (CS11)
import type { CardLook, Gradient, LookColors } from './card-look.ts'

export type Rgb = [number, number, number] // 0 ~ 255
export type Side = 'light' | 'dark'
export const READS = 4.5
export type Dots = readonly (readonly [r: number, g: number, b: number, a: number])[] // 그림에 나오는 색들. a는 0 ~ 1
// 센 색을 글 하나로: 점마다 여덟 자리(rrggbbaa). 확인 사본과 홈의 답에 이 꼴로 실린다
export const DOTS_MAX = 256
const hex2 = (v: number) => Math.min(255, Math.max(0, Math.round(v))).toString(16).padStart(2, '0')
export const packDots = (dots: Dots): string => dots.map(([r, g, b, a]) => [r, g, b, a * 255].map(hex2).join('')).join('')
// 브라우저가 센 값이라 꼴과 개수를 본다. 틀리면 null
export const readDots = (v: unknown): Dots | null =>
  typeof v === 'string' && v.length > 0 && v.length <= DOTS_MAX * 8 && /^(?:[0-9a-f]{8})+$/.test(v) ? v.match(/.{8}/g)!.map((s) => [0, 2, 4, 6].map((i) => parseInt(s.slice(i, i + 2), 16) / (i === 6 ? 255 : 1)) as [number, number, number, number]) : null
// 색을 모르는 그림: 어떤 색이 와도 그 사이에 든다. 이것으로 고른 글자색과 막은 그림이 뜬 뒤에도 그대로다
export const ANY_DOTS: Dots = [[0, 0, 0, 1], [255, 255, 255, 1]]
// 카드 밖의 바탕과 고르지 않은 색. packages/shell/src/tokens.css와 같아야 한다 — 시험(card-look-paint.test.ts)이 견준다
export const TOKENS = {
  bg: { light: '#f7f7f5', dark: '#151517' },
  panel: { light: '#ffffff', dark: '#1e1e21' },
  text: { light: '#1d1d1f', dark: '#ececef' },
  error: { light: '#c0392b', dark: '#ff7b6b' },
  accent: { light: '#2f5bd3', dark: '#7c9cff' },
  line: { light: '#e3e3e0', dark: '#2e2e33' },
} as const satisfies Record<string, Record<Side, string>>

export const rgbOf = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb
export const hexFrom = (c: readonly number[]) => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`
const mix = (a: Rgb, b: Rgb, share: number): Rgb => a.map((v, i) => v * share + b[i] * (1 - share)) as Rgb // share = a의 몫

// ── 대비 (WCAG) ──
const linear = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)
const gamma = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)
const light = ([r, g, b]: Rgb) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
export const contrast = (a: Rgb, b: Rgb) => {
  const [x, y] = [light(a), light(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
const worst = (ink: Rgb, over: readonly Rgb[]) => Math.min(...over.map((s) => contrast(ink, s)))

// ── OKLCH ── [밝기, 색기, 색조(라디안)]
type Lch = [number, number, number]
export function lchOf(c: Rgb): Lch {
  const [r, g, b] = c.map(linear)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const [A, B] = [1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(A, B), Math.atan2(B, A)]
}
function rgbFrom([L, C, h]: Lch): Rgb {
  const [a, b] = [C * Math.cos(h), C * Math.sin(h)]
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((v) => gamma(Math.min(1, Math.max(0, v)))) as Rgb
}
const shift = (hex: string, to: (L: number, C: number) => [number, number]) => {
  const [L, C, h] = lchOf(rgbOf(hex))
  return hexFrom(rgbFrom([...to(L, C), h]))
}

// ── 자동 조절 ── 면의 색(그라디언트는 색들의 평균)으로 길을 하나 정해 다 같이 간다
// same 이미 어두운 면: 둔다 · sink 옅은 면: 같은 색조의 어두운 면으로, 글자와 테두리는 거꾸로 올린다 · dim 또렷한 면: 뒤집지 않고 불만 줄인다
export type Way = 'same' | 'sink' | 'dim'
const FAINT = 0.06 // 색기가 이보다 옅으면 옅은 면
export function wayOf(faces: readonly string[]): Way {
  const all = faces.map((f) => lchOf(rgbOf(f)))
  const mean = (i: 0 | 1) => all.reduce((sum, c) => sum + c[i], 0) / all.length
  return mean(0) <= 0.45 ? 'same' : mean(1) < FAINT ? 'sink' : 'dim'
}
const muddy = (h: number) => Math.max(0, 1 - Math.abs((((h * 180) / Math.PI + 360) % 360) - 75) / 60) // 1 = 주황과 노랑 사이. 어두워지면 갈색이 되는 색조
export function lowerFace(hex: string, way: Way): string {
  const [L, C, h] = lchOf(rgbOf(hex))
  if (way === 'same') return hex
  if (way === 'dim') return hexFrom(rgbFrom([Math.min(L, 0.72 + 0.07 * muddy(h)), C, h - 0.12 * muddy(h)]))
  return hexFrom(rgbFrom([L <= 0.42 ? L : 0.32 - (L - 0.42) * 0.06, Math.min(C * 1.25, 0.055) * (1 - 0.85 * muddy(h)), h]))
}
const liftInk = (hex: string) => shift(hex, (L, C) => [Math.max(L, 0.84), Math.min(C, 0.09)])
const turnLine = (hex: string) => shift(hex, (L, C) => (L > 0.6 ? [0.42, Math.min(C, 0.06)] : [Math.max(L, 0.62), Math.min(C, 0.09)]))
// 색조는 두고 밝기만 옮겨 읽히게 한다. 끝까지 가도 안 되면 null
function fitInk(hex: string, reads: (hex: string) => boolean): string | null {
  const [L, C, h] = lchOf(rgbOf(hex))
  if (reads(hex)) return hex
  for (let step = 1; step <= 12; step++)
    for (const at of [L - step * 0.04, L + step * 0.04]) {
      const one = hexFrom(rgbFrom([at, C, h]))
      if (at > 0.15 && at < 0.97 && reads(one)) return one
    }
  return null
}

const stopsOf = (c: LookColors) => (c.image && 'gradient' in c.image ? c.image.gradient.stops : null)
const FINE = Array.from({ length: 24 }, (_, i) => 1 - (i + 1) / 24) // 색 사이를 잘게: 글자색과 같은 밝기를 지나는 곳을 놓치지 않게
const between = (stops: readonly string[]): Rgb[] => stops.flatMap((s, i) => (i ? FINE.map((t) => mix(rgbOf(stops[i - 1]), rgbOf(s), t)) : [rgbOf(s)]))
// 배경색이 놓일 두 바탕(화면 · 큰 카드) 위에서. 배경을 고르지 않으면 구분 제목과 한 칸 아이콘은 면이 없어 바탕 위에 바로 선다
function basesOf(c: LookColors, here: Side): Rgb[] {
  const under = [rgbOf(TOKENS.bg[here]), rgbOf(TOKENS.panel[here])]
  const over = under.map((u) => mix(rgbOf(c.background ?? TOKENS.panel[here]), u, (c.opacity ?? 100) / 100))
  return c.background ? over : [...over, under[0]]
}
const isPicture = (c: LookColors) => !!c.image && !('gradient' in c.image)
const spotsOf = (c: LookColors, here: Side, dots?: Dots): Rgb[] => {
  const stops = stopsOf(c)
  if (stops) return between(stops)
  const bases = basesOf(c, here)
  if (!dots?.length || !isPicture(c)) return bases
  const kinds = bases.filter((b, i) => bases.findIndex((x) => x.join() === b.join()) === i) // 비치지 않으면 두 바탕이 같다
  return dots.flatMap(([r, g, b, a]) => kinds.map((base) => mix([r, g, b], base, a)))
}

// 그 화면에서 쓸 값: 따로 고른 것 → 그대로 → 저절로
function forSide(look: CardLook, dark: boolean, dots?: Dots): LookColors {
  const { dark: night, ...day } = look
  if (!dark || night === 'same') return day
  if (night) return { ...day, ...night }
  const stops = stopsOf(day)
  const way = wayOf(stops ?? [day.background ?? '#ffffff'])
  if (way === 'same') return day
  const face: LookColors = {
    ...day,
    ...(day.background && { background: lowerFace(day.background, way) }),
    ...(stops && day.image && 'gradient' in day.image && { image: { gradient: { ...day.image.gradient, stops: stops.map((s) => lowerFace(s, way)) } } }),
    ...(day.borderColor && way === 'sink' && { borderColor: turnLine(day.borderColor) }),
  }
  const spots = spotsOf(face, 'dark', dots)
  const ink = (hex: string | undefined) => hex && (way === 'sink' ? liftInk(hex) : (fitInk(hex, (h) => worst(rgbOf(h), spots) >= READS) ?? undefined)) // 맞출 수 없으면 고르지 않은 것으로 → 아래에서 저절로
  return { ...face, title: ink(day.title), text: ink(day.text) }
}

export const imageFor = (look: CardLook, dark: boolean) => (dark && look.dark && look.dark !== 'same' ? (look.dark.image ?? look.image) : look.image) // 그 화면에서 쓸 그림
const DIM = 35 // 저절로 어둡게 할 때 그림에 덮는 가장 얇은 막. 이어 까는 결은 옅어서 덮지 않는다
export const PHOTO = 'var(--look-photo, none)' // 파일 그림의 자리. 그림을 받으면 화면이 주소를 끼운다 (ui/LookFace.tsx)
export const svgUrl = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")` // 그림으로만 그린다 (CS4)
const cssOf = (g: Gradient) => (g.shape === 'radial' ? `radial-gradient(circle at 78% 18%, ${g.stops.join(', ')})` : `linear-gradient(${g.angle ?? 160}deg, ${g.stops.join(', ')})`)
const VEILS = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90]
const SPARE = 0.6 // 막은 4.5보다 이만큼 넉넉하게 덮는다

export type Painted = {
  side: Side // 카드 속의 단추 · 레이블이 따를 쪽 (color-scheme)
  faced: boolean // 배경이나 그라디언트 · 그림을 골랐다 → 구분 제목과 한 칸 아이콘에도 면이 선다
  solid: boolean // 배경이 비치지 않는다
  back: string // 배경색
  image: string | null // 막까지 얹은 그라디언트나 그림
  veil: number // 그림이나 그라디언트에 덮은 막 (0 ~ 90)
  hold?: string // 파일 그림이 뜨기 전에 대신 깔 색: 막까지 얹은 뒤 글이 읽힌다
  tile: boolean // 그림을 제 크기로 이어 깐다
  borderWidth?: number
  borderColor?: string
  title: string
  text: string
  onText: string // 본문색으로 채운 자리(달력의 오늘) 위의 글자
  muted: string
  line: string
  red: string
  link: string
  focus: string
  safe: string // 본문이 안 읽혀도 읽혀야 하는 글 (갈 곳 · "받은" — CS13)
  backed: boolean // 어떤 색으로도 4.5가 안 된다 → 그 글들은 제 바탕을 깐다
  reads: { title: number; text: number } // 가장 안 읽히는 곳의 대비
}

export function paintLook(look: CardLook, dark: boolean, dots?: Dots): Painted {
  const here: Side = dark ? 'dark' : 'light'
  const c = forSide(look, dark, dots)
  const picture = dots && c.image && ('svg' in c.image || 'print' in c.image) ? c.image : null
  const tile = picture?.fit === 'tile'
  const spots = spotsOf(c, here, dots)
  const [base] = basesOf(c, here)
  const better = (a: string, b: string, over = spots) => (worst(rgbOf(a), over) >= worst(rgbOf(b), over) ? a : b)
  // 고르지 않은 글자색: 두 화면의 본문색 가운데 더 읽히는 쪽. 중간 밝기의 면에서는 둘 다 모자라 검정과 흰색까지
  const auto = (over: readonly Rgb[]) => {
    const one = better(TOKENS.text.light, TOKENS.text.dark, [...over])
    return worst(rgbOf(one), over) >= READS ? one : better('#000000', '#ffffff', [...over])
  }
  const own = c.text ?? c.title
  const isLight = (hex: string) => contrast(rgbOf(hex), [0, 0, 0]) > contrast(rgbOf(hex), [255, 255, 255])
  const sheetOf = (to: Side): Rgb => {
    const plain: Rgb = to === 'dark' ? mix(base, [10, 10, 22], dark || lchOf(base)[0] < 0.45 ? 0.6 : 0) : base
    if (!picture) return plain
    // 그림은 어떤 색이든 올 수 있다 → 막만으로도 글이 넉넉히 읽히게 짙거나 옅은 것을 덮는다
    return [1, 0.75, 0.5, 0.25, 0].map((t) => mix(plain, to === 'dark' ? [10, 10, 22] : [255, 255, 255], t)).find((v) => contrast(rgbOf(TOKENS.text[to]), v) >= 7)!
  }
  const veilsOn = (sheet: Rgb) => (v: number) => (v ? spots.map((s) => mix(sheet, s, v / 100)) : spots)
  // 읽히는 가장 얇은 막
  const thin = (inks: readonly string[], to: Side, least = 0) => [least, ...VEILS.filter((v) => v > least)].find((v) => inks.every((i) => worst(rgbOf(i), veilsOn(sheetOf(to))(v)) >= READS + (tile ? 0.1 : SPARE))) ?? 90
  const dims = !!picture && !tile && dark && look.dark === undefined && wayOf([look.background ?? '#ffffff']) !== 'same'
  // 그림 위에서 고르지 않은 글자색: 어둡게 덮을 그림이면 밝은 글, 아니면 막이 얇은 쪽
  const pictureSide = (): Side => (own ? (isLight(own) ? 'dark' : 'light') : dims || thin([TOKENS.text.dark], 'dark') < thin([TOKENS.text.light], 'light') ? 'dark' : 'light')
  const first = picture ? TOKENS.text[pictureSide()] : auto(spots)
  const side: Side = isLight(own ?? first) ? 'dark' : 'light'
  // 그라디언트나 그림에 덮을 막
  const stops = stopsOf(c)
  const sheet = sheetOf(side)
  const veiled = veilsOn(sheet)
  const inks = [c.text ?? first, c.title ?? c.text ?? first]
  const veil = stops || picture ? (c.veil ?? thin(inks, side, dims && side === 'dark' ? DIM : 0)) : 0
  const seen = veiled(veil)
  const reads = (hex: string) => worst(rgbOf(hex), seen) >= READS

  const text = c.text ?? (reads(first) ? first : auto(seen))
  const title = c.title ?? text
  const auto2 = auto(seen)
  const safe = reads(text) ? text : auto2
  const mean = seen.reduce((sum, s) => sum.map((v, i) => v + s[i] / seen.length) as Rgb, [0, 0, 0] as Rgb)
  const muted = [0.7, 0.78, 0.86, 0.94].map((t) => hexFrom(mix(rgbOf(safe), mean, t))).find(reads) ?? safe
  const tinted = (want: string) => fitInk(want, reads) ?? safe
  const [red, link] = [tinted(TOKENS.error[side]), tinted(TOKENS.accent[side])]
  // 고른 배경색이 읽히면 그것을, 아니면 그림의 색 가운데 가장 잘 읽히는 것을
  const holding = (): Rgb => {
    const least = (v: Rgb) => Math.min(...[text, title, muted, red, link].map((ink) => contrast(rgbOf(ink), mix(sheet, v, veil / 100))))
    return least(base) >= READS ? base : spots.reduce((a, b) => (least(b) > least(a) ? b : a), base)
  }
  const rgb = (v: Rgb, alpha: number) => `rgb(${v.map(Math.round).join(' ')} / ${alpha})`
  return {
    side,
    faced: !!c.background || !!stops || !!picture,
    solid: !!stops || (c.opacity ?? 100) === 100,
    back: rgb(rgbOf(c.background ?? TOKENS.panel[here]), (c.opacity ?? 100) / 100),
    ...(picture && 'print' in picture && { hold: rgb(holding(), 1) }),
    tile,
    veil,
    image: picture || (c.image && 'gradient' in c.image) ? `${veil ? `linear-gradient(${rgb(sheet, veil / 100)}, ${rgb(sheet, veil / 100)}), ` : ''}${picture ? ('svg' in picture ? svgUrl(picture.svg) : PHOTO) : cssOf((c.image as { gradient: Gradient }).gradient)}` : null,
    ...(c.borderWidth !== undefined && { borderWidth: c.borderWidth }),
    ...(c.borderColor && { borderColor: c.borderColor }),
    title,
    text,
    onText: better(TOKENS.panel.light, TOKENS.bg.dark, [rgbOf(text)]),
    muted,
    line: rgb(rgbOf(safe), 0.2),
    red,
    link,
    focus: better('#000000', '#ffffff', seen),
    safe,
    backed: !reads(safe),
    reads: { title: worst(rgbOf(title), seen), text: worst(rgbOf(text), seen) },
  }
}
