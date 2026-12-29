import { useCallback, useEffect, useRef, useState } from 'react'
import { getTakeFile, getWorkDoc } from '../../../entities/work'
import type { Shown } from '../../../widgets/story-film'
import type { Texts } from './moments'

// 지금 순간의 글만 읽는다. 한 번 읽은 글은 이 작품을 보는 동안 들고 있는다
export function useTexts(work: string, keys: string[]): Texts {
  const [texts, setTexts] = useState<Texts>({})
  const asked = useRef(new Set<string>())
  const wanted = keys.join(' ')
  useEffect(() => {
    for (const key of wanted.split(' ').filter(Boolean)) {
      if (asked.current.has(key)) continue
      asked.current.add(key)
      const put = (own: Texts[string]) => setTexts((all) => ({ ...all, [key]: own }))
      getWorkDoc(work, key).then(
        (text) => put({ text }),
        () => {
          asked.current.delete(key) // 다시 오면 한 번 더 묻는다
          put({ text: null, bad: true })
        },
      )
    }
  }, [work, wanted])
  return texts
}

// 고른 판 하나만 받는다. 바꾸거나 떠나면 요청을 끊고 blob: 주소를 바로 거둔다 (docs/security/security-gliam-works.md GW11)
// 받은 Blob은 어디에도 들고 있지 않는다 — 주소만 든다. 큰 것은 브라우저의 디스크에 쌓이고, 주소와 객체를 모두 놓아야 치워진다 (GW16). at = 받은 파일의 때
export function useShown(work: string, take: string | undefined): { shown: Shown; at?: number; onBad: () => void } {
  const [got, setGot] = useState<Shown & { take?: string; at?: number }>({ src: null, bad: false })
  useEffect(() => {
    if (take === undefined) return
    const stop = new AbortController()
    let src = ''
    getTakeFile(work, take, stop.signal).then(
      ({ blob, at }) => {
        if (stop.signal.aborted) return
        src = URL.createObjectURL(blob)
        setGot({ take, src, bad: false, at })
      },
      () => stop.signal.aborted || setGot({ take, src: null, bad: true }),
    )
    return () => {
      stop.abort()
      if (src) URL.revokeObjectURL(src)
      setGot({ src: null, bad: false })
    }
  }, [work, take])
  const onBad = useCallback(() => setGot((g) => ({ ...g, src: null, bad: true })), [])
  const mine = got.take === take
  return { shown: mine ? got : { src: null, bad: false }, at: mine ? got.at : undefined, onBad }
}
