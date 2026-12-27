import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { READ_TIMEOUT_MS, readPicture, type PicturePlace, type ThreadPicture, useVisible } from '@/entities/session'
import { createPictures, keyOf, type Pictures, type Shot } from './pictures'
import { scrollerOf } from './scroller'

// 스레드의 그림을 화면에 잇는다: 가까운지는 IntersectionObserver가, 언제 받고 놓을지는 pictures.ts가

export interface Viewed {
  place: PicturePlace
  picture: ThreadPicture
  ts: string | null // 그 글의 때
}
export interface View {
  items: Viewed[]
  at: number
}
interface Board {
  store: Pictures
  watch: (el: Element, key: string) => () => void
  reload: () => void // 기록을 다시 읽는다
  view: View | null // 크게 보는 것
  setView: (v: View | null) => void
}

const Ctx = createContext<Board | null>(null)
export const useBoard = () => useContext(Ctx)!

const NEAR = '600px 0px'

export function usePictures(root: string, id: string, end: number | null, reload: () => void, scrollBox?: HTMLElement) {
  const [view, setView] = useState<View | null>(null)
  const page = useMemo(() => scrollerOf(scrollBox), [scrollBox])
  const kit = useMemo(() => {
    const boxes = new Map<string, Element>()
    const keys = new WeakMap<Element, string>()
    const store = createPictures({
      read: (place, have, signal) => readPicture(root, id, place, have, AbortSignal.any([signal, AbortSignal.timeout(READ_TIMEOUT_MS)])),
      distance: (key) => {
        const r = boxes.get(key)?.getBoundingClientRect()
        return r ? Math.abs((r.top + r.bottom) / 2 - (page.bottom() - page.height() / 2)) : 0
      },
      makeUrl: (blob) => URL.createObjectURL(blob),
      dropUrl: (url) => URL.revokeObjectURL(url),
    })
    const io = new IntersectionObserver((seen) => {
      for (const e of seen) store.near(keys.get(e.target)!, e.isIntersecting)
      store.arrange()
    }, { root: scrollBox, rootMargin: NEAR })
    const watch = (el: Element, key: string) => {
      boxes.set(key, el)
      keys.set(el, key)
      io.observe(el)
      return () => {
        io.unobserve(el)
        boxes.delete(key)
      }
    }
    return { store, watch }
  }, [root, id, page, scrollBox])
  const { store } = kit

  useEffect(() => {
    let timer = 0
    const soon = () => {
      timer ||= window.setTimeout(() => {
        timer = 0
        store.arrange()
      }, 100)
    }
    page.heard.addEventListener('scroll', soon, { passive: true })
    window.addEventListener('resize', soon)
    return () => {
      page.heard.removeEventListener('scroll', soon)
      window.removeEventListener('resize', soon)
      window.clearTimeout(timer)
      store.clear()
    }
  }, [store, page])

  // 새 줄이 붙었거나 창으로 돌아왔다
  const visible = useVisible()
  useEffect(() => {
    if (visible) store.recheck()
  }, [store, end, visible])

  const board = useMemo((): Board => ({ ...kit, reload, view, setView }), [kit, reload, view])
  return { Provider: Ctx.Provider, board }
}

export function useShot(place: PicturePlace, picture: ThreadPicture): Shot {
  const { store } = useBoard()
  const key = keyOf(place)
  // 자리의 열쇠가 같으면 같은 그림이다 — 줄 답의 새 객체마다 놓았다 받지 않는다
  useEffect(() => store.add(place, picture), [store, key]) // eslint-disable-line react-hooks/exhaustive-deps
  return useSyncExternalStore(useCallback((fn) => store.subscribe(key, fn), [store, key]), () => store.get(key))
}

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)')
const onReduced = (fn: () => void) => {
  const q = reduced()
  q.addEventListener('change', fn)
  return () => q.removeEventListener('change', fn)
}
export const useReducedMotion = () => useSyncExternalStore(onReduced, () => reduced().matches)
