// 카드 꾸밈의 칸과 검사 (이슈 #264, docs/plan/plan-card-style.md 3절, docs/security/security-card-style.md CS1 ~ CS3 · CS7 · CS8). 의존 없는 순수 TS
// 서버 · 화면 · pnpm schema:check가 이 함수 하나를 함께 쓴다. 브라우저의 CSS.supports · DOMParser에 기대지 않는다 — 서버에는 없다
// 틀린 값만 빼고 까닭을 따로 모은다. 카드는 그대로 그린다. 까닭에는 SVG의 글 · css의 값 · 파일 이름을 싣지 않는다
// svg는 card-look-svg.ts가 알아본 조각으로 다시 적은 글만 남긴다. file은 여기서 이름의 꼴까지만 본다. 여는 것은 서버다 (apps/core-api/src/home/card-images.ts)
import { paintLook, READS } from './card-look-paint.ts'
import { cleanSvg, SVG_LIMITS, tilesWell } from './card-look-svg.ts'
import { visible } from './unknown-keys.ts'

export type Gradient = { shape?: 'linear' | 'radial'; angle?: number; stops: string[] } // shape가 없으면 linear. radial은 오른쪽 위에서 번진다
type Fit = 'cover' | 'tile'
export type FileImage = { file: string; fit?: Fit; stamp?: string } // stamp(지문)는 서버가 판정하는 동안에만 붙인다
export type PrintImage = { print: string; fit?: Fit; dots?: string } // 홈의 답에서 file의 자리에 선다: 이름 대신 파일의 지문 (CS18). dots = 받아들일 때 센 색 (card-look-paint.ts packDots). 카드 파일에서는 받지 않는다
export type LookImage = { gradient: Gradient } | { svg: string; fit?: Fit } | FileImage | PrintImage
export type LookColors = { background?: string; opacity?: number; image?: LookImage; veil?: number; borderWidth?: number; borderColor?: string; title?: string; text?: string }
export type CardLook = LookColors & { dark?: 'same' | LookColors } // dark가 없으면 "자동 조절", "same"이면 "유지"
export type CardCss = Record<string, string>
export type Dress = { look?: CardLook; css?: CardCss }

export const LOOK_LIMITS = { svgBytes: SVG_LIMITS.bytes, fileName: 120, stops: 4, cssLines: 25, cssValue: 200, reach: 12 } as const
export const LOOK_COLORS = ['background', 'borderColor', 'title', 'text'] as const
export const LOOK_NUMBERS = { opacity: 100, veil: 90, borderWidth: 6 } as const // 0부터 여기까지, 정수
export const LOOK_KEYS = ['background', 'opacity', 'image', 'veil', 'borderWidth', 'borderColor', 'title', 'text', 'dark'] as const satisfies readonly (keyof CardLook)[]
export const LOOK_FITS = ['cover', 'tile'] as const

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

// ── css의 값 (보안 검토 5-1절의 표). 여기에 오는 글은 다듬은 것: 앞뒤 빈칸 없음 · 빈칸 하나 · 소문자 ──
const N = '[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)'
const numberIn = (v: string, unit: string): number | null => {
  const m = new RegExp(`^(${N})${unit}$`).exec(v)
  return m ? Number(m[1]) : v === '0' ? 0 : null
}
const within = (n: number | null, min: number, max: number): n is number => n !== null && n >= min && n <= max
const px = (min: number, max: number) => (v: string) => within(numberIn(v, 'px'), min, max)

// 괄호 밖의 자리에서만 나눈다. 괄호가 맞지 않거나 max개를 넘으면 빈 목록
function parts(v: string, by: ',' | ' ', max: number): string[] {
  const out: string[] = []
  let [depth, now] = [0, '']
  for (const ch of v) {
    if (ch === '(') depth++
    if (ch === ')' && --depth < 0) return []
    if (ch === by && depth === 0) {
      out.push(now.trim())
      now = ''
    } else now += ch
  }
  out.push(now.trim())
  return depth || out.length > max || out.some((x) => !x) ? [] : out
}
// 한 가지를 몇 개까지
const some = (max: number, ok: (x: string) => boolean, by: ',' | ' ' = ' ') => (v: string) => {
  const list = parts(v, by, max)
  return list.length > 0 && list.every(ok)
}
const word = (...words: string[]) => (v: string) => words.includes(v)

