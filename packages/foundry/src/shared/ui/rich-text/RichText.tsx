import { createContext, memo, useContext, useId, useMemo, type ComponentType, type MouseEvent, type ReactNode, type Ref } from 'react'
import { CodeText } from './CodeText'
import { matchRanges } from './code-runs'
import { CHECK_BOX, columnsOf, parseInline, parseRichText, type RichBlock, type RichInline, type RichList, type RichListItem } from './parse'
import './rich-text.css'

// 글 그리기 (spec-conversation-viewers 정한 것 6): parse.ts의 블록을 React 요소로 직접 그린다.
// 글을 HTML로 바꿔 끼워 넣지 않는다 (dangerouslySetInnerHTML 없음) — 글 속 꺾쇠 · <script>는 글자 그대로 보인다.
// 링크는 기본으로 글자 그대로. links를 켠 화면(세션 기록 보기)에서만 그린다 — http · https는 누르는 고리, 상대 경로는 누르지 못하는 글 (18절 5). 검색어 강조도 <mark> 요소로

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// 검색어를 찾는 틀. 빈칸만 있으면 null (강조 없음)
export function highlightPattern(query: string | undefined): RegExp | null {
  const q = query?.trim()
  if (!q) return null
  return new RegExp(escapeRegExp(q), 'giu')
}

