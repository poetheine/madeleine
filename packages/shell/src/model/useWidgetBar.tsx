import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { useRestored } from './restored'

// 위젯 막대의 상태 기계 (plan-shell-package.md 3-6 #34 · #35, 이슈 #100 걸음 4 — 옛 자리 apps/core widgets/widget-bar, docs/spec/spec-top-header.md 6절).
// 아래 묶음의 단추가 여는 Drawer 하나의 열림 · 핀 · 밀어냄(docked) · 덮음(over) · 손으로 열었나 · 닫으면 초점 되돌림, 그리고 페이지 위젯이 들어갈 막대 안 자리.
// 쓰는 앱이 셸 틀 밖에 한 번 감싼다 — 페르소나를 바꿔 셸 몸이 다시 서도 같은 칸이 남게.
// 열림 · 핀의 기억(어느 저장소 · 어느 열쇠)은 앱이 준다(remember) — 패키지는 저장소 · 열쇠 이름을 모른다 (11절: 열쇠는 앱에 그대로)

export type DrawerTab = { open: boolean; pinned: boolean }
export const DRAWER_CLOSED: DrawerTab = { open: false, pinned: false }
// 열림 · 핀을 기억하는 곳 (Madeleine: 이 탭의 세션 저장소, 열쇠 이름은 앱 widgets/widget-bar/model/tab.ts). 모듈 맨 위의 값처럼 바뀌지 않는 것을 준다
export type DrawerMemory = { read: () => DrawerTab; keep: (tab: DrawerTab) => void }

type WidgetBarState = {
  off: boolean // 모양만 — 기억을 읽지도 열지도 않는다 (Madeleine 시안용 더미 껍데기)
  open: boolean
  pinned: boolean
  docked: boolean // 본문을 밀어내고 선다 (핀 + 넓은 창)
  over: boolean // 본문을 덮는다
  byHand: boolean // 이 화면에서 손으로 여닫았다 — 그때만 초점 · 움직임 (새로 고쳐 저절로 열린 때는 아님, 그 뒤 손으로 닫으면 움직인다)
  toggle: (opener: HTMLElement) => void
  close: () => void
  togglePin: () => void
  slot: HTMLElement | null // 페이지 위젯이 들어가는 막대 안의 자리
  setSlot: (el: HTMLElement | null) => void
  drawerId: string // Drawer(aside)의 id — 여닫는 단추의 aria-controls
  buttonId: string // 막대 아이콘의 id — 초점을 돌려줄 곳을 모를 때
}

const Context = createContext<WidgetBarState | null>(null)

export function useWidgetBar() {
  const v = useContext(Context)
  if (!v) throw new Error('WidgetBarProvider 밖이다')
  return v
}

// 밀어냄은 열림 + 핀 + 넓은 창일 때만, 나머지 열림은 덮음
export function drawerPlace(open: boolean, pinned: boolean, narrow: boolean) {
  const docked = open && pinned && !narrow
  return { docked, over: open && !docked }
}

const narrowQuery = () => window.matchMedia('(max-width: 720px)') // shell.css의 좁은 창과 같은 값
const onNarrow = (cb: () => void) => {
  const q = narrowQuery()
  q.addEventListener('change', cb)
  return () => q.removeEventListener('change', cb)
}
const wideOnServer = () => false // 정적 그리기(시험)에서는 넓은 창으로

export type WidgetBarProviderProps = { off?: boolean; remember?: DrawerMemory; drawerId: string; buttonId: string; children: ReactNode }

export function WidgetBarProvider({ off = false, remember, drawerId, buttonId, children }: WidgetBarProviderProps) {
  const [tab, setTab] = useState(() => (off || !remember ? DRAWER_CLOSED : remember.read()))
  const [byHand, setByHand] = useState(false)
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  const opener = useRef<HTMLElement | null>(null)
  const narrow = useSyncExternalStore(onNarrow, () => narrowQuery().matches, wideOnServer)

  useEffect(() => {
    if (!off) remember?.keep(tab)
  }, [off, remember, tab])
  useRestored(
    useCallback(() => {
      if (off) return
      setByHand(false)
      setTab(remember ? remember.read() : DRAWER_CLOSED)
    }, [off, remember]),
  )

  // 닫기: 초점이 Drawer 안이나 허공에 있을 때만 연 단추로 — 바깥의 다른 칸을 눌러 닫혔으면 그 칸의 초점을 빼앗지 않는다
  const close = useCallback(() => {
    const at = document.activeElement
    const lost = !at || at === document.body || !!document.getElementById(drawerId)?.contains(at)
    setByHand(true)
    setTab((t) => ({ ...t, open: false }))
    if (lost) (opener.current ?? document.getElementById(buttonId))?.focus({ preventScroll: true })
  }, [drawerId, buttonId])

  const { open, pinned } = tab
  const toggle = useCallback(
    (el: HTMLElement) => {
      if (off) return
      if (open) return close()
      opener.current = el
      setByHand(true)
      setTab((t) => ({ ...t, open: true }))
    },
    [off, open, close],
  )
  const togglePin = useCallback(() => setTab((t) => ({ ...t, pinned: !t.pinned })), [])

  const { docked, over } = drawerPlace(open, pinned, narrow)
  const value = useMemo(
    () => ({ off, open, pinned, docked, over, byHand, toggle, close, togglePin, slot, setSlot, drawerId, buttonId }),
    [off, open, pinned, docked, over, byHand, toggle, close, togglePin, slot, drawerId, buttonId],
  )
  return <Context.Provider value={value}>{children}</Context.Provider>
}

// 한 번에 하나: 덮는 위젯 Drawer가 새로 열리면 페이지 것을 닫고('page'), 페이지 것이 새로 열리면 덮는 위젯 Drawer를 닫는다('widget').
// 핀으로 선(덮지 않는) Drawer는 남는다
type Pair = { over: boolean; open: boolean }
export function pageDrawerStep(was: Pair, now: Pair): 'page' | 'widget' | null {
  if (!now.over || !now.open) return null
  if (!was.over) return 'page'
  if (!was.open) return 'widget'
  return null
}

// 페이지가 제 Drawer를 쓸 때 (Madeleine 에이전트 공간): open = 페이지 Drawer가 열렸나, close = 그것을 닫는 손잡이
export function usePageDrawer(open: boolean, close: () => void) {
  const { over, close: closeWidget } = useWidgetBar()
  const before = useRef({ over: false, open: false })
  useLayoutEffect(() => {
    const was = before.current
    before.current = { over, open }
    const step = pageDrawerStep(was, { over, open })
    if (step === 'page') close()
    else if (step === 'widget') closeWidget()
  })
}