const [THREE, WITH_COMMAS] = [`${N}(?:%|deg)? ${N}%? ${N}%?(?: ?/ ?${N}%?)?`, `${N}(?:%|deg)? ?, ?${N}%? ?, ?${N}%?(?: ?, ?${N}%?)?`]
const PLAIN_COLOR = new RegExp(`^(?:#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|transparent|currentcolor|black|white|(?:rgba?|hsla?|oklch)\\( ?(?:${THREE}|${WITH_COMMAS}) ?\\))$`)
function isColor(v: string): boolean {
  if (PLAIN_COLOR.test(v)) return true
  const mix = /^color-mix\((.*)\)$/.exec(v)
  const [space, ...two] = mix ? parts(mix[1], ',', 3) : []
  return /^in (?:srgb|srgb-linear|oklab|oklch|lab|lch|hsl)$/.test(space ?? '') && two.length === 2 && two.every((x) => {
    const [color, share] = parts(x, ' ', 2)
    return !!color && isColor(color) && (share === undefined || within(numberIn(share, '%'), 0, 100))
  })
}

// 그림자 하나: 색은 하나까지, 길이는 둘 ~ max. 길이끼리는 붙어 있어야 한다
function shadowOf(v: string, max: number): { inset: boolean; at: number[] } | null {
  const list = parts(v, ' ', max + 2)
  const at = list.map((x) => numberIn(x, 'px'))
  const first = at.findIndex((n) => n !== null)
  const count = at.filter((n) => n !== null).length
  const lengths = first < 0 ? [] : at.slice(first, first + count) // 떨어져 있으면 빈 자리(null)가 낀다
  const rest = list.filter((_, i) => at[i] === null)
  const colors = rest.filter((x) => x !== 'inset')
  if (lengths.length < 2 || lengths.length > max || lengths.includes(null) || (lengths[2] ?? 0) < 0) return null
  if (rest.length - colors.length > 1 || colors.length > 1 || !colors.every(isColor)) return null
  return { inset: rest.length > colors.length, at: lengths as number[] }
}
// 카드 밖으로 나가는 만큼 (자리 + 흐림 + 번짐). 줄이는 번짐은 빼 주지 않는다. null = 받지 않는 값
const INSET_MAX = 48
function reachOfShadows(v: string): number | null {
  if (v === 'none') return 0
  const list = parts(v, ',', 3).map((x) => shadowOf(x, 4))
  let reach = 0
  for (const s of list) {
    if (!s || (s.inset && s.at.some((n) => Math.abs(n) > INSET_MAX))) return null
    if (!s.inset) reach = Math.max(reach, Math.max(Math.abs(s.at[0]), Math.abs(s.at[1])) + (s.at[2] ?? 0) + Math.max(0, s.at[3] ?? 0))
  }
  return list.length && reach <= LOOK_LIMITS.reach ? reach : null
}

// 효과: 이름마다 하나씩. blur는 px, 나머지는 수나 %
const effects = (max: number, ranges: Record<string, [number, number]>) => (v: string) => {
  if (v === 'none') return true
  const list = parts(v, ' ', max).map((x) => /^([a-z]+)\( ?([^() ]+) ?\)$/.exec(x))
  return list.length > 0 && new Set(list.map((m) => m?.[1])).size === list.length && list.every((m) => {
    if (!m || !Object.hasOwn(ranges, m[1])) return false
    const share = numberIn(m[2], '%')
    return within(m[1] === 'blur' ? numberIn(m[2], 'px') : (numberIn(m[2], '') ?? (share === null ? null : share / 100)), ...ranges[m[1]])
  })
}
const TONE: [number, number] = [0.5, 1.5]
const FILTER_BLUR_REACH = 3 // blur(4px)은 12px까지 번진다

