import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

// 탭 줄 (이슈 #142 걸음 3): 누르면 열리고 같은 것을 다시 누르면 닫히는 단추들 — 위 탭 줄(서랍)과 메시지의 처리 과정(바로 아래 칸)이 함께 쓴다. 라이브러리 없음.
// 하나가 늘 골라져 있는 탭이 아니라서 탭 역할을 주지 않고 열림(aria-expanded)만 알린다. Tab은 줄에 한 번만 서고, 안에서는 화살표 · Home · End.
// 폭이 모자라면 줄 안에서 밀린다: 화살표로 옮기면 저절로 보이고, 마우스에는 앞뒤 단추

export type OpenTab = { key: string; face: ReactNode; label?: string; title?: string; disabled?: boolean }
export type OpenTabsProps = {
  id: string // 단추의 id = openTabId(id, key)
  label: string
  tabs: OpenTab[]
  open: string | null
  onOpen: (key: string | null) => void
  small?: boolean
  controls?: string // 열리는 칸의 id
}

export const openTabId = (id: string, key: string) => `${id}-${key}`

export function OpenTabs({ id, label, tabs, open, onOpen, small, controls }: OpenTabsProps) {
  const root = useRef<HTMLDivElement>(null)
  const row = useRef<HTMLDivElement>(null)
  const [last, setLast] = useState<string | null>(null) // 마지막으로 초점이 선 단추
  const [room, setRoom] = useState({ over: false, prev: false, next: false })
  const live = tabs.filter((t) => !t.disabled)
  const stop = (live.find((t) => t.key === last) ?? live.find((t) => t.key === open) ?? live[0])?.key

  const measure = () => {
    const [box, el] = [root.current, row.current]
    if (!box || !el) return
    const over = el.scrollWidth > box.clientWidth + 1 // 앞뒤 단추를 뺀 폭이 아니라 줄 전체의 폭과 견준다 — 단추가 나왔다 들어갔다 하지 않게
    const now = { over, prev: over && el.scrollLeft > 1, next: over && el.scrollWidth - el.clientWidth - el.scrollLeft > 1 }
    setRoom((r) => (r.over === now.over && r.prev === now.prev && r.next === now.next ? r : now))
  }
  useEffect(() => {
    if (!root.current) return
    const ro = new ResizeObserver(measure)
    ro.observe(root.current)
    return () => ro.disconnect()
  }, [])
  useEffect(measure, [tabs, room.over])

  const onKeyDown = (e: KeyboardEvent) => {
    const items = [...(row.current?.querySelectorAll<HTMLButtonElement>('button:enabled') ?? [])]
    const i = items.indexOf(document.activeElement as HTMLButtonElement)
    const to = { ArrowRight: (i + 1) % items.length, ArrowLeft: (i - 1 + items.length) % items.length, Home: 0, End: items.length - 1 }[e.key]
    if (to === undefined || i < 0 || e.altKey || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    items[to].focus()
  }
  const nav = (dir: -1 | 1, face: string) => (
    <button type="button" className="open-tabs__nav" aria-hidden tabIndex={-1} disabled={dir < 0 ? !room.prev : !room.next} onMouseDown={(e) => e.preventDefault()} onClick={() => row.current?.scrollBy({ left: dir * row.current.clientWidth * 0.8 })}>
      {face}
    </button>
  )

  return (
    <div ref={root} className="open-tabs" data-small={small || undefined}>
      {room.over && nav(-1, '‹')}
      <div ref={row} role="toolbar" aria-label={label} className="open-tabs__row" onScroll={measure} onKeyDown={onKeyDown}>
        {tabs.map((t) => (
          <button
            key={t.key}
            id={openTabId(id, t.key)}
            type="button"
            className="open-tabs__tab"
            data-tab={t.key}
            disabled={t.disabled}
            aria-label={t.label}
            title={t.title}
            aria-expanded={open === t.key}
            aria-controls={open === t.key ? controls : undefined}
            tabIndex={t.key === stop ? 0 : -1}
            onFocus={() => setLast(t.key)}
            onClick={() => onOpen(open === t.key ? null : t.key)}
          >
            {t.face}
          </button>
        ))}
      </div>
      {room.over && nav(1, '›')}
    </div>
  )
}
