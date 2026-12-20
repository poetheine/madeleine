import { useCallback, useEffect, useRef, useState } from 'react'
import { commitDraft, parseDraft } from './draft'
import { drop, heldAt, hold, readRaw, release, withLock, type Why } from './store'

const SAVE_AFTER_MS = 400 // 치다가 이만큼 멈추면 저장

// 아직 저장하지 않은 글을 지금 저장하는 손잡이 (열쇠마다). 한 앱 안에서 화면을 옮기면 새 화면이 글을 읽는 것(그릴 때)이
// 앞 화면이 내려가며 저장하는 것보다 먼저다 — 그래서 읽는 쪽이 읽기 전에 먼저 저장시킨다
const unsaved = new Map<string, () => void>()
export const flushDraft = (key: string) => unsaved.get(key)?.()
// 저장하지 못한 글. 무엇을 보고 쳤는지(seen)와 갈라진 글인지(apart)도 함께 — 돌아왔을 때 그사이 들어온 남의 글을 본 것으로 치지 않게
type Held = { text: string; seen: string | null; apart: boolean }

type Place = {
  split: (text: string) => Why | null // 이 탭의 글을 따로 남긴다. 못 남겼으면 까닭
  has: (text: string) => boolean // 그 글이 이미 다른 자리에 남아 있나
}

// 쓰다 만 글 하나를 지킨다: 열 때 한 번 읽고, 칠 때 잠깐 멈추면 저장하고, 떠날 때 남은 것을 저장한다. 치지 않았으면 저장하지 않는다.
// 무엇의 글인지는 모른다 — 열쇠(key)는 놓인 자리가 주고 처음 그릴 때 것으로 박는다 (바뀌면 부르는 쪽이 React key로 다시 그린다).
// 다른 탭이 먼저 고쳤으면 덮지 않고 이 탭의 글을 split에 넘긴다 — 그 뒤로 칠 때도 split으로 간다 (clear까지)
export function useDraft(key0: string, place: Place) {
  const [key] = useState(key0)
  const [first] = useState(() => {
    flushDraft(key)
    const raw = readRaw(key)
    return { raw, saved: parseDraft(raw), left: heldAt<Held>(key) }
  })
  const [text, setText] = useState(first.left?.text ?? first.saved?.text ?? '')
  const [failed, setFailed] = useState<Why | null>(null) // 마지막 저장이 안 된 까닭
  const [apart, setApart] = useState(first.left?.apart ?? false) // split으로 갈라져 나온 글이다
  // 화면 밖의 사건(떠남 · 다른 탭)이 읽는 지금 값
  const now = useRef({ seen: first.left ? first.left.seen : first.raw, pending: first.left?.text ?? null, mine: first.left !== undefined, apart: first.left?.apart ?? false, composing: false, text })
  const placeRef = useRef(place)
  useEffect(() => void (placeRef.current = place))

  const flush = useCallback(() => {
    const s = now.current
    const t = s.pending
    if (t !== null) {
      const out = s.apart ? 'other' : commitDraft(key, t, s.seen)
      let why: Why | null
      if (out !== 'other') {
        why = out.why
        if (!why) s.seen = out.raw
      } else if (t.trim() === '') why = null // 남길 글이 없다
      else {
        why = placeRef.current.split(t)
        if (!why) setApart((s.apart = true))
      }
      setFailed(why)
      if (!why) s.pending = null
      if (why && t !== '') hold(key, { text: t, seen: s.seen, apart: s.apart } satisfies Held)
      else release(key)
    }
    if (unsaved.get(key) === flush) unsaved.delete(key)
  }, [key])

  useEffect(() => {
    if (now.current.pending === null) return
    const t = window.setTimeout(() => void withLock(key, flush), SAVE_AFTER_MS)
    return () => window.clearTimeout(t)
  }, [key, flush, text])

  useEffect(() => {
    const s = now.current
    const show = (raw: string | null) => {
      s.seen = raw
      s.mine = false
      setText((s.text = parseDraft(raw)?.text ?? ''))
    }
    const busy = () => s.pending !== null || s.composing || s.apart // 치던 글은 바꾸지 않는다 — 다음 저장이 견준다
    const onStorage = (e: StorageEvent) => {
      if (e.key !== key || busy() || readRaw(key) === s.seen) return
      const theirs = parseDraft(e.newValue)
      const sawMine = theirs ? theirs.over === parseDraft(s.seen)?.rev : e.oldValue === s.seen
      if (s.mine && !sawMine && s.text.trim() !== '') {
        // 거의 같은 때에 써서 다른 탭이 이 탭의 글을 못 보고 덮었다
        s.pending = s.text
        flush()
      } else show(e.newValue)
    }
    // 얼려 두었거나 사건을 놓친 탭이 다시 앞으로 올 때. 저장된 것이 사라졌으면 다른 문서에서 남겨 비운 때만 따라 비우고
    // (같은 글이 이미 남아 있다), 까닭을 모르면 화면의 글을 그대로 둔다 — 잃는 것보다 두 번이 낫다
    const onBack = () => {
      const raw = readRaw(key)
      if (document.visibilityState !== 'visible' || busy() || raw === s.seen) return
      if (raw !== null || placeRef.current.has(s.text)) show(raw)
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener('focus', onBack)
    window.addEventListener('pageshow', onBack)
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('focus', onBack)
      window.removeEventListener('pageshow', onBack)
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [key, flush])

  function onText(next: string) {
    const s = now.current
    s.pending = s.text = next
    s.mine = true
    unsaved.set(key, flush)
    setText(next)
  }

  // 칸을 비운다. 다른 탭이 그사이 쓴 글은 지우지 않는다
  function clear() {
    const s = now.current
    if (!s.apart && readRaw(key) === s.seen) drop(key)
    Object.assign(s, { seen: null, pending: null, mine: false, apart: false, text: '' })
    release(key)
    unsaved.delete(key)
    setText('')
    setFailed(null)
    setApart(false)
  }

  const onComposing = (on: boolean) => void (now.current.composing = on)
  return { text, onText, onComposing, clear, failed, apart, restoredAt: first.left === undefined ? first.saved?.savedAt : undefined }
}
