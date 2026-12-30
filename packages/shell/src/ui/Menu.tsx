import { Icon } from '@madeleine/icons'
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'

// 메뉴 하나 (이슈 #142, docs/plan/plan-primeui-out.md 4절): 페르소나 배지 · 톱니 · 깊이 2가 함께 쓴다. 라이브러리 없음.
// 맨 위 층에 뜨기 · 바깥 누르면 닫기 · Esc · 닫은 뒤 초점 되돌리기는 브라우저의 popover가 하고, 여기는 자리 잡기와 글쇠만.
// 열면 초점은 메뉴 자신에 선다 — 첫 화살표가 첫(끝) 항목이다

export type MenuEntry =
  | { kind: 'item'; key: string; body: ReactNode; disabled?: boolean; current?: boolean; onSelect?: () => void } // current = 지금 것 (체크 표시)
  | { kind: 'check'; key: string; body: ReactNode; checked: boolean; onSelect: () => void }
  | { kind: 'separator'; key: string }
  | { kind: 'group'; key: string; label: string; entries: MenuEntry[] } // 이름이 있는 묶음 — 묶음 안에 묶음은 두지 않는다

type MenuProps = {
  heading: string // 머리 글 = 메뉴의 이름
  button: { className: string; label: string; title?: string; style?: CSSProperties; face: ReactNode }
  entries: MenuEntry[]
  bare?: true // 머리 글을 그리지 않는다 (묶음마다 제 이름이 있을 때)
  onOpen?: () => void
  side?: 'bottom' | 'right' // 펼치는 쪽. 자리가 모자라면 위나 아래로
}

const ITEMS = '[role^="menuitem"]:not([aria-disabled])'
const GAP = { bottom: 4, right: 8 } // 단추와의 사이
const EDGE = 8 // 창 가장자리에서 남길 틈

const clamp = (v: number, max: number) => Math.max(EDGE, Math.min(v, max - EDGE))
// 첫 글자로 찾을 때의 이름: 배지(aria-hidden)의 글자는 이름이 아니다
const nameOf = (item: Element) =>
  [...item.childNodes].map((n) => (n instanceof Element && n.ariaHidden === 'true' ? '' : n.textContent)).join('').trim().toLowerCase()

