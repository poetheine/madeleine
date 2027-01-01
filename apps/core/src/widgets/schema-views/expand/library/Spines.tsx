import { memo, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type RefObject } from 'react'
import type { Label, LabelColor } from '@/entities/label'
import { Legend } from '@madeleine/foundry/ui'
import type { Book } from '../libraryRows'
import { Spine } from './Faces'
import { booksIn, hasLeft, nameOf, NO_ROW, type Row } from './rows'
import { useSpineLook, type SpineLook } from './spineLook'
import './library.css'

// 책장 보기 (docs/plan/plan-bookshelf.md 3-3 · 3-6절, docs/plan/plan-view-switch.md 5절): 선반 여럿이 한 판에 이어 서고, 레이블의 이름은 북엔드에 적힌다.
// 줄 높이가 같은 줄바꿈 + 되풀이 바탕이라 폭을 재지 않는다. 찾기 · 거르기에 맞지 않는 책은 빼지 않고 흐리게 — 책의 자리가 바뀌지 않는다.
// 책마다 단추 하나이고, Tab은 책에 한 번만 선다. 안에서는 화살표 · Home · End로 다니고 흐린 책은 건너뛴다. 무엇을 펼쳤는지는 부르는 판이 쥔다.
// 북엔드도 단추다 (plan-bookshelf.md 16절): 누르면 그 레이블이 붙은 책이 어느 선반에 있든 밝아진다. Tab은 지금 책이 선 선반의 북엔드에 한 번만 서고, 화살표는 북엔드끼리 오간다

type Props = {
  base: string // 책의 id 앞머리: <base>-row-<번호>
  rows: readonly Row[]
  hits: ReadonlySet<number> // 찾기 · 거르기에 맞는 책
  marked: boolean // 찾거나 거르는 중 → 맞는 책이 조금 올라온다
  openId: number | null // 오른쪽 칸에 펼친 책
  stop: number | undefined // Tab이 서는 책
  lit: number | null | undefined // 눌린 북엔드의 레이블. null = 아직 자리 없음, undefined = 없음
  onPick: (id: number) => void
  onLight: (row: Row) => void
  onMove: (id: number, then: () => void) => void // 화살표로 옮긴다. 고치던 것이 있으면 답을 들은 뒤에 then(초점)
}

// 책 아래의 표시 둘: 널 앞으로 늘어진 끈 = 남긴 기록 · 그 아래의 세모 = 읽는 중. 자리와 모양이 달라 한 책에 함께 있어도 겹치지 않는다.
// 글(%)은 책의 폭을 넘어 이웃과 겹쳤다 — 단추의 이름과 오른쪽 상세에 있다
const RIBBON = <span className="bs-ribbon" />
const READING = <span className="bs-reading" />

const labelStyle = (color: LabelColor = 'gray') => ({ '--l-bg': `var(--label-${color}-bg)`, '--l-fg': `var(--label-${color}-fg)`, '--l-line': `var(--label-${color}-line)` }) as CSSProperties
const idOf = (el: Element | null) => Number(el?.closest<HTMLElement>('[data-book]')?.dataset.book ?? NaN)

export function Spines({ base, rows, hits, marked, openId, stop, lit, onPick, onLight, onMove }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const look = useSpineLook() // 설정 › 책장에서 고른 것

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && e.repeat) return e.preventDefault() // 누르고 있으면 여닫기를 되풀이하지 않게
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    const at = document.activeElement
    if (at?.matches('.bs-end')) return alongEnds(e, root.current!, at)
    const all = [...(root.current?.querySelectorAll<HTMLElement>('[data-book]') ?? [])].filter((el) => !el.dataset.dim || el === at)
    const i = all.findIndex((el) => el === at)
    if (i < 0) return
    const go: Record<string, () => HTMLElement | undefined> = { ArrowRight: () => all[i + 1], ArrowLeft: () => all[i - 1], Home: () => all[0], End: () => all.at(-1), ArrowDown: () => beside(all, i, 1), ArrowUp: () => beside(all, i, -1) }
    if (!Object.hasOwn(go, e.key)) return
    e.preventDefault()
    const to = go[e.key]()
    if (to && to !== at) onMove(idOf(to), () => to.focus())
  }

  // 북엔드에 적을 권수: 다른 선반에 선 책도 센다
  const count = (label: Label | null) => (label ? booksIn(rows).filter((b) => b.labelIds.includes(label.id)) : (rows.find((r) => !r.label)?.books ?? [])).length
  const endStop = Math.max(0, rows.findIndex((r) => r.books.some((b) => b.id === stop)))
  return (
    <div
      className="bs-rows"
      ref={root}
      role="group"
      aria-label="책장"
      aria-describedby={`${base}-keys`}
      onKeyDown={onKey}
      onClick={(e) => {
        const id = idOf(e.target as Element)
        if (!Number.isNaN(id)) onPick(id)
      }}
    >
      {rows.map((row, i) => {
        const { label, books } = row
        const id = `${base}-on-${label?.id ?? 'none'}`
        const name = label?.name ?? NO_ROW
        return (
          <section key={id} className="bs-group" aria-labelledby={id}>
            <h3 className="bs-post">
              <button type="button" className="bs-end" data-none={!label || undefined} style={labelStyle(label?.color)} aria-label={`${name}, ${count(label)}권`} aria-pressed={lit !== undefined && lit === (label?.id ?? null)} tabIndex={i === endStop ? 0 : -1} onClick={(e) => (e.currentTarget.focus(), onLight(row))}>
                <span id={id}>{name}</span>
              </button>
            </h3>
            <ul className="bs-row" role="list">
              {books.map((b) => (
                <Place key={b.id} id={`${base}-row-${b.id}`} book={b} hit={hits.has(b.id)} marked={marked} open={openId === b.id} stop={stop === b.id} look={look} />
              ))}
            </ul>
          </section>
        )
      })}
      <NameTag root={root} />
    </div>
  )
}

