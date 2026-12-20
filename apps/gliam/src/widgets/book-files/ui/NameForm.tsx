import { useEffect, useId, useRef, useState } from 'react'
import { useMock } from '@madeleine/foundry/lib'
import { Button, CaptureHidden } from '@madeleine/foundry/ui'
import './book-files.css'

// 이름 하나를 묻고 만든다 (책의 제목 · 세트의 이름). 실패하면 쓰던 글을 남긴다
export function NameForm({ label, onMake, onCancel }: { label: string; onMake: (text: string) => Promise<void>; onCancel: () => void }) {
  const { on } = useMock()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  const field = useRef<HTMLInputElement>(null)
  const id = useId()
  useEffect(() => field.current?.focus(), [])
  if (on) return <CaptureHidden what={label} />
  return (
    <form
      className="book-files"
      onSubmit={async (e) => {
        e.preventDefault()
        if (busy) return
        if (!text.trim()) {
          setWhy(`${label}을 적는다`)
          field.current?.focus()
          return
        }
        setBusy(true)
        setWhy('')
        try {
          await onMake(text)
        } catch (e) {
          setWhy((e instanceof Error && e.message) || '만들지 못했다')
          setBusy(false)
          field.current?.focus()
        }
      }}
    >
      <div className="book-files__form">
        <label>
          {label}
          <input ref={field} type="text" value={text} maxLength={200} aria-invalid={!!why || undefined} aria-describedby={why ? id : undefined} onChange={(e) => setText(e.target.value)} />
        </label>
        <Button label={busy ? '만드는 중…' : '만들기'} kind="primary" submit disabled={busy} />
        <Button label="그만두기" onClick={onCancel} />
      </div>
      {why && (
        <p className="error" role="alert" id={id}>
          {why}
        </p>
      )}
    </form>
  )
}
