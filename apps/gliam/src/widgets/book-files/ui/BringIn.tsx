import { useEffect, useRef, useState } from 'react'
import { ApiError } from '@madeleine/foundry/api'
import { errorReason, MASK, useMock } from '@madeleine/foundry/lib'
import { Button } from '@madeleine/foundry/ui'
import { bringBook, type Book } from '../../../entities/book'
import { CLOSED_ID } from './Closed'
import './book-files.css'

// 제목과 가림은 그릴 때 정한다 — 결과를 띄운 뒤에 갈무리 보기를 켜도 남지 않게 (FB17)
type Row = { id: string; posts?: number; stopped?: string }

// 파일에서 다시 들이기: 책을 하나씩 차례로. 하나가 멈춰도 다음으로 가고, 책 목록 파일을 읽지 못해서면 거기서 끝낸다 (어느 책을 들여도 같은 까닭으로 멈춘다).
// 결과는 목록을 다시 읽는 동안에도 남도록 부르는 화면이 들고 있는다. button = 머리의 것 · next = 책의 안내 안의 것 (들이고 나면 안내와 함께 사라지므로 초점을 결과로 옮긴다)
// onStart = 다시 들이기 시작했다. clear = 멈춘 까닭이 풀렸다 (고친 것을 파일에 적으며 함께 들였다)
export function useBringIn(books: Book[], onDone: () => void, closed?: string, onStart?: () => void) {
  const { on } = useMock()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [busy, setBusy] = useState(false)
  const again = useRef<HTMLElement>(null)
  const box = useRef<HTMLElement>(null)
  const toResult = useRef(false)
  useEffect(() => {
    if (rows && toResult.current) box.current?.focus()
    toResult.current = false
  }, [rows])
  const list = books.filter((b) => b.manifest != null)
  const run = async () => {
    setBusy(true)
    onStart?.()
    const done: Row[] = []
    setRows(done)
    for (const { id } of list) {
      let last = false
      try {
        done.push({ id, posts: (await bringBook(id)).posts })
      } catch (e) {
        const body = e instanceof ApiError ? (e.body as { why?: string } | undefined) : undefined
        done.push({ id, stopped: e instanceof Error ? e.message : '' })
        last = body?.why === 'list'
      }
      setRows([...done])
      if (last) break
    }
    setBusy(false)
    onDone()
  }
  const titleOf = (id: string) => (on ? MASK : (books.find((b) => b.id === id)?.title ?? id))
  const props = { label: busy ? '들이는 중…' : '파일에서 다시 들이기', disabled: !!closed || busy || !list.length, describedBy: closed ? CLOSED_ID : undefined }
  const button = <Button ref={again} {...props} onClick={() => void run()} />
  const next = <Button {...props} onClick={() => ((toResult.current = true), void run())} />
  const result = rows && (
    <section ref={box} tabIndex={-1} className="book-files book-files--done" role="status" aria-label="파일에서 다시 들인 결과">
      <ul>
        {rows.map((r) => (
          <li key={r.id} className={r.stopped !== undefined ? 'error' : undefined}>
            {titleOf(r.id)} — {r.stopped !== undefined ? <>멈춤: {errorReason(r.stopped, on) || '들이지 못했다'}</> : `글 ${r.posts}편을 들였다`}
          </li>
        ))}
      </ul>
      {!busy && <Button label="닫기" size="sm" onClick={() => (setRows(null), again.current?.focus())} />}
    </section>
  )
  return { button, next, result, clear: () => setRows(null) }
}
