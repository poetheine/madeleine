import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState, type CSSProperties } from 'react'
import { useLocation } from 'react-router'
import type { PersonaDef } from './model'
import { useRestored } from './restored'
import { startsInFocus } from './home-start'
import { forgetHomeView, keepHomeView, readHomeView, type HomeLook, type ViewArea } from './tab'

// 집중 모드: 페르소나 홈의 메모만 창의 가운데에 두고 껍데기와 섹션을 숨긴 모습. 홈은 펼친 채로 시작하고, "집중 모드" · "펼치기"로 오간다.
// 톱니 메뉴의 "홈을 집중 모드로 시작"(home-start.ts)을 켜면 집중 모드로 시작한다.
// 상태는 페르소나 틀(app/App.tsx PersonaFrame)에 있고, 지금 모습만 세션 저장소(tab.ts home.view)에 따라 적는다 — 새로 고쳐도 그 모습 그대로.
// `/`로 들어오거나 다른 페르소나로 바꾸면 처음부터. 새 탭은 비어 있다

// 시작하는 때: 틀이 새로 섰거나 페르소나가 바뀌었을 때. 홈이 아니면 늘 펼친 채다.
// kept: 이 탭에 적어 둔 그 페르소나의 모습 — 틀이 새로 설 때(prev 없음)만 본다. inFocus: 집중 모드로 시작하는 설정 — 시작하는 때에만 본다.
// 같은 페르소나 안에서는 이어진다 — 홈이 아닌 화면에 있으면 펼친 것이다.
// opened: 한 번이라도 펼쳤다 — 껍데기와 섹션은 그때 올리고 자료를 읽는다 (접어도 그대로 둔다)
// peek: 예시를 보는 동안만 있다. 값은 보기 전의 모습 — 다 보면 그리로 돌아가고, 새로 고쳐도 그 모습이다
export type FocusState = { persona: string; open: boolean; opened: boolean; peek?: HomeLook }

export function nextFocus(prev: FocusState | null, persona: string, atHome: boolean, inFocus: boolean, kept: HomeLook | null = null): FocusState {
  if (prev?.persona !== persona) {
    const look = (prev === null && kept) || (inFocus ? 'focus' : 'open')
    const open = !atHome || look === 'open'
    return { persona, open, opened: open }
  }
  if (!atHome && (!prev.open || prev.peek)) return { persona, open: true, opened: true }
  return prev
}

// 예시 보기. start = 펼치고 앞의 모습을 기억 · keep = 펼친 채로 남김 · end = 앞의 모습으로
export function nextPeek(s: FocusState, to: 'start' | 'keep' | 'end'): FocusState {
  const { persona } = s
  if (to === 'start') return { persona, open: true, opened: true, peek: s.peek ?? lookOf(s) }
  return { persona, open: to === 'keep' || s.peek !== 'focus', opened: true }
}

// 이 탭에 적어 둘 모습
export const lookOf = (s: FocusState): HomeLook => s.peek ?? (s.open ? 'open' : 'focus')

const trim = (path: string) => path.replace(/\/+$/, '')

// 그 주소가 홈 화면인가: 첫 주소 · 앞머리만 온 주소(첫 주소로 넘어가는 동안) · 홈을 같이 쓰는 깊이 2의 첫 화면(homePaths)
export function isHomePath(p: Pick<PersonaDef, 'base' | 'home' | 'homePaths'>, pathname: string) {
  if (!p.homePaths) return false
  const path = trim(pathname)
  return path === p.home || path === p.base || p.homePaths.includes(path)
}

