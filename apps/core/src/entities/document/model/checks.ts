import { pressCheck, type DocReady, type DocView } from '@madeleine/db/documents'
import { watchCapture } from '@madeleine/foundry/lib'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getDocument, inTurn, putDocument } from '../api/documents'
import { hasUnsaved } from './draft'

// 카드가 읽은 문서와 거기서 누른 할 일 상자 (docs/spec/spec-document-checkbox.md 4절 · docs/security/security-documents.md DC27 ~ DC32).
// 누르면 화면이 먼저 바뀌고, 문서 전체에서 그 한 글자를 바꾼 글을 본 지문과 함께 보낸다. 떠 있는 요청은 문서마다 하나이고, 그동안 누른 것은 모아 다음 한 번에.
// 본 것과 파일이 다르면 모은 것을 버린다 — 새 글에 옮겨 얹지 않는다
export type DocGot = { state: 'loading' } | { state: 'failed'; why: string } | DocView
export type CheckNote = { at: number; kind: 'draft' | 'changed' } | { at: number; kind: 'failed'; why: string }
type Say = { kind: 'draft' | 'changed' } | { kind: 'failed'; why: string } | null

let count = 0
const desks = new Set<ReturnType<typeof openDesk>>()

function openDesk(name: string, draw: (got: DocGot, note: CheckNote | null) => void) {
  const stop = new AbortController() // 화면이 내려갔다: 그리지 않는다. 누른 것은 마저 보낸다
  const gone = () => stop.signal.aborted
  let dropped = false // 갈무리 보기가 켜졌다: 더 보내지도 않는다 (DC32)
  let file: DocReady | null = null // 아는 파일
  let want = '' // 화면의 글 = 파일 + 아직 보내지 않은 누름
  let busy = false
  let note: CheckNote | null = null

  const show = (got: DocGot) => void (gone() || draw(got, note))
  const say = (what: Say) => void (note = what && { at: ++count, ...what })
  // 이 글로 다시 선다. 모은 누름은 버린다
  function take(view: DocView, what: Say = null) {
    file = view.state === 'ready' ? view : null
    want = file?.text ?? ''
    say(what)
    show(view)
  }
  async function read(after: (view: DocView) => Say = () => null) {
    file = null // 읽는 동안은 누르지 못한다
    try {
      const view = await getDocument(name, stop.signal)
      if (!gone()) take(view, after(view))
    } catch (e) {
      show({ state: 'failed', why: e instanceof Error ? e.message : '까닭 모름' })
    }
  }

  function press(line: number) {
    const next = file && !gone() ? pressCheck(want, line) : null
    if (!file || next === null) return
    const mine = hasUnsaved(name, file.text)
    if (!mine) want = next
    say(mine ? { kind: 'draft' } : null)
    show({ ...file, text: want })
    if (!mine) void send()
  }
  async function send() {
    if (busy) return
    busy = true
    const unwatch = watchCapture(() => void (dropped = true))
    // 돌려주는 것 = 적혔는지 모르는 저장
    const unsure = await inTurn(name, async () => {
      while (file && want !== file.text && !dropped) {
        if (hasUnsaved(name, file.text)) return void take(file, { kind: 'draft' })
        const [was, sent] = [file.text, want]
        const r = await putDocument(name, sent, file.print)
        if (r.state === 'failed' && !r.sure) return { was, sent, why: r.why }
        // 다른 곳에서 같은 글로 저장했으면 저장된 것과 같다
        const now: DocReady | null = r.state === 'saved' ? { state: 'ready', text: sent, ...r.saved } : r.state === 'changed' && r.now.state === 'ready' && r.now.text === sent ? r.now : null
        if (now) {
          file = now
          show({ ...now, text: want })
          for (const d of desks) if (d !== desk) d.hear(name, was, now)
        } else if (r.state === 'changed') take(r.now, r.now.state === 'ready' ? { kind: 'changed' } : null)
        else if (r.state === 'failed') take(file, { kind: 'failed', why: r.why })
      }
    })
    unwatch()
    busy = false
    if (gone()) desks.delete(desk)
    if (unsure && !dropped && !gone()) {
      const { was, sent, why } = unsure
      await read((v) => (v.state !== 'ready' || v.text === sent ? null : v.text === was ? { kind: 'failed', why } : { kind: 'changed' }))
    }
  }
  const desk = {
    read: () => void read(),
    press,
    // 같은 문서의 다른 카드가 was를 now로 저장했다. 같은 글을 보던 카드면 새 지문을 받고, 제 차례를 기다리던 누름은 그 줄만 그대로 둔다.
    // 상자만 바꾼 저장이라 줄은 제자리다. 밖에서 바뀐 글에는 옮겨 얹지 않는다 — 그것은 409가 버린다
    hear(of: string, was: string, now: DocReady) {
      if (of !== name || file?.text !== was) return
      const [old, mine] = [was.split('\n'), want.split('\n')]
      want = now.text.split('\n').map((line, i) => (mine[i] === old[i] ? line : mine[i])).join('\n')
      file = now
      say(null)
      show({ ...now, text: want })
    },
    close() {
      stop.abort()
      if (!busy) desks.delete(desk) // 보낼 것이 남았으면 다 보낸 뒤에
    },
  }
  desks.add(desk)
  return desk
}

// name이 없으면 묻지 않는다
export function useCheckedDocument(name: string | null) {
  const [seen, setSeen] = useState<{ got: DocGot; note: CheckNote | null }>({ got: { state: 'loading' }, note: null })
  const [tick, setTick] = useState(0)
  const desk = useRef<ReturnType<typeof openDesk> | null>(null)
  useEffect(() => {
    setSeen({ got: { state: 'loading' }, note: null }) // 받아 둔 글을 버린다
    if (name === null) return
    const mine = openDesk(name, (got, note) => setSeen({ got, note }))
    desk.current = mine
    mine.read()
    return () => mine.close()
  }, [name, tick])
  return { ...seen, press: useCallback((line: number) => desk.current?.press(line), []), reload: () => setTick((n) => n + 1) }
}