// 책장에 있는 표시만 말한다: 없는 표시의 뜻은 찾아도 맞춰 볼 책이 없다. 찾기 · 거르기로는 바뀌지 않게 모든 책으로 본다
export function SpineLegend({ books }: { books: readonly Book[] }) {
  const items = [
    books.some((b) => b.reading) && { key: 'reading', mark: READING, text: '읽는 중' },
    books.some(hasLeft) && { key: 'left', mark: RIBBON, text: '남긴 기록 있음' },
  ]
  return <Legend label="책 아래 표시의 뜻" items={items.filter((x) => x !== false)} />
}

// 달라진 책만 다시 그린다 (천 권에서도 찾는 말을 치는 대로 따라오게)
const Place = memo(function Place({ id, book, hit, marked, open, stop, look }: { id: string; book: Book; hit: boolean; marked: boolean; open: boolean; stop: boolean; look: SpineLook }) {
  return (
    <li className="bs-place" data-reading={book.reading || undefined}>
      <button type="button" id={id} className="bs-book" data-book={book.id} data-open={open || undefined} data-dim={!hit || undefined} data-hit={(marked && hit) || undefined} tabIndex={stop ? 0 : -1} aria-pressed={open} aria-label={nameOf(book, hit)}>
        <Spine book={book} look={look} />
      </button>
      {hasLeft(book) && RIBBON}
      {book.reading && READING}
    </li>
  )
})

// 가리킨 책이나 초점이 선 책의 온 이름 한 줄. 북엔드면 이름과 권수. 책장 밖으로 나가지 않는다. 화면 읽기에는 단추의 이름이 이미 있다
function NameTag({ root }: { root: RefObject<HTMLDivElement | null> }) {
  const [el, setEl] = useState<HTMLElement | null>(null)
  const tag = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const box = root.current!
    const bookOf = (e: Event) => (e.target as Element).closest<HTMLElement>('[data-book], .bs-end')
    const over = (e: PointerEvent) => e.pointerType === 'mouse' && setEl(bookOf(e))
    const focus = (e: FocusEvent) => setEl(bookOf(e))
    const off = () => setEl(null)
    box.addEventListener('pointerover', over)
    box.addEventListener('pointerleave', off)
    box.addEventListener('focusin', focus)
    box.addEventListener('focusout', off)
    window.addEventListener('resize', off)
    return () => {
      box.removeEventListener('pointerover', over)
      box.removeEventListener('pointerleave', off)
      box.removeEventListener('focusin', focus)
      box.removeEventListener('focusout', off)
      window.removeEventListener('resize', off)
    }
  }, [root])
  useLayoutEffect(() => {
    if (!el || !tag.current) return
    if (!el.isConnected) return setEl(null)
    const t = tag.current
    const b = el.parentElement!.getBoundingClientRect()
    const row = el.dataset.book ? b : el.closest('.bs-group')!.getBoundingClientRect() // 북엔드는 묶음의 첫 줄에 있다
    const r = root.current!.getBoundingClientRect()
    t.style.top = `${row.top - r.top}px`
    t.style.left = `${Math.max(0, Math.min(r.width - t.offsetWidth, b.left - r.left + b.width / 2 - t.offsetWidth / 2))}px`
  })
  if (!el) return null
  return (
    <span className="bs-name" ref={tag} aria-hidden="true" style={{ '--book-h': `${el.offsetHeight}px` } as CSSProperties}>
      {el.querySelector('.bs-spine__title')?.textContent ?? el.ariaLabel}
    </span>
  )
}

// 북엔드에서: 화살표 = 옆 북엔드, Home · End = 처음 · 끝. 책으로는 Tab
function alongEnds(e: KeyboardEvent, root: HTMLElement, at: Element) {
  const ends = [...root.querySelectorAll<HTMLElement>('.bs-end')]
  const i = ends.indexOf(at as HTMLElement)
  const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: ends.length - 1 }[e.key]
  if (to === undefined) return
  e.preventDefault()
  ends[to]?.focus()
}

// 위 · 아래 줄에서 가로로 가장 가까운 책
function beside(all: readonly HTMLElement[], i: number, dir: 1 | -1): HTMLElement | undefined {
  const boxOf = (el: HTMLElement) => el.parentElement!.getBoundingClientRect() // 책은 올라오고 기대므로 자리로 잰다
  const here = boxOf(all[i])
  const others = all.map((el) => ({ el, box: boxOf(el) })).filter(({ box }) => (box.top - here.top) * dir > 1)
  if (!others.length) return undefined
  const top = others.reduce((t, { box }) => (dir > 0 ? Math.min(t, box.top) : Math.max(t, box.top)), others[0].box.top)
  const center = here.left + here.width / 2
  const far = (box: DOMRect) => Math.abs(box.left + box.width / 2 - center)
  return others.filter((r) => Math.abs(r.box.top - top) < 1).reduce((a, b) => (far(b.box) < far(a.box) ? b : a)).el
}