export function Menu({ heading, button, entries, bare, onOpen, side = 'bottom' }: MenuProps) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const [mounted, setMounted] = useState(false) // 닫힌 메뉴는 DOM에 없다. 닫는 움직임이 끝나면 내린다
  const [open, setOpen] = useState(false)

  const place = () => {
    const menu = box.current
    const at = trigger.current?.getBoundingClientRect()
    if (!menu || !at) return
    const [w, h] = [menu.offsetWidth, menu.offsetHeight]
    const [vw, vh] = [document.documentElement.clientWidth, window.innerHeight]
    const beside = side === 'right' && at.right + GAP.right + w <= vw - EDGE
    const below = at.bottom + GAP.bottom
    const above = at.top - GAP.bottom - h
    const up = at.bottom - h // 옆으로 펼칠 때: 단추와 아래 끝을 맞추고, 위가 모자라면 위 끝을 맞춘다
    const top = beside ? (up >= EDGE ? up : at.top) : below + h > vh - EDGE && above >= EDGE ? above : below
    menu.style.left = `${clamp(beside ? at.right + GAP.right : at.left, vw - w)}px`
    menu.style.top = `${clamp(top, vh - h)}px`
  }
  useEffect(() => {
    if (!open) return
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  })

  // 열린 채 줄이 늘거나 줄면 (onOpen이 읽은 것) 자리를 다시 잡는다
  useLayoutEffect(() => {
    if (open) place()
  }, [entries.length])

  const hide = () => box.current?.hidePopover()
  const toggle = (e: MouseEvent) => {
    e.preventDefault() // 여닫기는 여기서 (그리고 바로 자리를 잡으려고). popoverTarget은 "이 단추는 바깥이 아니다"를 알린다
    if (open) return hide()
    flushSync(() => setMounted(true))
    box.current?.showPopover()
    place()
    box.current?.focus({ preventScroll: true })
    onOpen?.()
  }
  const unmountAfterMove = async () => {
    await Promise.allSettled((box.current?.getAnimations() ?? []).map((a) => a.finished))
    if (!box.current?.matches(':popover-open')) setMounted(false) // 닫는 중에 다시 열었으면 그대로
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') return e.stopPropagation() // 메뉴만 닫는다 — 뒤에 열린 서랍은 다음 Esc에
    if (e.key === 'Tab') return hide() // 초점이 단추로 돌아간 뒤 거기서 다음 칸으로
    const items = [...(box.current?.querySelectorAll<HTMLElement>(ITEMS) ?? [])]
    const i = items.indexOf(document.activeElement as HTMLElement)
    const typed = e.key.length === 1 && e.key !== ' ' && !e.metaKey && !e.ctrlKey
    if (e.altKey && e.key === 'ArrowUp') hide()
    else if (e.key === 'ArrowDown') items[(i + 1) % items.length]?.focus()
    else if (e.key === 'ArrowUp') items.at(i < 0 ? -1 : i - 1)?.focus()
    else if (e.key === 'Home') items[0]?.focus()
    else if (e.key === 'End') items.at(-1)?.focus()
    else if (typed) [...items.slice(i + 1), ...items.slice(0, i + 1)].find((el) => nameOf(el).startsWith(e.key.toLowerCase()))?.focus()
    else return
    e.preventDefault()
  }
  // 마우스가 지나는 줄이 지금 줄이다 (글쇠와 밝힘이 둘로 갈리지 않게)
  const onMouseMove = (e: MouseEvent) => {
    const item = (e.target as Element).closest<HTMLElement>(ITEMS)
    if (item && item !== document.activeElement) item.focus({ preventScroll: true })
  }
  const pick = (run?: () => void) => () => {
    hide()
    run?.()
  }

  const draw = (e: MenuEntry): ReactNode => {
    if (e.kind === 'separator') return <hr key={e.key} />
    if (e.kind === 'group')
      return (
        <div key={e.key} role="group" aria-labelledby={`${id}-${e.key}`}>
          <div className="shell-menu__head" id={`${id}-${e.key}`}>
            {e.label}
          </div>
          {e.entries.map(draw)}
        </div>
      )
    const on = e.kind === 'check' ? e.checked : e.current
    return (
      <button
        key={e.key}
        type="button"
        role={e.kind === 'check' ? 'menuitemcheckbox' : 'menuitem'}
        aria-checked={e.kind === 'check' ? e.checked : undefined}
        aria-current={(e.kind === 'item' && e.current) || undefined}
        aria-disabled={(e.kind === 'item' && e.disabled) || undefined}
        tabIndex={-1}
        className="shell-menu__item"
        onClick={e.kind === 'item' && e.disabled ? undefined : pick(e.onSelect)}
      >
        {e.body}
        {on && (
          <span className="shell-menu__check">
            <Icon name="check" />
          </span>
        )}
      </button>
    )
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={button.className}
        style={button.style}
        aria-label={button.label}
        title={button.title}
        aria-haspopup="menu"
        aria-expanded={open}
        popoverTarget={id}
        onClick={toggle}
      >
        {button.face}
      </button>
      {mounted && (
        <div
          ref={box}
          id={id}
          popover="auto"
          role="menu"
          aria-label={heading}
          tabIndex={-1}
          className="shell-menu"
          onBeforeToggle={(e) => setOpen(e.newState === 'open')}
          onToggle={(e) => e.newState === 'closed' && unmountAfterMove()}
          onKeyDown={onKeyDown}
          onMouseMove={onMouseMove}
          onMouseDown={(e) => e.preventDefault()} // 막힌 줄 · 머리 글을 눌러도 초점이 옮겨 가지 않게
        >
          {!bare && <div className="shell-menu__head">{heading}</div>}
          {entries.map(draw)}
        </div>
      )}
    </>
  )
}
