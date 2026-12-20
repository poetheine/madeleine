import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { errorReason, useMock } from '@madeleine/foundry/lib'
import { Button } from '@madeleine/foundry/ui'
import { makeBook, makeExample, makeSet, useBooks, type Made } from '../../../entities/book'
import { setsChanged } from '../../../entities/character-set'
import { bookPath } from '../../../shared/lens'
import { CLOSED_ID } from './Closed'
import { MadeFiles } from './Made'
import { NameForm } from './NameForm'

// 만든 책으로 간다. 만든 파일의 자리는 주소의 곁(history state)에 실어 책 화면이 한 번 보인다
function useGoMade() {
  const { reload } = useBooks()
  const navigate = useNavigate()
  return (made: Made) => {
    reload()
    setsChanged()
    navigate(bookPath(made.id), { state: { made } })
  }
}
export function madeOf(state: unknown): Made | null {
  const made = (state as { made?: Made } | null)?.made
  return made && Array.isArray(made.made) && made.made.every((f) => typeof f === 'string') ? made : null
}

// there = 이미 있는 예시 책의 id. 있으면 여는 단추다 — 읽기라 개발 사이트에서도 눌린다
export function ExampleButton({ closed, kind, there }: { closed?: string; kind?: 'primary'; there?: string }) {
  const go = useGoMade()
  const navigate = useNavigate()
  const { on } = useMock()
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState<string | null>(null)
  const make = async () => {
    setBusy(true)
    setWhy(null)
    try {
      go(await makeExample())
    } catch (e) {
      setWhy(e instanceof Error ? e.message : '')
      setBusy(false)
    }
  }
  if (there !== undefined)
    return (
      <div className="book-files">
        <Button label="예시 책 열기" onClick={() => navigate(bookPath(there))} />
      </div>
    )
  return (
    <div className="book-files">
      <Button label={busy ? '만드는 중…' : '예시 책 만들기'} kind={kind} disabled={!!closed || busy} describedBy={closed ? CLOSED_ID : undefined} onClick={() => void make()} />
      {why !== null && (
        <p className="error" role="alert">
          {errorReason(why, on) || '만들지 못했다'}
        </p>
      )}
    </div>
  )
}

export function NewBook({ onClose }: { onClose: () => void }) {
  const go = useGoMade()
  return <NameForm label="책의 제목" onMake={async (title) => go(await makeBook(title))} onCancel={onClose} />
}

export function NewSet({ bookId, closed }: { bookId: string; closed?: string }) {
  const [open, setOpen] = useState(false)
  const [made, setMade] = useState<Made | null>(null)
  const opener = useRef<HTMLElement>(null)
  const done = useRef<HTMLElement>(null)
  const moved = useRef(false) // 처음 그릴 때는 초점을 가져가지 않는다
  useEffect(() => {
    if (moved.current) (done.current ?? opener.current)?.focus()
    moved.current = open // 적는 칸의 초점은 NameForm이 잡는다. 칸이 닫힌 뒤에만 옮긴다
  }, [open, made])
  if (made) return <MadeFiles ref={done} made={made} next={<>노트를 고치고 세트 화면에서 “새로 보기”를 누르면 바뀐 것이 보인다. 폴더째 Obsidian에서 열 수도 있다.</>} onClose={() => ((moved.current = true), setMade(null))} />
  if (!open) return <div className="book-files"><Button ref={opener} label="이 책의 세트 만들기" disabled={!!closed} describedBy={closed ? CLOSED_ID : undefined} onClick={() => setOpen(true)} /></div>
  return (
    <NameForm
      label="세트의 이름"
      onMake={async (name) => {
        setMade(await makeSet(bookId, name))
        setOpen(false)
        setsChanged()
      }}
      onCancel={() => setOpen(false)}
    />
  )
}
