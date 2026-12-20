import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { dropEdit, keepEdit, keptKey, saveMemo, type Memo, type MemoEdit, type Saved } from '@/entities/memo'
import { WHY, withLock, type Why } from '@/shared/draft'
import { TextField, type TextFieldHandle } from '@/widgets/input-module'
import { Button } from '@madeleine/foundry/ui'
import { when } from '../lib/text'
import { sit } from '../model/seats'
import { CopyButton } from './CopyButton'

type Props = {
  id: string
  at: string // 입력부의 id
  edit: MemoEdit
  live?: Memo // 지금 저장된 것 (다른 탭이 고치면 바뀐다)
  byHand: boolean // 손으로 열었다 — 초점을 칸의 끝에 둔다
  onCopy: (text: string) => void
  onClose: () => void
  onLeave: () => void // 다른 자리로 옮겨 간다 — 고치던 글은 그대로
  onSaved: (saved: Extract<Saved, { ok: true }>) => void
  onRemove: (edit: MemoEdit) => void
}

export const unkept = (why: Why) => `고친 글이 아직 남지 않는다 — ${WHY[why]}. 새로 고치면 사라지니 복사해 둔다`

// 남긴 메모 하나를 그 줄의 자리에서 열어 고치기. 저장을 누르기 전의 글은 이 탭에 지킨다 (새로 고쳐도 남는다)
export function EditBox({ id, at, edit, live, byHand, onCopy, onClose, onLeave, onSaved, onRemove }: Props) {
  const [memo, setMemo] = useState(edit.memo) // 고치기 시작할 때의 것
  const [text, setText] = useState(edit.text)
  const [note, setNote] = useState(edit.why ? unkept(edit.why) : '')
  const [asked, setAsked] = useState(false)
  const field = useRef<TextFieldHandle>(null)
  const busy = useRef(false)
  const root = useRef<HTMLDivElement>(null)
  const changed = text !== memo.text

  // 이 메모의 자리에 앉는다. 다른 칸이 먼저 앉았으면(화면과 서랍이 함께 되살아난 때) 비킨다
  const leave = useRef<(then: () => void) => boolean>(() => false)
  leave.current = (then) => {
    if (busy.current) return false
    field.current?.settled((now) => {
      onText(now)
      onLeave()
      then()
    })
    return true
  }
  const giveUp = useRef(onLeave)
  giveUp.current = onLeave
  const { id: memoId, persona } = edit.memo
  useLayoutEffect(() => {
    const rise = sit({ id: memoId, persona }, { at, leave: (then) => leave.current(then) })
    if (!rise) giveUp.current()
    return rise ?? undefined
  }, [memoId, persona, at])

  // 브라우저의 초점은 칸을 화면 가운데로 끌어오기도 한다 — 초점만 주고, 다 보일 만큼만 민다
  useEffect(() => {
    const el = byHand && document.getElementById(id)
    if (!(el instanceof HTMLTextAreaElement)) return
    el.focus({ preventScroll: true })
    el.setSelectionRange(el.value.length, el.value.length)
    root.current?.scrollIntoView?.({ block: 'nearest' })
  }, [byHand, id])

  // 손대지 않은 채 다른 탭이 고쳤으면 그 글로
  if (live && live.text !== memo.text && !changed) {
    setMemo(live)
    setText(live.text)
  }

  function onText(next: string) {
    setText(next)
    setAsked(false)
    if (next === memo.text) return dropEdit(memo)
    const why = keepEdit({ memo, text: next })
    setNote(why ? unkept(why) : '')
  }

  async function save(now: string) {
    if (busy.current) return
    if (now.trim() === '') return setNote('비어 있어 저장하지 않았다. 없애려면 지우기를 누른다')
    if (now === memo.text) return onClose()
    busy.current = true
    const saved = await withLock(keptKey(memo), () => saveMemo(memo, now))
    busy.current = false
    if (saved.ok) onSaved(saved)
    else setNote(`저장하지 못했다 — ${WHY[saved.why]}. 글은 칸에 그대로 있으니 복사해 둔다`)
  }

  function close() {
    if (!changed || asked) return onClose()
    setAsked(true)
    setNote('고친 것이 있다. 버리려면 한 번 더 누른다')
  }

  // Esc: 고친 것이 없을 때만 닫는다 — Esc로 글을 잃지 않는다
  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== 'Escape' || e.nativeEvent.isComposing || e.keyCode === 229) return
    e.stopPropagation()
    if (changed) setNote('고친 것이 있어 닫지 않았다')
    else onClose()
  }

  return (
    <div ref={root} className="memo-edit" data-takes-esc onKeyDown={onKeyDown}>
      <div id={`${id}-head`} className="memo-pad__line">
        <span>
          <b>고치는 중</b> · {when(memo.createdAt)} 남긴 메모{changed ? ' · 저장 전' : ''}
        </span>
      </div>
      <TextField ref={field} id={id} name="memo-edit" labelledBy={`${id}-head`} autoFocus={false} text={text} onText={onText} onCommand={(t) => void save(t)} />
      <div role="status" className="memo-pad__line">
        {note}
      </div>
      <div className="memo-pad__bar">
        <Button label="저장" size="sm" kind="primary" onClick={() => field.current?.settled((t) => void save(t))} />
        <CopyButton size="sm" onClick={() => field.current?.settled(onCopy)} />
        <Button label={asked ? '고친 것 버리기' : '닫기'} size="sm" onClick={close} />
        <Button label="지우기" size="sm" kind="danger" onClick={() => field.current?.settled((t) => onRemove({ memo, text: t }))} />
      </div>
    </div>
  )
}
