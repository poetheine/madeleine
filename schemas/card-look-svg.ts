// 카드 배경의 SVG 검사와 다시 적기 (이슈 #264, docs/security/security-card-style.md 4절 · CS5). 의존 없는 순수 TS
// SVG 전체를 읽으려 하지 않는다: 아주 좁은 꼴만 알아보고, 모르는 것이 하나라도 있으면 받지 않는다. 돌려주는 것은 받은 글이 아니라 알아본 조각으로 다시 적은 글이다
// 그림으로만 그리므로 스크립트와 바깥 요청은 브라우저가 막는다. 여기서 막는 것은 브라우저가 안 막는 둘, 움직임과 무거움이다
const TAGS = ['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'defs', 'linearGradient', 'radialGradient', 'stop']
export const SVG_LIMITS = { bytes: 8 * 1024, tags: 300, depth: 12, number: 100_000, dash: 1, dashes: 8, tile: 8 } as const

const N = '[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d{1,2})?'
const SEP = '(?: ?, ?| )'
const all = (body: string) => new RegExp(`^(?:${body})$`)
const small = (v: string) => (v.match(new RegExp(N, 'g')) ?? []).every((n) => Math.abs(Number(n)) <= SVG_LIMITS.number)
// 지수는 두 자리까지. 1e006을 1e00과 6으로 나눠 읽으면 한도를 지나친다 (security-card-style.md 12-3절 2)
const numeric = (re: RegExp) => (v: string) => re.test(v) && !/[eE][+-]?\d{3}/.test(v) && small(v)
const is = (re: RegExp) => (v: string) => re.test(v)

const LENGTH = numeric(all(`${N}(?:px|%)?`))
const NUMBERS = numeric(all(`${N}(?:${SEP}${N})*`))
const PAINT = is(/^(?:#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|[a-zA-Z]{3,20}|url\(#[A-Za-z][\w-]{0,40}\))$/)
const MOVES = numeric(all(`(?:(?:matrix|translate|scale|rotate|skewX|skewY) ?\\( ?${N}(?:${SEP}${N}){0,5} ?\\)(?: ?, ?| )?)+`))
const oneOf = (...words: string[]) => (v: string) => words.includes(v)
// 점선의 토막이 아주 짧으면 한 줄이 수백만 토막이 된다 → 0이나 1부터, 여덟까지
const DASHES = (v: string) => {
  if (v === 'none') return true
  const parts = v.split(/[ ,]+/).map(Number)
  return NUMBERS(v) && parts.length <= SVG_LIMITS.dashes && parts.every((n) => n === 0 || n >= SVG_LIMITS.dash) && parts.some((n) => n > 0)
}

const VALUES: Record<string, (v: string) => boolean> = {
  xmlns: oneOf('http://www.w3.org/2000/svg'),
  viewBox: numeric(all(`${N}(?:${SEP}${N}){3}`)),
  preserveAspectRatio: is(/^(?:none|x(?:Min|Mid|Max)Y(?:Min|Mid|Max)(?: (?:meet|slice))?)$/),
  id: is(/^[A-Za-z][\w-]{0,40}$/),
  d: numeric(/^[MmLlHhVvCcSsQqTtAaZz0-9eE+\-., ]*$/),
  points: NUMBERS,
  transform: MOVES,
  gradientTransform: MOVES,
  gradientUnits: oneOf('userSpaceOnUse', 'objectBoundingBox'),
  spreadMethod: oneOf('pad', 'reflect', 'repeat'),
  fill: PAINT,
  stroke: PAINT,
  'stop-color': PAINT,
  'fill-rule': oneOf('nonzero', 'evenodd'),
  'clip-rule': oneOf('nonzero', 'evenodd'),
  'stroke-linecap': oneOf('butt', 'round', 'square'),
  'stroke-linejoin': oneOf('miter', 'round', 'bevel'),
  'stroke-dasharray': DASHES,
}
for (const k of ['width', 'height', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'fx', 'fy', 'offset', 'opacity', 'fill-opacity', 'stroke-opacity', 'stop-opacity', 'stroke-width', 'stroke-dashoffset', 'stroke-miterlimit']) VALUES[k] = LENGTH

const TAG = /<(\/?)([A-Za-z][\w:-]*)((?:[ \t\r\n]+[A-Za-z][\w:-]*[ \t\r\n]*=[ \t\r\n]*(?:"[^"<]*"|'[^'<]*'))*)[ \t\r\n]*(\/?)>/y
const ATTRIBUTE = /([A-Za-z][\w:-]*)[ \t\r\n]*=[ \t\r\n]*(?:"([^"]*)"|'([^']*)')/g
const named = (tag: string) => (/^[A-Za-z]{1,30}$/.test(tag) ? `<${tag}>` : '이름이 틀린 태그') // 까닭에 싣는 것은 태그 이름까지

// 까닭에는 SVG의 글 · 값을 싣지 않는다. 속성은 아는 이름일 때만 말한다
export function cleanSvg(raw: string): { svg: string } | { why: string } {
  if (new TextEncoder().encode(raw).length > SVG_LIMITS.bytes) return { why: `${SVG_LIMITS.bytes / 1024}KB까지` }
  if (/[^\t\n\r\x20-\x7e]/.test(raw)) return { why: '영문과 기호로만 적는다' }
  if (/<[!?]/.test(raw)) return { why: '설명(<!-- -->)과 선언(<? ?>)은 빼고 적는다' }
  if (raw.includes('&')) return { why: '&로 시작하는 글자는 받지 않는다' }
  const text = raw.trim()
  const open: string[] = []
  let [at, count, out, done] = [0, 0, '', false]
  while (at < text.length) {
    if (text[at] !== '<') {
      const next = text.indexOf('<', at)
      if (next < 0 || text.slice(at, next).trim()) return { why: '태그 밖의 글은 받지 않는다' }
      at = next
      continue
    }
    TAG.lastIndex = at
    const m = TAG.exec(text)
    if (!m) return { why: '태그의 꼴이 틀렸다' }
    at = TAG.lastIndex
    const [, close, tag, attributes, self] = m
    if (!TAGS.includes(tag)) return { why: `${named(tag)}은 받지 않는다` }
    if (close) {
      if (attributes || self || open.pop() !== tag) return { why: `${named(tag)}의 짝이 맞지 않는다` }
      out += `</${tag}>`
      done = !open.length
      continue
    }
    if (done || (tag === 'svg') !== !open.length) return { why: '<svg> 하나로 감싼다' }
    if (++count > SVG_LIMITS.tags) return { why: `태그는 ${SVG_LIMITS.tags}개까지` }
    if (open.length >= SVG_LIMITS.depth) return { why: `겹치는 것은 ${SVG_LIMITS.depth}번까지` }
    const seen = new Set<string>()
    let kept = ''
    for (const [, name, double, single] of attributes.matchAll(ATTRIBUTE)) {
      if (!Object.hasOwn(VALUES, name) || (name === 'xmlns' && tag !== 'svg')) return { why: `${named(tag)}에 받지 않는 속성이 있다` }
      if (seen.has(name)) return { why: `${named(tag)}에 ${name}이 두 번 있다` }
      const value = (double ?? single).replace(/[ \t\r\n]+/g, ' ').trim()
      if (!VALUES[name](value)) return { why: `${named(tag)}의 ${name}에 받지 않는 값이 있다` }
      seen.add(name)
      kept += ` ${name}="${value}"`
    }
    if (tag === 'svg' && !seen.has('xmlns')) return { why: '<svg>에 xmlns="http://www.w3.org/2000/svg"가 필요하다' }
    out += `<${tag}${kept}${self ? '/' : ''}>`
    if (self) done = !open.length
    else open.push(tag)
  }
  return done ? { svg: out } : { why: '닫히지 않은 태그가 있다' }
}

// 이어 까는 그림은 제 크기로 깔린다 → 크기가 적혀 있어야 하고, 아주 작으면 수만 장이 된다. svg = 다시 적은 글
export function tilesWell(svg: string): boolean {
  const root = svg.slice(0, svg.indexOf('>'))
  const side = (name: string) => parseFloat(new RegExp(` ${name}="([^"%]+)"`).exec(root)?.[1] ?? '0')
  return side('width') >= SVG_LIMITS.tile && side('height') >= SVG_LIMITS.tile
}
