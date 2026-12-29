import { useCallback, useMemo, useRef, useState } from 'react'
import { clamp, countOf, frameOfCenter, frameOfMedia, seekTime } from '../model/frame'

// 영상 하나. 보이는 프레임의 번호는 requestVideoFrameCallback의 mediaTime으로 읽고, 멈춘 채 찾아가면 그 부름이 오지 않을 수 있어 seeked도 듣는다.
// 찾아가는 동안 새 부탁이 오면 마지막 것 하나만 들고 있는다
type Seen = { frame: number; count: number; playing: boolean; still: boolean } // still = 찾아가기가 끝나 보이는 장이 정해졌다
export type Film = Seen & {
  ref: (v: HTMLVideoElement | null) => (() => void) | undefined
  now: () => number // 지금 보이는 프레임
  aim: () => number // 찾아가는 중이면 그 자리
  seek: (frame: number) => void
  play: () => void
  pause: () => void
}

export function useFilm(fps: number): Film {
  const [seen, setSeen] = useState<Seen>({ frame: 0, count: 0, playing: false, still: true })
  const own = useRef({ v: null as HTMLVideoElement | null, frame: 0, count: 0, aim: null as number | null, next: null as number | null, called: false, rest: 0, back: null as number | null })

  const show = useCallback((frame: number) => {
    const o = own.current
    o.frame = clamp(frame, o.count || 1)
    setSeen((s) => (s.frame === o.frame ? s : { ...s, frame: o.frame }))
  }, [])
  const go = useCallback((frame: number) => {
    const o = own.current
    if (!o.v || !o.count) return
    window.clearTimeout(o.rest)
    o.aim = clamp(frame, o.count)
    setSeen((s) => (s.still ? { ...s, still: false } : s))
    if (o.v.seeking) return void (o.next = o.aim)
    o.next = null // 앞서 줄 세운 자리로 되돌아가지 않게
    o.called = false
    o.v.currentTime = seekTime(o.aim, fps)
  }, [fps])

  const ref = useCallback(
    (v: HTMLVideoElement | null) => {
      if (!v) return
      const o = own.current
      o.v = v
      let alive = true
      const onMeta = () => {
        o.count = countOf(v.duration, fps)
        // 같은 시안의 새 파일이면 보던 시각으로 돌아간다
        const back = o.back
        o.back = null
        o.frame = clamp(back === null ? 0 : Math.round(back * fps), o.count)
        setSeen((s) => ({ ...s, count: o.count, frame: o.frame }))
        if (back !== null) go(o.frame)
      }
      const onSeeked = () => {
        if (v.seeking) return // 이 알림이 오기 전에 새로 찾기 시작했다
        const next = o.next
        o.next = null
        if (next !== null && next !== frameOfCenter(v.currentTime, fps)) return go(next)
        const at = frameOfCenter(v.currentTime, fps)
        // 끝의 몇 장은 소리가 그림보다 길어 없는 장일 수 있다 → 실제로 보인 앞쪽 장의 번호를 믿는다
        if (!(o.called && at > o.count - 4 && o.frame < at)) show(at)
        // 앞 장의 알림이 뒤늦게 올 수 있다 → 가라앉을 때까지 다음 걸음은 이 자리에서 센다
        o.rest = window.setTimeout(() => {
          o.aim = null
          setSeen((s) => ({ ...s, still: true }))
        }, 150)
      }
      const onPlay = () => {
        window.clearTimeout(o.rest)
        o.aim = null
        setSeen((s) => ({ ...s, playing: true, still: true }))
      }
      const onStop = () => setSeen((s) => ({ ...s, playing: false }))
      const each = (_: number, m: VideoFrameCallbackMetadata) => {
        if (!alive) return
        o.called = true
        show(frameOfMedia(m.mediaTime, fps))
        v.requestVideoFrameCallback(each)
      }
      if ('requestVideoFrameCallback' in v) v.requestVideoFrameCallback(each)
      const on = { loadedmetadata: onMeta, seeked: onSeeked, play: onPlay, pause: onStop, ended: onStop }
      for (const [name, act] of Object.entries(on)) v.addEventListener(name, act)
      if (v.readyState >= 1) onMeta()
      return () => {
        alive = false
        window.clearTimeout(o.rest)
        for (const [name, act] of Object.entries(on)) v.removeEventListener(name, act)
        v.pause()
        if (document.pictureInPictureElement === v) document.exitPictureInPicture().catch(() => undefined) // 작은 창으로 띄운 채 화면을 떠나거나 갈무리 보기를 켤 때
        o.v = null
        if (o.count) o.back = (o.aim ?? o.frame) / fps
        Object.assign(o, { count: 0, aim: null, next: null, called: false })
        setSeen((s) => ({ ...s, count: 0, playing: false, still: true }))
      }
    },
    [fps, go, show],
  )
  const acts = useMemo(
    () => ({
      now: () => own.current.frame,
      aim: () => own.current.aim ?? own.current.frame,
      seek: go,
      play: () => void own.current.v?.play().catch(() => undefined),
      pause: () => own.current.v?.pause(),
    }),
    [go],
  )
  return useMemo(() => ({ ...seen, ...acts, ref }), [seen, acts, ref])
}
