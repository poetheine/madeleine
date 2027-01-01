import { PHOTO } from '@schemas/card-look-paint'
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import type { Worn } from '../model/look'
import { photos } from '../model/photos'

// 꾸민 카드의 면 (card-look.css). 파일 그림은 카드가 화면 가까이 왔을 때만 받는다. 뜨기 전에도 글자색은 이미 그 그림에 맞춘 것이라, 그때까지는 그 글이 읽히는 색을 깐다 → 그림이 뜰 때 글자색도 글의 자리도 바뀌지 않는다
const NEAR = '600px 0px'
const forced = () => (typeof window === 'undefined' ? undefined : window.matchMedia?.('(forced-colors: active)'))
const onForced = (changed: () => void) => {
  const q = forced()
  q?.addEventListener?.('change', changed)
  return () => q?.removeEventListener?.('change', changed)
}

export const useForced = () => useSyncExternalStore(onForced, () => !!forced()?.matches, () => false)

export function LookFace({ photo }: { photo?: Worn['photo'] }) {
  const el = useRef<HTMLDivElement>(null)
  const off = useForced() // 강제 색에서는 꾸밈이 보이지 않는다 → 받지도 않는다
  const [near, setNear] = useState(false)
  const print = off ? undefined : photo?.print
  useEffect(() => {
    const card = el.current?.parentElement
    if (!print || !card) return
    const watch = new IntersectionObserver((seen) => setNear(seen.at(-1)!.isIntersecting), { rootMargin: NEAR })
    watch.observe(card)
    return () => {
      watch.disconnect()
      setNear(false)
    }
  }, [print])
  useEffect(() => (near && print ? photos.take(print).leave : undefined), [near, print])
  const url = useSyncExternalStore(photos.subscribe, () => (near && print ? photos.urlOf(print) : undefined), () => undefined)
  const style = photo && ({ '--look-image': photo.image.replace(PHOTO, url ? `url("${url}")` : 'none'), ...(!url && { '--look-back': photo.hold }) } as CSSProperties)
  return <div ref={el} className="home-card__face" aria-hidden="true" data-photo={photo ? (url ? 'on' : 'wait') : undefined} style={style} />
}
