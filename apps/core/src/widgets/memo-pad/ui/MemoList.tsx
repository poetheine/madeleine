import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { Link } from 'react-router'
import { allText, dropEdit, keepEdit, keptAt, listEdits, putBack, removeMemo, tellKept, WIDGET_MEMO_ID, type Memo, type MemoEdit, type MoveState } from '@/entities/memo'
import { WHY } from '@/shared/draft'
import { Button } from '@madeleine/foundry/ui'
import { inOrder, isHeld, placeAt, type Held } from '../lib/order'
import { placeOf } from '../lib/text'
import { seatOf, useSeats } from '../model/seats'
import { EditBox, unkept } from './EditBox'
import { MemoRow } from './MemoRow'

// 남긴 메모 목록. 머리는 서 있고 줄만 밀린다 (memo-pad.css). 고치기 · 되돌리기는 그 줄의 자리에서 한다.
// Tab은 지금 줄 하나에만 서고, 줄 사이는 ↑ ↓ Home End로 옮긴다
export const STEP = 50 // 한 번에 보이는 줄

type Props = {
  ref: RefObject<HTMLElement | null>
  id: string // 글 칸의 id
  people: string[]
  withCommon?: string
  memos: Memo[]
  move: MoveState
  recent?: { rows: number }
  all?: string
  undos: 'last' | 'each'
  open: boolean
  say: (text: string) => void
  copy: (text: string, what?: string) => void
}