// 움직임의 값은 여기 한 자리 (셸 shell.css · 앱 styles.css · focus-background.css는 --focus-move · --focus-ease로 받는다)
// GLIDE = 자리가 바뀔 때의 길이와 가속 — 집중 모드와 홈의 카드 배치(widgets/persona-home useGlide)가 같이 쓴다
export const GLIDE = { ms: 300, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' } // 빠르게 시작해 천천히 멈춤
export const FOCUS_MOTION = {
  ...GLIDE,
  pull: 10, // 펼칠 때 오른쪽 아래로 당겨지는 px
  pullAt: 0.2, // 당김이 끝나는 때 (전체의 몫)
}
const MOTION_VARS = { '--focus-move': `${FOCUS_MOTION.ms}ms`, '--focus-ease': FOCUS_MOTION.easing } as CSSProperties

// 카드를 앞 자리에서 새 자리로 민다 (크기 배율은 쓰지 않는다 — 글자가 늘어나지 않게). el은 이미 새 자리에 있다
export function moveFrom(el: HTMLElement, from: DOMRect, pull: boolean) {
  for (const a of el.getAnimations()) if (!(a instanceof CSSTransition)) a.cancel() // 앞의 움직임만 — 색의 전환(focus-background.css)은 둔다
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const to = el.getBoundingClientRect()
  const [x, y] = [from.left - to.left, from.top - to.top]
  const at = (dx: number, dy: number) => `translate(${dx}px, ${dy}px)`
  const { ms, easing, pull: px, pullAt } = FOCUS_MOTION
  const frames: Keyframe[] = [
    { transform: at(x, y), easing: pull ? 'ease-out' : easing },
    ...(pull ? [{ transform: at(x + px, y + px), offset: pullAt, easing }] : []),
    { transform: 'none' },
  ]
  el.animate(frames, { duration: ms })
}

export type FocusMode = {
  atHome: boolean // 지금 주소가 홈 화면 — 아니면 집중 모드가 없다
  focus: boolean // 집중 모드
  opened: boolean
  toggle: () => void
  peek: (to: 'start' | 'keep' | 'end') => void // 예시 보기 (nextPeek)
}

const FocusContext = createContext<FocusMode>({ atHome: false, focus: false, opened: true, toggle: () => undefined, peek: () => undefined })
export const FocusModeProvider = FocusContext.Provider
export const useFocusMode = () => useContext(FocusContext)

const session: ViewArea = () => window.sessionStorage

// `/`(세션 확인 자리)가 부른다: 적어 둔 모습을 지워 홈이 처음부터 시작하게. layout effect라 홈으로 넘기는 것(Navigate)보다 앞선다
export function useFreshHome() {
  useLayoutEffect(() => forgetHomeView(session), [])
}

// 페르소나 틀이 부른다. attrs = 숨고 나오는 조각의 바깥(껍데기 · 상태바)에 거는 표시 (@madeleine/shell shell.css "집중 모드" 절)
// keep: 거짓이면 세션 저장소를 읽지도 적지도 않는다 (시안용 더미 껍데기)
export function useFocusState(persona: PersonaDef, keep = true) {
  const { pathname } = useLocation()
  const { id } = persona
  const atHome = isHomePath(persona, pathname)
  const [state, setState] = useState<FocusState>(() => nextFocus(null, id, atHome, startsInFocus(), keep ? readHomeView(session, id) : null))
  const [toggledAt, setToggledAt] = useState<string | null>(null) // 펼치고 접은 자리 — 그때만 fade (다른 화면에 다녀오면 바로 그린다)
  const now = nextFocus(state, persona.id, atHome, startsInFocus())
  if (now !== state) setState(now)
  const place = `${persona.id} ${pathname}`
  if (toggledAt !== null && toggledAt !== place) setToggledAt(null)

  const look = lookOf(now)
  useEffect(() => {
    if (keep) keepHomeView(session, id, look)
  }, [keep, id, look])
  // 얼려 둔 화면(bfcache)은 새로 연 것과 같은 규칙으로 — 그 사이 같은 탭이 `/`나 다른 페르소나에 들렀으면 처음부터.
  // 이미 올린 껍데기(opened)는 그대로 둔다. 적는 것도 여기서 — 상태가 그대로면 위 effect가 돌지 않는다
  useRestored(
    useCallback(() => {
      if (!keep) return
      const back = nextFocus(null, id, atHome, startsInFocus(), readHomeView(session, id))
      setState((s) => ({ ...back, opened: s.opened || back.open }))
      keepHomeView(session, id, lookOf(back))
    }, [keep, id, atHome]),
  )

  const toggle = useCallback(() => {
    setState((s) => ({ persona: s.persona, open: !s.open, opened: true }))
    setToggledAt(place)
  }, [place])
  const peek = useCallback<FocusMode['peek']>(
    (to) => {
      setState((s) => nextPeek(s, to))
      if (to !== 'keep') setToggledAt(place)
    },
    [place],
  )
  const focus = atHome && !now.open
  const mode = useMemo<FocusMode>(() => ({ atHome, focus, opened: now.opened, toggle, peek }), [atHome, focus, now.opened, toggle, peek])
  return { mode, attrs: { 'data-focus': focus || undefined, 'data-toggled': toggledAt === place || undefined, style: MOTION_VARS } }
}
