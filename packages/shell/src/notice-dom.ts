// 안내 쪽을 리액트 없이 DOM으로 그린다 (docs/plan/plan-notice-pages.md 5절): 리액트가 뜨기 전에 서야 하는 쪽(열쇠 판)이 쓴다.
// 짜임 · 클래스는 ui/Notice.tsx와 같다. 글은 textContent로만, 아이콘은 자료(@madeleine/icons)를 SVG 요소로 — HTML 글을 넣지 않는다.
// 고리는 모두 보통 <a>다 (라우터가 없다). 요청을 하나도 보내지 않는다
import { ICONS, type IconName, type IconNode } from '@madeleine/icons'
import { NOTICE_WORDS, noticeRuns, type Notice } from './model/notice'

const SVG = 'http://www.w3.org/2000/svg'
const ALLOWED: Record<IconNode[0], readonly string[]> = {
  path: ['d', 'fill'],
  circle: ['cx', 'cy', 'r', 'fill'],
  ellipse: ['cx', 'cy', 'rx', 'ry', 'fill'],
  line: ['x1', 'y1', 'x2', 'y2', 'fill'],
  rect: ['x', 'y', 'width', 'height', 'rx', 'ry', 'fill'],
  polyline: ['points', 'fill'],
  polygon: ['points', 'fill'],
}

function icon(doc: Document, name: IconName): SVGSVGElement {
  const svg = doc.createElementNS(SVG, 'svg')
  for (const [k, v] of Object.entries({ width: '1em', height: '1em', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', focusable: 'false', 'aria-hidden': 'true' })) svg.setAttribute(k, v)
  for (const [tag, attrs] of ICONS[name].default) {
    if (!Object.hasOwn(ALLOWED, tag)) continue
    const node = doc.createElementNS(SVG, tag)
    for (const [k, v] of Object.entries(attrs)) if (ALLOWED[tag].includes(k)) node.setAttribute(k, String(v))
    svg.append(node)
  }
  return svg
}

function el<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag)
  if (cls) node.className = cls
  if (text !== undefined) node.textContent = text
  return node
}

// 돌려주는 것: 쪽(section)과 초점을 받을 제목. 붙이는 자리 · inert · 창 제목은 부르는 쪽이 정한다
export function drawNotice(notice: Notice, doc: Document = document): { root: HTMLElement; title: HTMLHeadingElement } {
  const w = NOTICE_WORDS[notice.lang]
  const id = `notice-${notice.id}`
  const root = el(doc, 'section', `notice notice--${notice.place}`)
  root.lang = notice.lang
  root.setAttribute('aria-labelledby', id)
  root.dataset.notice = notice.id
  const box = el(doc, 'div', 'notice__box')
  const ring = el(doc, 'span', 'notice__icon')
  ring.setAttribute('aria-hidden', 'true')
  ring.append(icon(doc, notice.icon))
  const title = el(doc, 'h1', 'notice__title', notice.title)
  title.id = id
  title.tabIndex = -1
  box.append(ring, title)
  if (notice.why) box.append(el(doc, 'p', 'notice__why', notice.why))
  for (const run of noticeRuns(notice.steps)) {
    if (run.kind === 'command') {
      const wrap = el(doc, 'div', 'notice__command')
      const row = el(doc, 'div', 'notice__command-row')
      const copy = el(doc, 'button', 'notice__copy')
      copy.type = 'button'
      const label = el(doc, 'span', '', w.copy)
      label.setAttribute('aria-live', 'polite')
      copy.append(icon(doc, 'copy'), label)
      const text = run.step.text
      copy.addEventListener('click', () => {
        void doc.defaultView?.navigator.clipboard
          ?.writeText(text)
          .then(() => {
            label.textContent = w.copied
            copy.firstChild?.replaceWith(icon(doc, 'check'))
          })
          .catch(() => undefined)
      })
      row.append(el(doc, 'code', '', text), copy)
      wrap.append(el(doc, 'p', 'notice__command-label', run.step.label), row)
      box.append(wrap)
      continue
    }
    const line = el(doc, 'div', 'notice__actions')
    for (const { step, main } of run.steps) {
      const cls = main ? 'notice__action notice__action--main' : 'notice__action'
      if (step.kind === 'button') {
        const b = el(doc, 'button', cls, step.label)
        b.type = 'button'
        b.addEventListener('click', step.press)
        line.append(b)
      } else {
        const a = el(doc, 'a', cls, step.label)
        a.href = step.to
        if (step.newTab) {
          a.target = '_blank'
          a.rel = 'noreferrer'
        }
        line.append(a)
      }
    }
    box.append(line)
  }
  if (notice.detail) {
    const d = el(doc, 'details', 'notice__detail')
    d.open = notice.detail.open
    d.append(el(doc, 'summary', '', w.detail), el(doc, 'pre', '', notice.detail.text))
    box.append(d)
  }
  if (notice.more) {
    const p = el(doc, 'p', 'notice__more')
    const a = el(doc, 'a', '', notice.more.label)
    a.href = notice.more.to
    p.append(a)
    box.append(p)
  }
  root.append(box)
  return { root, title }
}