export function MemoList({ ref, id, people, withCommon, memos, move, recent, all, undos, open, say, copy }: Props) {
  const readEdits = () => people.flatMap((p) => listEdits(p))
  const [edits, setEdits] = useState(readEdits) // 저장 전의 고친 글 (이 탭)
  const [editing, setEditing] = useState<(MemoEdit & { byHand?: true }) | null>(() => edits.find((e) => !seatOf(e.memo)) ?? null)
  const [removed, setRemoved] = useState<MemoEdit[]>([]) // 지운 자리에 되돌리기가 선다
  const [held, setHeld] = useState<Held>({})
  const [pin, setPin] = useState('') // 방금 고치고 닫은 줄: 보이는 범위 밖이어도 보던 자리에 남는다
  const [shown, setShown] = useState(STEP)
  const [since] = useState(() => new Date().toISOString())
  const [at, setAt] = useState('') // Tab이 서는 줄
  const body = useRef<HTMLDivElement>(null)
  const stamps = useRef(new Map<string, string>())
  const rowId = (memo: string) => `${id}-row-${memo}`
  const undoId = (memo: string) => `${id}-undo-${memo}`

  // 닫았다 다시 여는 자리(서랍)에서는 닫을 때가 "다음에 열 때"의 앞이다
  useEffect(() => {
    if (open) return
    setHeld({})
    setPin('')
    setRemoved([])
    setShown(STEP)
  }, [open])
  // 홈을 접고 펼칠 때
  const recentRows = recent?.rows
  useEffect(() => setPin(''), [recentRows])
  // 다른 자리가 고치기 시작하거나 끝냈다 — 고치던 글은 같이 쓰므로 다시 읽는다
  const seats = useSeats()
  const read = useRef(readEdits)
  read.current = readEdits
  useLayoutEffect(() => setEdits(read.current()), [seats])

  // 줄이 사라지거나 생긴 뒤 초점을 둘 곳 (키보드로 이어 가게). 보던 자리는 꼭 필요한 만큼만 민다
  const next = useRef('')
  useEffect(() => {
    if (!next.current) return
    const el = document.getElementById(next.current) ?? body.current?.querySelector<HTMLElement>('.memo-row__open') ?? document.getElementById(id) // 돌아갈 줄이 사라졌으면 가까운 곳
    next.current = ''
    if (!el) return
    el.focus({ preventScroll: true })
    el.scrollIntoView?.({ block: 'nearest' })
  })
  // 고치던 글을 되살려 열 때: 줄 칸 안에서만 그 자리로 민다. 초점과 화면은 그대로
  useEffect(() => {
    const el = body.current?.querySelector('.memo-edit')
    if (el && body.current) body.current.scrollTop += el.getBoundingClientRect().top - body.current.getBoundingClientRect().top
  }, [])

  function back(memo: string) {
    setPin(memo)
    next.current = rowId(memo)
  }
  function closeEdit(saved?: Memo) {
    if (!editing) return
    dropEdit(editing.memo)
    setEdits(readEdits())
    setEditing(null)
    back((saved ?? editing.memo).id)
  }
  function openEdit(m: Memo) {
    const seat = seatOf(m)
    const start = () => {
      const kept = readEdits()
      setEdits(kept)
      setEditing({ ...(kept.find((e) => e.memo.id === m.id) ?? { memo: keptAt(m) ?? m, text: (keptAt(m) ?? m).text }), byHand: true })
    }
    if (!seat || seat.at === id) start()
    else if (!seat.leave(start)) say('다른 자리에서 저장하는 중이다. 다시 누른다')
  }

  function remove(edit: MemoEdit) {
    const memo = keptAt(edit.memo) ?? edit.memo // 고치는 칸을 연 뒤에 옮겨졌을 수 있다 — 되돌릴 것은 지금의 것
    const out = removeMemo(edit.memo)
    if (out === 'changed') return say('다른 탭에서 고친 글이라 지우지 않았다')
    if (out !== 'removed' && out !== 'gone') return say(`지우지 못했다 — ${WHY[out]}`)
    closeEdit()
    setRemoved([...(undos === 'each' ? removed.filter((r) => r.memo.id !== memo.id) : []), { ...edit, memo }])
    say(out === 'gone' ? '다른 탭에서 이미 지운 메모다' : '')
    tellKept()
    next.current = undoId(memo.id)
  }

  function undo(gone: MemoEdit) {
    const saved = putBack(gone.memo)
    if (!saved.ok) return say(`되돌리지 못했다 — ${WHY[saved.why]}`)
    const { memo } = saved
    setRemoved(removed.filter((r) => r !== gone))
    let why: MemoEdit['why'] | null = null
    if (gone.text !== memo.text) {
      const edit: MemoEdit = { memo, text: gone.text }
      why = keepEdit(edit)
      setEdits(readEdits())
      if (!editing) setEditing({ ...edit, ...(why && { why }), byHand: true })
    }
    say((saved.split ? '다른 탭에서 고친 글이 있어 새 줄로 되돌렸다' : '되돌렸다') + (why ? `. ${unkept(why)}` : ''))
    tellKept()
    back(memo.id)
  }

  const here = new Set(memos.map((m) => m.id))
  const gones = new Map(removed.map((r) => [r.memo, r])) // 다른 탭이 되살린 줄이 있어도 되돌리기는 제 줄로 남는다
  const openId = editing?.memo.id
  // 고치던 글 가운데 원본이 사라진 것도 줄로 — 그 글로 갈 길이 있게. 지금 고치는 것은 원본이 사라져도 제자리에 선다
  const orphans = edits.filter((e) => !here.has(e.memo.id) && e.memo.id !== openId).map((e) => ({ ...e.memo, text: e.text }))
  // 고치는 동안에는 있던 줄의 차례를 붙들어 둔다: 차례가 바뀌면 고치는 칸이 떼였다 붙어 한글 조합이 끊긴다. 닫으면 다시 세운다
  if (!editing) stamps.current.clear()
  const stampOf = (m: Memo) => {
    const stamp = stamps.current.get(m.id) ?? (orphans.includes(m) ? '~' : placeAt(m, held)) // '~' = 어느 때보다 앞
    if (editing) stamps.current.set(m.id, stamp)
    return stamp
  }
  const every = [...orphans, ...memos, ...gones.keys(), ...(editing && !here.has(editing.memo.id) ? [editing.memo] : [])]
  const stamped = new Map(every.map((m) => [m, stampOf(m)]))
  const lines = inOrder(every, (m) => stamped.get(m)!)
  // 홈에서 고치는 동안에는 고치는 칸만. 여기서 새로 남긴 줄은 있던 줄을 밀어내지 않는다
  const limit = recent ? (editing ? 0 : recent.rows) : shown + memos.filter((m) => m.createdAt > since).length
  let count = 0
  const rows = lines.filter((m) => gones.has(m) || m.id === openId || count++ < limit || (recent ? !editing && m.id === pin : m.id === pin || isHeld(m, held)))
  const left = lines.length - rows.length
  const tabbed = rows.filter((m) => !gones.has(m) && m.id !== openId)
  const stop = tabbed.some((m) => m.id === at) ? at : tabbed[0]?.id

  function onKeyDown(e: KeyboardEvent<HTMLUListElement>) {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !(e.target instanceof Element)) return
    const row = e.target.closest('.memo-row')
    if (!row) return
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('.memo-row__open')]
    const i = all.findIndex((b) => row.contains(b))
    const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: all.length - 1 }[e.key]
    if (to === undefined) return
    e.preventDefault()
    all[Math.min(Math.max(to, 0), all.length - 1)]?.focus()
  }

  const older = people.reduce((n, p) => n + (move.older[p] ?? 0), 0)
  const where = placeOf(move.reach, memos)

  return (
    <section ref={ref} className="memo-pad__list" data-piece="list" aria-label="남긴 메모">
      <div className="memo-pad__head" data-reach={move.reach}>
        <span>
          <b>남긴 메모 {memos.length}</b>
          {where && <span className="memo-pad__where"> · {where}</span>}
          {older > 0 && ` · 더 오래된 ${older}개는 보이지 않는다`}
        </span>
        {memos.length > 0 && <Button label="모두 복사" size="sm" onClick={() => copy(allText(memos), `메모 ${memos.length}개, `)} />}
        {all && <Link to={all}>모두 보기</Link>}
      </div>
      <div className="memo-pad__rows" ref={body}>
        {lines.length === 0 && recent?.rows !== 0 && <div className="memo-pad__empty">남기기를 누르면 여기에 쌓인다.</div>}
        {rows.length > 0 && (
          <ul onKeyDown={onKeyDown}>
            {rows.map((m) => {
              const gone = gones.get(m)
              if (gone)
                return (
                  <li key={`gone-${m.id}`} className="memo-pad__undo">
                    메모를 지웠다
                    {move.reach !== 'here' && <small>휴지통과 예전 백업에 남는다. 다른 브라우저에는 다음에 열 때까지 보인다</small>}
                    <Button label="되돌리기" size="sm" id={undoId(m.id)} onClick={() => undo(gone)} />
                  </li>
                )
              if (editing && m.id === openId)
                return (
                  <li key={m.id}>
                    <EditBox
                      id={`${id}-edit`}
                      at={id}
                      edit={editing}
                      live={memos.find((x) => x.id === m.id)}
                      byHand={editing.byHand === true}
                      onCopy={(text) => copy(text)}
                      onClose={() => closeEdit()}
                      onLeave={() => {
                        setEditing(null)
                        setEdits(readEdits())
                      }}
                      onSaved={(saved) => {
                        if (!saved.split) setHeld({ ...held, [m.id]: { was: placeAt(m, held), at: saved.memo.updatedAt, text: saved.memo.text } })
                        closeEdit(saved.memo)
                        say(saved.split ? '다른 탭에서 고치거나 지운 메모라 새 줄로 남겼다' : '저장했다')
                        tellKept()
                      }}
                      onRemove={remove}
                    />
                  </li>
                )
              return (
                <MemoRow
                  key={m.id}
                  id={rowId(m.id)}
                  memo={m}
                  whose={!withCommon ? undefined : m.persona === WIDGET_MEMO_ID ? '공통 메모' : withCommon}
                  gone={orphans.includes(m)}
                  unsaved={edits.some((e) => e.memo.id === m.id)}
                  elsewhere={!!seatOf(m)}
                  fixed={isHeld(m, held)}
                  stop={m.id === stop}
                  onFocus={() => setAt(m.id)}
                  onOpen={() => openEdit(m)}
                  onCopy={() => copy(m.text)}
                />
              )
            })}
          </ul>
        )}
        {!recent && left > 0 && (
          <div className="memo-pad__more">
            <Button
              label={`${Math.min(STEP, left)}개 더 보기`}
              size="sm"
              onClick={() => {
                next.current = rowId(lines.find((m) => !rows.includes(m))!.id)
                setShown(shown + STEP)
              }}
            />
            <small>· {left.toLocaleString()}개 남음</small>
          </div>
        )}
      </div>
    </section>
  )
}
