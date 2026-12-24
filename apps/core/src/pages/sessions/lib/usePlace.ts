import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { viewTop } from '@madeleine/foundry/lib'
import type { SessionWindow } from '../model/window'
import { followAfterScroll } from './follow'

// 읽는 자리: 맨 아래를 보고 있으면 새 줄을 따라 내려가고, 아니면 보던 것을 그 자리에 붙들어 둔다.
// 스크롤은 문서(window)의 것이다. KeepPlace의 take · put에 이어 쓴다

interface Mark {
  el: Element
  top: number
  shown: number // 화면에 보이는 높이
}

interface Taken {
  win: SessionWindow | null // 바뀌기 전 창
  marks: Mark[]
  pin: boolean // 새 줄이 붙으면 따라 내려가도 되나
  owed: number // 앞서 맞추고 남은 자투리 px (그 뒤 스크롤했으면 0)
}

const doc = () => document.documentElement
// 보이는 곳의 아래 끝: 붙은 판(SessionLive)이 있으면 그 위까지
const viewBottom = () => Math.min(window.innerHeight, document.querySelector('[data-docked]')?.getBoundingClientRect().top ?? Infinity)
const gap = () => doc().scrollHeight - window.innerHeight - window.scrollY
const toBottom = () => window.scrollTo({ top: doc().scrollHeight, behavior: 'instant' })

const SETTLE_FRAMES = 24 // 화면 밖 메시지의 높이가 어림에서 실제로 바뀌는 동안 더 맞추는 그림 수
const USER_MS = 500 // 사람이 휠 · 글쇠를 만진 뒤 이 동안의 위로 움직임은 사람 것