const STYLES = ['none', 'solid', 'dashed', 'dotted', 'double', 'groove', 'ridge', 'inset', 'outset']
const side = (v: string) => {
  const kinds = parts(v, ' ', 3).map((x) => (px(0, 6)(x) ? 'width' : STYLES.includes(x) ? 'style' : isColor(x) ? 'color' : null))
  return kinds.length > 0 && !kinds.includes(null) && new Set(kinds).size === kinds.length
}
const spot = (v: string) => word('left', 'right', 'top', 'bottom', 'center')(v) || px(-2000, 2000)(v) || within(numberIn(v, '%'), -200, 200)
const extent = (v: string) => v === 'auto' || (v !== '0' && (px(4, 2000)(v) || within(numberIn(v, '%'), 5, 400)))
const spacing = (v: string) => v === 'normal' || within(numberIn(v, 'em'), -0.05, 0.3)
const textShadow = (v: string) => {
  if (v === 'none') return true
  const s = shadowOf(v, 3)
  return !!s && !s.inset && Math.abs(s.at[0]) <= 2 && Math.abs(s.at[1]) <= 2 && (s.at[2] ?? 0) <= 4
}
const FIGURES = ['ordinal', 'slashed-zero', 'lining-nums', 'oldstyle-nums', 'proportional-nums', 'tabular-nums', 'diagonal-fractions', 'stacked-fractions']
const QUOTED_FONT = /^(["'])[\p{L}\p{N} ._-]{1,60}\1$/u
const BARE_FONT = /^-?[\p{L}_][\p{L}\p{N}_-]*(?: [\p{L}_][\p{L}\p{N}_-]*)*$/u
const FEATURE = /^(["'])[A-Za-z0-9]{4}\1(?: (?:\d{1,2}|on|off))?$/

// say = 무엇을 받나 (까닭 글이 된다) · keep = 대소문자와 한글을 그대로 둔다
export type CssRule = { say: string; ok: (v: string) => boolean; keep?: true }
const EDGE: CssRule = { say: '두께 0 ~ 6px · 모양 · 색', ok: side }
const SPACING: CssRule = { say: '-0.05 ~ 0.3em', ok: spacing }
export const CSS_RULES: Record<string, CssRule> = {
  'border-radius': { say: 'px로 0 ~ 32, 넷까지', ok: some(4, px(0, 32)) },
  'box-shadow': { say: '셋까지, 자리 · 흐림 · 번짐을 더해 12px까지', ok: (v) => reachOfShadows(v) !== null },
  'corner-shape': { say: 'round · scoop · bevel · notch · square · squircle', ok: some(4, word('round', 'scoop', 'bevel', 'notch', 'square', 'squircle')) },
  'border-style': { say: STYLES.join(' · '), ok: some(4, word(...STYLES)) },
  'border-top': EDGE,
  'border-right': EDGE,
  'border-bottom': EDGE,
  'border-left': EDGE,
  'background-size': { say: 'cover · contain · auto · 4px부터 · 5%부터', ok: (v) => word('cover', 'contain')(v) || some(2, extent)(v) },
  'background-position': { say: 'left · right · top · bottom · center · px · %, 둘까지', ok: some(2, spot) },
  'background-repeat': { say: 'repeat · repeat-x · repeat-y · space · round · no-repeat', ok: (v) => word('repeat-x', 'repeat-y')(v) || some(2, word('repeat', 'space', 'round', 'no-repeat'))(v) },
  'background-blend-mode': { say: '섞는 방법의 이름 하나 (multiply 등)', ok: word('normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity') },
  filter: { say: 'blur 4px까지 · saturate · brightness · contrast 0.5 ~ 1.5 · sepia · grayscale 가운데 넷까지, 하나씩', ok: effects(4, { blur: [0, 4], saturate: TONE, brightness: TONE, contrast: TONE, sepia: [0, 1], grayscale: [0, 1] }) },
  'backdrop-filter': { say: 'blur 12px까지 · saturate 0 ~ 2', ok: effects(2, { blur: [0, 12], saturate: [0, 2] }) },
  'font-family': { say: '글꼴 이름 넷까지', ok: some(4, (x) => QUOTED_FONT.test(x) || (x.length <= 60 && BARE_FONT.test(x)), ','), keep: true },
  'font-weight': { say: 'normal · bold · 100 ~ 900', ok: (v) => word('normal', 'bold')(v) || (/^\d+$/.test(v) && within(Number(v), 100, 900)) },
  'font-style': { say: 'normal · italic · oblique', ok: word('normal', 'italic', 'oblique') },
  'font-variant-numeric': { say: `normal · ${FIGURES.join(' · ')}`, ok: (v) => v === 'normal' || some(FIGURES.length, word(...FIGURES))(v) },
  'font-feature-settings': { say: '네 글자 이름과 수, 여섯까지', ok: (v) => v === 'normal' || some(6, (x) => FEATURE.test(x), ',')(v), keep: true },
  'letter-spacing': SPACING,
  'word-spacing': SPACING,
  'text-align': { say: 'start · end · left · right · center · justify', ok: word('start', 'end', 'left', 'right', 'center', 'justify') },
  'text-shadow': { say: '하나, 자리 2px · 흐림 4px까지', ok: textShadow },
  'text-transform': { say: 'none · uppercase · lowercase · capitalize', ok: word('none', 'uppercase', 'lowercase', 'capitalize') },
}

const NEVER = /[\\;{}@!<>]|\/\*|\*\// // 어느 속성에서도 받지 않는 글자
// 모르는 칸의 이름. 이름 자리에 글이나 값을 적은 것은 옮기지 않는다
const named = (k: string) => (/^[A-Za-z-]{1,40}$/.test(k) ? `"${k}"` : '(이름이 틀림)')
const UNKNOWN_MAX = 5
function unknown(at: string, what: string, names: string[], out: string[]) {
  out.push(...names.slice(0, UNKNOWN_MAX).map((k) => `${at}: ${what} ${named(k)}`))
  if (names.length > UNKNOWN_MAX) out.push(`${at}: 그 밖에 ${what} ${names.length - UNKNOWN_MAX}개`)
}

function cleanCss(raw: unknown, out: string[]): CardCss | undefined {
  if (!isObj(raw)) return void out.push('css: { "속성": "값" } 꼴이어야 한다')
  const all = Object.keys(raw)
  if (all.length > LOOK_LIMITS.cssLines) out.push(`css: ${all.length}줄은 너무 많다 — 앞의 ${LOOK_LIMITS.cssLines}줄만 쓴다`)
  const names = all.slice(0, LOOK_LIMITS.cssLines)
  unknown('css', '받지 않는 속성', names.filter((k) => !Object.hasOwn(CSS_RULES, k)), out)
  const css: CardCss = {}
  for (const k of names) {
    if (!Object.hasOwn(CSS_RULES, k)) continue
    const [rule, v] = [CSS_RULES[k], raw[k]]
    const bad = (why: string) => out.push(`css.${k}: ${why}`)
    if (typeof v !== 'string') bad('글자로 적는다')
    else if (v.length > LOOK_LIMITS.cssValue) bad(`${LOOK_LIMITS.cssValue}자까지`)
    else {
      const flat = v.trim().replace(/[ \t\r\n\f]+/g, ' ')
      const tidy = rule.keep ? flat.normalize('NFC') : flat.toLowerCase()
      if (NEVER.test(tidy) || visible(tidy) !== tidy) bad('받지 않는 글자가 있다')
      else if (!rule.ok(tidy)) bad(`받는 값은 ${rule.say}`)
      else css[k] = tidy
    }
  }
  // 그림자와 흐림은 함께 카드 밖으로 나간다 → 더한 값으로 본다 (CS8)
  const blur = numberIn(/blur\( ?([^() ]+)/.exec(css.filter ?? '')?.[1] ?? '', 'px') ?? 0
  if (blur * FILTER_BLUR_REACH + (reachOfShadows(css['box-shadow'] ?? 'none') ?? 0) > LOOK_LIMITS.reach) {
    delete css.filter
    out.push(`css.filter: 그림자와 흐림(흐림은 세 배로 번진다)을 더해 카드 밖 ${LOOK_LIMITS.reach}px을 넘는다`)
  }
  return Object.keys(css).length ? css : undefined
}

const HEX = /^#[0-9a-f]{6}$/i
const color = (v: unknown) => (typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : undefined)
const whole = (v: unknown, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max
export const FILE_NAME = /^[^./\\:%][^/\\:%]*\.(?:jpe?g|png|webp)$/i

function cleanImage(raw: unknown, at: string, out: string[]): LookImage | undefined {
  const bad = (k: string, why: string) => void out.push(`${at}${k}: ${why}`)
  if (!isObj(raw)) return bad('', '{ "gradient": … } · { "svg": … } · { "file": … } 가운데 하나')
  unknown(at, '모르는 칸', Object.keys(raw).filter((k) => !['gradient', 'svg', 'file', 'fit'].includes(k)), out)
  const kinds = (['gradient', 'svg', 'file'] as const).filter((k) => raw[k] !== undefined)
  if (kinds.length !== 1) return bad('', 'gradient · svg · file 가운데 하나만 적는다')
  if (kinds[0] === 'gradient') {
    const g = raw.gradient
    if (raw.fit !== undefined) bad('.fit', 'svg와 file에만 쓴다')
    if (!isObj(g)) return bad('.gradient', '{ "angle": …, "stops": [색, 색] } 꼴이어야 한다')
    unknown(`${at}.gradient`, '모르는 칸', Object.keys(g).filter((k) => !['shape', 'angle', 'stops'].includes(k)), out)
    const stops = Array.isArray(g.stops) && g.stops.length >= 2 && g.stops.length <= LOOK_LIMITS.stops ? g.stops.map(color) : []
    if (!stops.length || stops.includes(undefined)) return bad('.gradient.stops', `색 둘 ~ ${LOOK_LIMITS.stops}. 색은 #과 여섯 자리`)
    const shape = g.shape === 'linear' || g.shape === 'radial' ? g.shape : undefined
    if (g.shape !== undefined && !shape) bad('.gradient.shape', 'linear나 radial')
    const angle = shape !== 'radial' && whole(g.angle, 360) ? g.angle : undefined
    if (g.angle !== undefined && angle === undefined) bad('.gradient.angle', shape === 'radial' ? 'radial에는 쓰지 않는다' : '0 ~ 360의 정수')
    return { gradient: { ...(shape && { shape }), ...(angle !== undefined && { angle }), stops: stops as string[] } }
  }
  const fit = LOOK_FITS.find((f) => f === raw.fit)
  if (raw.fit !== undefined && !fit) bad('.fit', LOOK_FITS.join('이나 '))
  if (kinds[0] === 'svg') {
    if (typeof raw.svg !== 'string' || !raw.svg.trim()) return bad('.svg', 'SVG의 글이 필요하다')
    const drawn = cleanSvg(raw.svg)
    if ('why' in drawn) return bad('.svg', drawn.why)
    if (raw.fit === 'tile' && !tilesWell(drawn.svg)) return bad('.svg', `이어 깔려면 <svg>에 width와 height를 ${SVG_LIMITS.tile}px부터 적는다`)
    return { svg: drawn.svg, ...(fit && { fit }) }
  }
  const file = typeof raw.file === 'string' ? raw.file.normalize('NFC') : ''
  if (!FILE_NAME.test(file) || file.length > LOOK_LIMITS.fileName || visible(file) !== file) return bad('.file', `파일의 이름만 적는다. 경로와 주소는 받지 않는다 — jpg · png · webp, ${LOOK_LIMITS.fileName}자까지`)
  return { file, ...(fit && { fit }) }
}

// 배경색 자리의 transparent는 opacity 0과 같다. 다듬은 값에는 opacity만 남긴다 → 뒤의 셈 · 판정 · 그리기가 하나다
const clear = (raw: Obj, k = 'background') => k === 'background' && raw[k] === 'transparent'

function cleanColors(raw: Obj, at: string, out: string[]): LookColors {
  const look: LookColors = {}
  for (const k of LOOK_COLORS) {
    if (raw[k] === undefined) continue
    const v = color(raw[k])
    if (v) look[k] = v
    else if (!clear(raw, k)) out.push(`${at}.${k}: 색은 #과 여섯 자리로 적는다${k === 'background' ? '. 투명은 transparent' : ''}`)
  }
  for (const [k, max] of Object.entries(LOOK_NUMBERS) as [keyof typeof LOOK_NUMBERS, number][]) {
    const v = raw[k]
    if (v === undefined) continue
    if (whole(v, max)) look[k] = v
    else out.push(`${at}.${k}: 0 ~ ${max}의 정수`)
  }
  if (clear(raw)) look.opacity = 0 // 함께 적은 opacity보다 앞선다
  const image = raw.image === undefined ? undefined : cleanImage(raw.image, `${at}.image`, out)
  return image ? { ...look, image } : look
}

function cleanLook(raw: unknown, out: string[]): CardLook | undefined {
  if (!isObj(raw)) return void out.push('look: { }로 감싼 묶음이어야 한다')
  unknown('look', '모르는 칸', Object.keys(raw).filter((k) => !(LOOK_KEYS as readonly string[]).includes(k)), out)
  const look: CardLook = cleanColors(raw, 'look', out)
  if (raw.dark === 'same') look.dark = 'same'
  else if (isObj(raw.dark)) {
    unknown('look.dark', '모르는 칸', Object.keys(raw.dark).filter((k) => k === 'dark' || !(LOOK_KEYS as readonly string[]).includes(k)), out)
    const dark = cleanColors(raw.dark, 'look.dark', out)
    if (clear(raw) && dark.background && dark.opacity === undefined) dark.opacity = 100 // 밝은 쪽만 투명: 어두운 쪽이 그 0을 물려받지 않게
    if (Object.keys(dark).length) look.dark = dark
    else out.push('look.dark: 쓸 값이 없어 자동 조절로 본다')
  } else if (raw.dark !== undefined) out.push('look.dark: "same"이나 어두운 화면에서 쓸 값의 묶음')
  return Object.keys(look).length ? look : undefined
}

// ── 카드의 꾸밈을 다듬는다. 그릴 카드와 확인 사본에는 이것만 싣는다 (CS3 · CS12) ──
export function cleanDress(card: unknown): { dress: Dress; problems: string[] } {
  const problems: string[] = []
  const { look: l, css: c } = isObj(card) ? card : ({} as Obj)
  const look = l === undefined ? undefined : cleanLook(l, problems)
  const css = c === undefined ? undefined : cleanCss(c, problems)
  return { dress: { ...(look && { look }), ...(css && { css }) }, problems }
}
// 꾸밈을 갈아 끼운 카드. 앞에도 뒤에도 꾸밈이 없으면 받은 카드 그대로
export function withDress<T extends object>(card: T, dress: Dress): T {
  if (!('look' in card) && !('css' in card) && !dress.look && !dress.css) return card
  const { look: _look, css: _css, ...rest } = card as T & { look?: unknown; css?: unknown }
  return { ...rest, ...dress } as unknown as T
}
export const undressed = <T extends object>(card: T): T => withDress(card, {})
export const tidyDress = <T extends object>(card: T): T => withDress(card, cleanDress(card).dress)

// ── 이 판이 그리는 꾸밈의 갈래 (CS19) ── 꺼진 갈래가 든 꾸밈은 받아들일 수 없고 확인 사본에 오르지 않는다: 보지 못한 것이 확인되어 나중 판에서 살아나지 않게.
// color = 색 · 그라디언트 · 테두리. css는 그것을 그려 보이는 확인 창이 선 뒤에 켠다
export type LookPart = 'color' | 'svg' | 'file' | 'css'
export const DRAWN_PARTS: Record<LookPart, boolean> = { color: true, svg: true, file: true, css: false }
export function undrawnParts({ look, css }: Dress): LookPart[] {
  const parts = new Set<LookPart>(css ? ['css'] : [])
  for (const [k, v] of [look, look?.dark].flatMap((l) => (isObj(l) ? Object.entries(l) : []))) {
    if (k === 'dark' && isObj(v)) continue // 묶음 안의 칸을 따로 본다
    parts.add(k === 'image' && isObj(v) ? ('svg' in v ? 'svg' : 'file' in v || 'print' in v ? 'file' : 'color') : 'color')
  }
  return [...parts].filter((p) => !DRAWN_PARTS[p])
}

// ── 글이 읽히나 (CS11): 밝은 화면과 어두운 화면 둘 다에서 제목과 본문의 대비가 4.5 이상이면 true, 아니면 false, 셀 수 없으면 null ──
export const layersOf = (look: CardLook): LookColors[] => [look, ...(isObj(look.dark) ? [look.dark as LookColors] : [])]
export type Picture = Exclude<LookImage, { gradient: Gradient }>
export const pictureOf = ({ image }: LookColors): Picture | undefined => (image && !('gradient' in image) ? image : undefined)
const hasPicture = (l: LookColors) => !!pictureOf(l)
export function lookReads(look: CardLook): boolean | null {
  if (layersOf(look).some(hasPicture)) return null
  return [false, true].every((dark) => {
    const { title, text } = paintLook(look, dark).reads
    return Math.min(title, text) >= READS
  })
}

// 그림(SVG · 파일)을 뺀 꾸밈. 글자색은 그림에 맞춰 고른 것이므로 함께 빼고 다시 고른다 (CS16 · CS17)
export const withoutPictures = (look: CardLook): CardLook => (layersOf(look).some(hasPicture) ? repick(look) : look)
// 고른 글자색과 막을 빼고 저절로 고르게
export function repick(look: CardLook): CardLook {
  const bare = <L extends LookColors>(l: L): L => {
    const { title: _title, text: _text, veil: _veil, image, ...rest } = l
    return { ...rest, ...(image && 'gradient' in image && { image }) } as L
  }
  const day = bare(look)
  return isObj(day.dark) ? { ...day, dark: bare(day.dark as LookColors) } : day
}

// 파일 그림을 하나씩 바꿔 끼운다. to가 null을 주면 그림을 모두 뺀 꾸밈이 된다: 한쪽 화면의 그림만 남으면 그 그림에 맞추지 않은 글자색이 얹힌다
export function swapFiles(dress: Dress, to: (image: FileImage) => LookImage | null): Dress {
  const { look } = dress
  if (!look || !layersOf(look).some((l) => l.image && 'file' in l.image)) return dress
  let gone = false
  const swap = <L extends LookColors>(l: L): L => {
    if (!l.image || !('file' in l.image)) return l
    const image = to(l.image)
    if (!image) gone = true
    return image ? { ...l, image } : l
  }
  const day = swap(look)
  const next: CardLook = isObj(day.dark) ? { ...day, dark: swap(day.dark as LookColors) } : day
  return { ...dress, look: gone ? withoutPictures(look) : next }
}
export const filesIn = ({ look }: Dress): FileImage[] => (look ? layersOf(look).flatMap(({ image }) => (image && 'file' in image ? image : [])) : [])
