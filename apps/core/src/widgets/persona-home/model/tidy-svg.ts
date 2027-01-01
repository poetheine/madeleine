import { cleanSvg, SVG_LIMITS } from '@schemas/card-look-svg'

// 붙여 넣은 SVG를 받는 꼴로 다듬기 (이슈 #264, docs/security/security-card-style.md CS6). 다듬는 것은 화면이고 받을지를 정하는 것은 cleanSvg다 — 서버도 저장할 때 같은 함수로 다시 본다.
// 덜어 내는 것은 그림에 보이지 않는 것뿐이다: 설명 · 선언 · 이름 글 · 편집기의 표시. 보이는 것(글자 · 가림 · 번짐 …)은 남겨 두어 cleanSvg가 태그 이름으로 거절하게 한다
const RAW_MAX = 200_000 // 글자. 다듬어도 8KB가 될 수 없는 것을 풀지 않는다
const DROP_TAGS = ['title', 'desc', 'metadata']
const DROP_NAMES = /^(?:xmlns|version|baseProfile|class|role|tabindex|focusable|enable-background|style|aria-.*|data-.*)$/
const SVG_NS = 'http://www.w3.org/2000/svg'
const FROM_STYLE = ['fill', 'stroke', 'opacity', 'fill-opacity', 'stroke-opacity', 'stop-color', 'stop-opacity', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset', 'fill-rule', 'clip-rule']
const HARMLESS = ['-inkscape-stroke', 'font-variation-settings', 'font-family', 'font-size', 'font-weight', 'line-height'] // 글자를 받지 않으므로 글꼴은 듣는 곳이 없다

const DEEP = 'deep'

// 속성과 style을 하나로. style은 같은 이름의 속성보다 앞선다
function partsOf(el: Element, used: ReadonlySet<string>): Map<string, string> {
  const given = new Map<string, string>()
  for (const a of el.attributes) if (!a.prefix && !DROP_NAMES.test(a.name) && !HARMLESS.includes(a.name) && (a.name !== 'id' || used.has(a.value))) given.set(a.name, a.value)
  for (const line of (el.getAttribute('style') ?? '').split(';')) {
    const at = line.indexOf(':')
    const name = line.slice(0, at).trim().toLowerCase()
    const value = line.slice(at + 1).replace(/!important/i, '').trim()
    if (at < 0 || HARMLESS.includes(name) || (value === 'none' && name !== 'display' && !FROM_STYLE.includes(name))) continue
    given.set(FROM_STYLE.includes(name) || name === 'display' ? name : `style-${name}`, value) // 모르는 것은 그대로 남아 거절된다
  }
  if (given.get('display') === 'inline') given.delete('display') // 처음 값과 같다
  return given
}
// used = 어디선가 부르는 id. 부르지 않는 id는 편집기가 붙인 이름이다
function write(el: Element, used: ReadonlySet<string>, depth = 1): string {
  if (depth > SVG_LIMITS.depth) throw new Error(DEEP)
  const given = partsOf(el, used)
  // 숨긴 층은 통째로 뺀다. 그 안의 것을 밖에서 부르면 빼면 그림이 달라지므로 display를 남겨 거절되게 한다
  if (given.get('display') === 'none' && ![el, ...el.querySelectorAll('[id]')].some((x) => used.has(x.id))) return ''
  const inside = [...el.children].filter((c) => c.namespaceURI === SVG_NS && !DROP_TAGS.includes(c.localName)).map((c) => write(c, used, depth + 1)).join('')
  const words = [...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue?.trim()) ? '.' : '' // 태그 밖의 글이 있으면 거절되게
  const attributes = [...given].map(([k, v]) => ` ${k}="${v.replace(/[<>"&]/g, '?')}"`).join('')
  return `<${el.localName}${attributes}>${words}${inside}</${el.localName}>`
}

// <? … ?>와 <!DOCTYPE …>을 덜어 낸다. 앞에서 뒤로 한 번만 훑는다: 되돌아가며 맞춰 보는 식은 닫지 않은 글에서 탭을 멈춘다. 끝이 없으면 null
function withoutDeclarations(raw: string): string | null {
  const open = /<(?:\?|!DOCTYPE)/gi
  const edge = /[>[]/g
  let [out, at] = ['', 0]
  for (let m = open.exec(raw); m; m = open.exec(raw)) {
    out += raw.slice(at, m.index)
    let end: number
    if (m[0] === '<?') end = raw.indexOf('?>', open.lastIndex) + 1
    else {
      edge.lastIndex = open.lastIndex
      const first = edge.exec(raw)
      const inner = first?.[0] === '[' ? raw.indexOf(']', first.index) : first?.index
      end = inner === undefined || inner < 0 ? 0 : raw.indexOf('>', inner)
    }
    if (end <= 0) return null
    at = open.lastIndex = end + 1
  }
  return out + raw.slice(at)
}

// 문서에 붙이지 않고 푼다. 풀리지 않으면 null
function tidy(raw: string): string | null {
  if (raw.length > RAW_MAX || /<!ENTITY/i.test(raw)) return null
  const text = withoutDeclarations(raw)?.replace(/^[\s\uFEFF]+/, '')
  // 선언 사이에 <?x?>를 끼운 글은 덜어 낸 뒤에 선언이 다시 이어진다 → 풀지 않는다
  if (text === undefined || /<!(?:DOCTYPE|ENTITY)/i.test(text)) return null
  const named = /^<svg(?![^>]*\sxmlns=)/.test(text) ? text.replace('<svg', `<svg xmlns="${SVG_NS}"`) : text
  const root = new DOMParser().parseFromString(named, 'image/svg+xml').documentElement
  if (root.localName !== 'svg' || root.querySelector('parsererror')) return null
  const used = new Set([...text.matchAll(/url\(\s*['"]?#([^'")\s]+)/g)].map((m) => m[1]))
  return write(root, used).replace('<svg', `<svg xmlns="${SVG_NS}"`)
}

export type ReadSvg = { svg: string; tidied: boolean } | { why: string }
// 받는 꼴이면 그대로, 아니면 다듬어서 한 번 더
export function readSvg(raw: string): ReadSvg {
  if (!raw.trim()) return { why: 'SVG 코드를 붙여 넣는다' }
  const first = cleanSvg(raw)
  if ('svg' in first) return { ...first, tidied: false }
  try {
    const again = tidy(raw)
    const next = again === null ? first : cleanSvg(again)
    return 'svg' in next ? { ...next, tidied: true } : next
  } catch (e) {
    return { why: (e as Error).message === DEEP || e instanceof RangeError ? `겹치는 것은 ${SVG_LIMITS.depth}번까지` : '이 글을 풀지 못했다' }
  }
}