// 글자 조각 하나에 검색어 강조를 입힌다 (요소로)
export function Highlighted({ text, pattern }: { text: string; pattern: RegExp | null }): ReactNode {
  const ranges = matchRanges(text, pattern)
  if (ranges.length === 0) return text
  const out: ReactNode[] = []
  let last = 0
  for (const r of ranges) {
    if (r.from > last) out.push(text.slice(last, r.from))
    out.push(
      <mark key={r.from} className="rich-text__mark">
        {text.slice(r.from, r.to)}
      </mark>,
    )
    last = r.to
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

const LinksOn = createContext(false)
// 할 일 상자를 켠 화면 (docs/spec/spec-document-checkbox.md 3절). 줄(0부터)마다: null = 글자 그대로 · press = 눌리는 상자 · 빔 = 보이기만 하는 상자
export type RichChecks = (line: number) => { press?: () => void } | null
const ChecksOn = createContext<RichChecks | null>(null)
const LOOK_ONLY: RichChecks = () => ({})

// 상자 하나와 그 할 일의 글(children)을 그리는 것. 글을 눌러도 상자가 바뀐다. press가 없으면 보이기만 한다. name = 화면 읽기가 읽는 이름
export type RichCheckProps = { done: boolean; name: string; press?: () => void; children: ReactNode }
export function BrowserCheck({ done, name, press, children, ref }: RichCheckProps & { ref?: Ref<HTMLInputElement> }) {
  const id = useId()
  if (!press)
    return (
      <>
        <span className="rich-text__check" data-done={done || undefined} aria-hidden="true" />
        {children}
      </>
    )
  return (
    <>
      <input ref={ref} id={id} type="checkbox" className="rich-text__check" checked={done} onChange={press} aria-label={name} />
      <label htmlFor={id}>{children}</label>
    </>
  )
}
const CheckDraw = createContext<ComponentType<RichCheckProps>>(BrowserCheck)

// 끌어서 글을 고르고 손을 떼도 누름이 온다 — 상자는 바뀌지 않는다. 제자리에서 두 번 누른 것은 낱말이 골라져도 상자처럼 두 번 바뀐다. 글 속의 고리는 브라우저가 고리만 누른다
const DRAGGED = 3 // px. 이만큼까지는 손떨림
let downAt = [0, 0]
const keepDown = (e: MouseEvent) => void (downAt = [e.clientX, e.clientY])
const keepSelected = (e: MouseEvent) => {
  if (e.detail === 0 || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) <= DRAGGED) return
  const picked = window.getSelection()
  if (picked && !picked.isCollapsed && picked.containsNode(e.currentTarget, true)) e.preventDefault()
}

function Pieces({ parts, pattern }: { parts: RichInline[]; pattern: RegExp | null }): ReactNode {
  return parts.map((p, i) => {
    if (p.type === 'text') return <Highlighted key={i} text={p.text} pattern={pattern} />
    if (p.type === 'code')
      return (
        <code key={i} className="rich-text__code">
          <Highlighted text={p.text} pattern={pattern} />
        </code>
      )
    const inner = <Pieces parts={p.parts} pattern={pattern} />
    if (p.type === 'strong') return <strong key={i}>{inner}</strong>
    return p.href ? (
      <a key={i} className="rich-text__link" href={p.href} title={p.title} target="_blank" rel="noopener noreferrer">
        {inner}
      </a>
    ) : (
      <span key={i} className="rich-text__path" title={p.title}>
        {inner}
      </span>
    )
  })
}

function Inline({ text, pattern }: { text: string; pattern: RegExp | null }) {
  return <Pieces parts={parseInline(text, useContext(LinksOn))} pattern={pattern} />
}

// 여러 줄을 줄바꿈(<br>)으로 잇는다
function Lines({ lines, pattern }: { lines: string[]; pattern: RegExp | null }) {
  return (
    <>
      {lines.map((line, i) => (
        <span key={i}>
          {i > 0 && <br />}
          <Inline text={line} pattern={pattern} />
        </span>
      ))}
    </>
  )
}

// 상자의 이름: 그 줄의 글에서 꾸밈을 뺀 것
const plain = (parts: RichInline[]): string => parts.map((p) => ('parts' in p ? plain(p.parts) : p.text)).join('')

function Item({ item, pattern, bullet }: { item: RichListItem; pattern: RegExp | null; bullet: number }) {
  const [links, checks, Check] = [useContext(LinksOn), useContext(ChecksOn), useContext(CheckDraw)]
  const box = item.check && checks?.(item.check.line)
  const subs = item.lists.map((sub, j) => <List key={j} list={sub} pattern={pattern} bullet={bullet} />)
  if (!item.check || !box)
    return (
      <li className="rich-text__li">
        <Lines lines={item.text.split('\n')} pattern={pattern} />
        {subs}
      </li>
    )
  const { done } = item.check
  const lines = item.text.replace(CHECK_BOX, '').split('\n')
  lines[0] = lines[0].trim()
  return (
    <li className="rich-text__li rich-text__li--check">
      {!box.press && <span className="sr-only">{done ? '한 것' : '할 것'} </span>}
      <Check done={done} name={plain(parseInline(lines[0], links)) || '빈 할 일'} press={box.press}>
        <span className={done ? 'rich-text__done' : undefined} onMouseDown={box.press && keepDown} onClick={box.press && keepSelected}>
          <Lines lines={lines} pattern={pattern} />
        </span>
      </Check>
      {subs}
    </li>
  )
}

// 겹친 목록 (이슈 #52): 단마다 제 <ol>/<ul>, 하위 목록은 부모 <li> 안에.
// bullet = 바깥에 있는 점 목록 수 — 점 모양을 단마다 •(1) ◦(2) ▪(3, 그 아래도) 로 가른다 (rich-text.css의 data-bullet)
function List({ list, pattern, bullet }: { list: RichList; pattern: RegExp | null; bullet: number }) {
  const inner = list.ordered ? bullet : bullet + 1
  const items = list.items.map((item, i) => <Item key={i} item={item} pattern={pattern} bullet={inner} />)
  return list.ordered ? (
    <ol className="rich-text__list rich-text__list--ol" start={list.start === 1 ? undefined : list.start}>
      {items}
    </ol>
  ) : (
    <ul className="rich-text__list rich-text__list--ul" data-bullet={Math.min(inner, 3)}>
      {items}
    </ul>
  )
}

function Block({ block, pattern }: { block: RichBlock; pattern: RegExp | null }) {
  switch (block.type) {
    case 'paragraph':
      return (
        <p className="rich-text__p">
          <Lines lines={block.lines} pattern={pattern} />
        </p>
      )
    case 'heading':
      return (
        <p className={`rich-text__h rich-text__h--${Math.min(block.level, 4)}`}>
          <Inline text={block.text} pattern={pattern} />
        </p>
      )
    case 'plain':
      return (
        <div className="rich-text__plain">
          <Highlighted text={block.text} pattern={pattern} />
        </div>
      )
    case 'rule':
      return <hr className="rich-text__rule" />
    case 'quote':
      return (
        <blockquote className="rich-text__quote">
          <Lines lines={block.lines} pattern={pattern} />
        </blockquote>
      )
    case 'code':
      return (
        <div className="rich-text__pre-wrap">
          {block.lang && <span className="rich-text__lang">{block.lang}</span>}
          <pre className="rich-text__pre" tabIndex={0}>
            <CodeText lang={block.lang} text={block.text} pattern={pattern} />
          </pre>
        </div>
      )
    case 'list':
      return <List list={block} pattern={pattern} bullet={0} />
    case 'table': {
      const cols = columnsOf(block)
      const cell = (row: string[], c: number) => row[c] ?? ''
      const style = (c: number) => (block.align[c] ? { textAlign: block.align[c]! } : undefined)
      return (
        <div className="rich-text__table-wrap" tabIndex={0}>
          <table className="rich-text__table">
            <thead>
              <tr>
                {Array.from({ length: cols }, (_, c) => (
                  <th key={c} style={style(c)}>
                    <Inline text={cell(block.head, c)} pattern={pattern} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r}>
                  {Array.from({ length: cols }, (_, c) => (
                    <td key={c} style={style(c)}>
                      <Inline text={cell(row, c)} pattern={pattern} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    }
  }
}

// text: 그릴 글. highlight: 강조할 검색어 (대소문자 가리지 않음). links: [글](주소)를 그릴지 (기본 꺼짐). checks: 할 일 상자를 그릴지 (기본 꺼짐, true = 보이기만). checkbox: 그 상자를 그리는 것 (기본 브라우저 상자)
export const RichText = memo(function RichText({ text, highlight, links = false, checks, checkbox = BrowserCheck, className }: { text: string; highlight?: string; links?: boolean; checks?: true | RichChecks; checkbox?: ComponentType<RichCheckProps>; className?: string }) {
  const blocks = useMemo(() => parseRichText(text, !!checks), [text, !checks])
  const pattern = useMemo(() => highlightPattern(highlight), [highlight])
  return (
    <div className={className ? `rich-text ${className}` : 'rich-text'}>
      <LinksOn value={links}>
        <ChecksOn value={checks === true ? LOOK_ONLY : (checks ?? null)}>
          <CheckDraw value={checkbox}>
            {blocks.map((b, i) => (
              <Block key={i} block={b} pattern={pattern} />
            ))}
          </CheckDraw>
        </ChecksOn>
      </LinksOn>
    </div>
  )
})