export function usePlace(box: RefObject<HTMLDivElement | null>, win: SessionWindow | null) {
  const follow = useRef(false)
  const shown = useRef<SessionWindow | null>(null) // 지금 그려져 있는 창
  const raf = useRef(0)
  const sized = useRef<ResizeObserver | null>(null)
  const lastY = useRef(0)
  const owe = useRef({ y: -1, px: 0 }) // 맞추고 남은 자투리 px와 그때의 스크롤
  const settling = useRef(false)
  const touched = useRef(0)
  const pressed = useRef(false)
  const [seen, setSeen] = useState(0) // 본 새 글 수 (win.added 가운데)

  const stopSettle = useCallback(() => {
    cancelAnimationFrame(raf.current)
    sized.current?.disconnect()
    settling.current = false
    doc().style.overflowAnchor = ''
  }, [])

  // 몇 그림 동안 step을 되풀이 (false면 그만). 높이가 바뀌면 그 그림 안에서(ResizeObserver — 칠하기 전) 바로 맞춘다
  const settle = useCallback(
    (step: () => boolean) => {
      stopSettle()
      settling.current = true
      // 브라우저의 자리 맞춤과 겹쳐 두 번 옮기지 않게 그동안만 끈다
      doc().style.overflowAnchor = 'none'
      let frames = 0
      if (box.current) {
        const ro = new ResizeObserver(() => {
          if (!step()) stopSettle()
        })
        sized.current = ro
        ro.observe(box.current)
      }
      raf.current = requestAnimationFrame(function again() {
        if (!step() || ++frames >= SETTLE_FRAMES) return stopSettle()
        raf.current = requestAnimationFrame(again)
      })
    },
    [box, stopSettle],
  )

  const pinBottom = useCallback(() => {
    toBottom()
    lastY.current = window.scrollY
    settle(() => {
      if (!follow.current) return false
      if (gap() > 0.5) toBottom()
      return true
    })
  }, [settle])

  // 흐름 안의 글을 고르는 중인가 (누르고 있거나, 고른 곳이 화면에 걸쳐 있다)
  const selecting = useCallback(() => {
    if (pressed.current) return true
    const sel = window.getSelection()
    if (!box.current || !sel || sel.isCollapsed || sel.rangeCount === 0) return false
    const range = sel.getRangeAt(0)
    if (!range.intersectsNode(box.current)) return false
    const r = range.getBoundingClientRect()
    return r.bottom > viewTop() && r.top < viewBottom()
  }, [box])

  // 보이는 조각 · 메시지. 조각이 먼저 — 메시지는 앞에 줄이 합쳐지면 속이 밀린다.
  // 화면 밖 메시지의 속은 재지 않는다 (미뤄 둔 그리기를 깨우지 않게)
  // 차례: 고른 글 → 초점이 있는 곳 → 보이는 높이가 더 큰 쪽(펼친 탭 속 / 답) → 나머지 → 메시지.
  // (자라는 메시지는 답이 탭 위에 끼어들어, 탭 속을 읽는 중이면 탭 쪽을 붙들어야 한다)
  const visibleMarks = useCallback((): Mark[] => {
    const ceiling = viewTop()
    const floor = viewBottom()
    const inView = (el: Element): Mark | null => {
      const r = el.getBoundingClientRect()
      return r.bottom > ceiling && r.top < floor && r.height > 0 ? { el, top: r.top, shown: Math.min(r.bottom, floor) - Math.max(r.top, ceiling) } : null
    }
    const answers: Mark[] = []
    const panels: Mark[] = []
    const items: Mark[] = []
    for (const item of box.current?.querySelectorAll('.message-flow__item') ?? []) {
      const r = item.getBoundingClientRect()
      if (r.bottom <= ceiling) continue
      if (r.top >= floor) break
      for (const el of item.querySelectorAll('[data-flow-part]')) {
        const m = inView(el)
        if (m) (el.closest('.message-flow__panels') ? panels : answers).push(m)
      }
      const m = inView(item)
      if (m) items.push(m)
    }
    const sum = (list: Mark[]) => list.reduce((s, m) => s + m.shown, 0)
    const rest = sum(panels) > sum(answers) ? panels.concat(answers) : answers.concat(panels)
    const first: Mark[] = []
    const sel = window.getSelection()
    const picked = sel && !sel.isCollapsed && sel.rangeCount > 0 ? sel.getRangeAt(0).startContainer : null
    for (const node of [picked, document.activeElement]) {
      const el = (node instanceof Element ? node : node?.parentElement)?.closest('[data-flow-part], .message-flow__tabs')
      const m = el && box.current?.contains(el) ? inView(el) : null
      if (m) first.push(m)
    }
    return first.concat(rest, items)
  }, [box])

  const canPin = useCallback(() => (follow.current || doc().scrollHeight <= window.innerHeight + 1) && !selecting(), [selecting])

  // 새 줄을 붙일 때 버리면 안 되는 첫 줄 번호
  const protect = useCallback((): number | null => {
    if (canPin()) return null
    const ceiling = viewTop()
    const floor = viewBottom()
    let first = Infinity
    for (const el of box.current?.querySelectorAll<HTMLElement>('.message-flow__item') ?? []) {
      const r = el.getBoundingClientRect()
      if (r.bottom <= ceiling) continue
      if (r.top >= floor) break
      // 그 메시지의 보이는 조각, 없으면 메시지의 첫 줄
      const lines = Array.from(el.querySelectorAll<HTMLElement>('[data-flow-part]'))
        .filter((p) => p.getBoundingClientRect().bottom > ceiling)
        .map((p) => Number.parseInt(p.dataset.flowPart!, 10))
      first = Math.min(first, ...(lines.length ? lines : [Number(el.dataset.messageId)]))
    }
    return Number.isFinite(first) ? first : null
  }, [box, canPin])

  const take = useCallback((): Taken => ({ win: shown.current, marks: visibleMarks(), pin: canPin(), owed: owe.current.y === window.scrollY ? owe.current.px : 0 }), [visibleMarks, canPin])

  const put = useCallback(
    ({ win: prev, marks, pin, owed }: Taken) => {
      shown.current = win
      if (!win) return
      if (prev?.load !== win.load) {
        // 새로 연 창: 끝에서부터면 맨 아래로
        stopSettle()
        follow.current = win.mode === 'end'
        setSeen(0)
        if (follow.current) pinBottom()
        return
      }
      const grew = win.added !== prev.added || win.end !== prev.end
      if (grew && prev.next === null && pin) {
        follow.current = true
        setSeen(win.added)
        pinBottom()
        return
      }
      if (win.added !== prev.added) follow.current = false
      if (follow.current) return // 맨 아래를 보는 중의 작은 바뀜 (머리 · 목록)
      const mark = marks.find((m) => m.el.isConnected)
      if (!mark) return
      const { el } = mark
      // 스크롤은 정수 px라 반 px쯤 남을 수 있다. 남은 것을 적어 두고 다음에 함께 갚는다 (쌓이지 않게)
      const shift = (d: number) => {
        const y = window.scrollY
        if (Math.abs(d) >= 0.5) window.scrollBy({ top: d, behavior: 'instant' })
        owe.current = { y: window.scrollY, px: d - (window.scrollY - y) }
      }
      shift(el.getBoundingClientRect().top - mark.top + owed)
      lastY.current = window.scrollY
      // 앞이 바뀌었으면 어림 높이가 실제로 바뀌는 동안 더 맞춘다 — 문서 안의 자리로 재서 그사이 사람이 한 스크롤은 건드리지 않는다
      if (prev.lines[0] === win.lines[0]) return
      let at = el.getBoundingClientRect().top + window.scrollY
      settle(() => {
        if (!el.isConnected) return false
        const now = el.getBoundingClientRect().top + window.scrollY
        if (now !== at) shift(now - at + (owe.current.y === window.scrollY ? owe.current.px : 0))
        at = now
        return true
      })
    },
    [box, win, pinBottom, settle, stopSettle],
  )

  const added = win?.added ?? 0
  const addedRef = useRef(added)
  addedRef.current = added

  useEffect(() => {
    lastY.current = window.scrollY
    const onScroll = () => {
      const moved = window.scrollY - lastY.current
      lastY.current = window.scrollY
      // 높이를 맞추는 동안 브라우저가 옮긴 것은 사람의 스크롤이 아니다
      if (settling.current && moved < 0 && performance.now() - touched.current > USER_MS) return
      follow.current = followAfterScroll(follow.current, moved, gap())
      if (follow.current) setSeen(addedRef.current)
    }
    const onTouch = () => {
      touched.current = performance.now()
    }
    const onDown = (e: PointerEvent) => {
      onTouch()
      pressed.current = e.target instanceof Node && !!box.current?.contains(e.target) && !(e.target instanceof Element && e.target.closest('.sessions__new'))
    }
    const onUp = () => {
      pressed.current = false
    }
    // 흐름 안의 탭 · 접힌 줄을 여닫으면: 펼친 것이 보이는 동안은 따라가지 않는다 (다시 맨 아래로 내리면 따라간다)
    const onClick = (e: MouseEvent) => {
      if (!(e.target instanceof Element) || !box.current?.contains(e.target) || !e.target.closest('[aria-expanded]')) return
      follow.current = false
      stopSettle()
      requestAnimationFrame(() => {
        const open = Array.from(box.current?.querySelectorAll('.message-flow__panels, .sessions__fold-body') ?? []).some((el) => el.getBoundingClientRect().bottom > viewTop())
        if (!open && gap() <= 1) follow.current = true
      })
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    for (const t of ['wheel', 'touchmove', 'keydown'] as const) window.addEventListener(t, onTouch, { passive: true })
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    window.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('scroll', onScroll)
      for (const t of ['wheel', 'touchmove', 'keydown'] as const) window.removeEventListener(t, onTouch)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      window.removeEventListener('click', onClick, true)
      stopSettle()
    }
  }, [box, stopSettle])

  const goBottom = useCallback(() => {
    follow.current = true
    setSeen(addedRef.current)
    pinBottom()
  }, [pinBottom])

  // 아래의 판이 커지거나 줄었다: 맨 아래를 보던 중이면 마지막 글이 판 위에 남게
  const stay = useCallback(() => {
    if (follow.current) pinBottom()
  }, [pinBottom])

  return { take, put, protect, goBottom, stay, unread: Math.max(0, added - seen) }
}
