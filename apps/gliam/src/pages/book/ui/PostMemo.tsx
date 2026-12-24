import { LigandLayout, stopAtRefused, type FieldType, type LigandAdapter, type LigandNode } from '@madeleine/ligand'
import { useEffect, useRef, useState } from 'react'
import { ApiError } from '@madeleine/foundry/api'
import { Ask, Button, Cells, NO_CELLS, useLoadCells, type LeaveGuard } from '@madeleine/foundry/ui'
import { patchPost } from '../../../entities/manifest'
import './post-memo.css'

// 곁 칸에서 글의 메모 적기 (이슈 #177, docs/plan/plan-storyline.md 10절 "카드 곁에서 메모 적기"). 고치는 칸은 메모 하나, 저장 길은 글 화면과 같다.
// 읽었던 메모(base)를 함께 보내 그사이 다른 데서 고친 것을 덮지 않는다. 겹치면 지금 메모를 보이고 작가가 고른다 — 저절로 합치거나 덮지 않는다
const CELLS: FieldType[] = ['textarea']
const NODES: LigandNode[] = [{ type: 'block', columns: 1, fields: [{ key: 'description', label: '메모', type: 'textarea', rows: 5, placeholder: '작가의 메모' }] }]
// 답이 이만큼 오지 않으면 기다리기를 그만둔다 — 저장하는 동안은 옮기지 못하므로, 답이 끝내 오지 않아도 갇히지 않게
const PATIENCE_MS = 10_000
// 저장의 답이 온 바로 뒤의 누름은 앞에서 두 번 친 것의 둘째다. 그 자리에 새로 선 단추가 받지 않게
const ECHO_MS = 600
const kept = (text: string) => (text.trim() === '' ? null : text) // 서버가 저장하는 꼴 (빈 글 = 없음)

type Props = {
  bookId: string
  postKey: string
  memo: string | null // 읽은 값 그대로 (없음과 빈 글을 가린다)
  mocked: boolean // 갈무리 보기: 지어낸 글이 저장되지 않게
  guard: LeaveGuard
  onStored: (memo: string | null) => void // 지금 저장된 메모를 알았다
  onSaved: () => void
}

export function PostMemo({ bookId, postKey, memo, mocked, guard, onStored, onSaved }: Props) {
  const loadCells = useLoadCells()
  const root = useRef<HTMLDivElement>(null)
  const [cells, setCells] = useState<LigandAdapter | null>(null)
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const [base, setBase] = useState<string | null>(null) // 고치기 시작할 때의 메모, 겹친 뒤에는 그때 알게 된 지금 메모
  const [moved, setMoved] = useState(0) // 겹친 횟수. 0 = 겹치지 않았다
  const [saving, setSaving] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const busy = useRef(false)
  const answered = useRef(-Infinity) // 저장의 답이 온 때
  const echo = () => performance.now() - answered.current < ECHO_MS
  const alarm = useRef<HTMLDivElement>(null)
  const latest = useRef(text)
  latest.current = text

  const dirty = editing && kept(text) !== kept(base ?? '')
  const holding = dirty || saving // 저장하지 못하면 물음이 걷히지 않고 이어지게 하나로 본다
  const { mark, asked } = guard
  useEffect(() => {
    mark('memo', holding)
    return () => mark('memo', false)
  }, [holding, mark])

  const area = () => root.current?.querySelector('textarea')
  // 고치기를 열면 칸으로, 닫으면 고치기 단추로 — 누른 단추가 사라지기 때문이다. 그사이 딴 데로 간 초점은 두고 온다
  const was = useRef(editing)
  useEffect(() => {
    if (was.current === editing) return
    was.current = editing
    const now = document.activeElement
    if (now && now !== document.body && !root.current?.contains(now)) return
    if (editing) area()?.focus()
    else root.current?.querySelector<HTMLElement>('.btn')?.focus()
  }, [editing])
  // 저장하지 못한 까닭이 서면 단추가 아래로 밀린다 → 고를 단추까지 보이게 (좁은 창의 낮은 곁 칸)
  useEffect(() => {
    if (moved || (note && !note.ok)) root.current?.querySelector('.post-memo__acts')?.scrollIntoView({ block: 'nearest' })
  }, [moved, note])
  // 겹치면 초점은 알림으로. 단추에 두면 두 번 친 Enter가 저장된 메모를 읽기 전에 덮거나 적던 글을 버린다. 그사이 칸이나 딴 데로 간 초점은 두고 온다
  useEffect(() => {
    const now = document.activeElement
    if (moved && (!now || now === document.body || (root.current?.contains(now) && now !== area()))) alarm.current?.focus({ preventScroll: true })
  }, [moved])
  const stay = () => {
    asked?.stay()
    area()?.focus()
  }

  const edit = async () => {
    if (busy.current || echo()) return
    busy.current = true
    setNote(null)
    try {
      setCells(await loadCells(CELLS))
      setText(memo ?? '')
      setBase(memo)
      setMoved(0)
      setEditing(true)
    } catch {
      setNote({ ok: false, text: NO_CELLS })
    } finally {
      busy.current = false
    }
  }
  const stop = () => {
    if (echo()) return
    setEditing(false)
    setMoved(0)
    setNote(null)
  }
  const save = async () => {
    if (busy.current || echo() || stopAtRefused(root.current!)) return
    if (!dirty && !moved) return stop()
    busy.current = true
    setSaving(true)
    setNote(null)
    const sent = text
    try {
      await inTime(patchPost(bookId, postKey, { description: kept(sent), was: { description: base } }))
      onStored(kept(sent))
      onSaved()
      setBase(kept(sent))
      setMoved(0)
      setNote({ ok: true, text: '저장함 (파일에는 아직 안 들어감)' })
      if (latest.current === sent) setEditing(false) // 저장하는 동안 더 적었으면 계속 적는다
    } catch (e) {
      const now = nowOf(e)
      if (now) {
        onStored(now.description)
        setBase(now.description)
        setMoved((n) => n + 1)
      } else setNote({ ok: false, text: whyOf(e) })
    } finally {
      answered.current = performance.now()
      busy.current = false
      setSaving(false)
    }
  }

  return (
    <div
      ref={root}
      className="post-memo"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.nativeEvent.isComposing || !asked) return
        e.preventDefault()
        e.stopPropagation()
        stay()
      }}
    >
      {asked && (saving ? <Wait onStay={stay} /> : <Ask asked={asked} onStay={stay} />)}
      {editing ? (
        <Cells cells={cells}>
          <LigandLayout nodes={NODES} value={{ description: text }} mode="edit" onChange={(v) => setText(String(v.description ?? ''))} />
        </Cells>
      ) : (
        <>
          <h4>메모</h4>
          {kept(memo ?? '') ? <p className="post-memo__text">{memo}</p> : <p className="muted">아직 없다</p>}
        </>
      )}
      {editing && moved > 0 && (
        <div ref={alarm} className="post-memo__moved" role="alert" tabIndex={-1}>
          <p>
            <strong>저장하지 않았다.</strong> 그사이 다른 데서 이 메모를 고쳤다. 적던 글은 위에 그대로 있다. 지금 저장된 메모:
          </p>
          {kept(base ?? '') ? <blockquote className="post-memo__text">{base}</blockquote> : <p className="muted">비어 있다</p>}
        </div>
      )}
      {note && (
        <p role={note.ok ? 'status' : 'alert'} className={note.ok ? 'save-note' : 'error'}>
          {note.text}
        </p>
      )}
      <div className="post-memo__acts">
        {mocked ? (
          <span className="muted">목업 표시 중에는 고칠 수 없다</span>
        ) : !editing ? (
          <Button key="edit" label={kept(memo ?? '') ? '메모 고치기' : '메모 적기'} size="sm" icon="pencil" onClick={edit} />
        ) : (
          <>
            {/* 겹칠 때마다 새 단추다: 앞 단추에 있던 초점과 눌린 글쇠를 물려받지 않는다 */}
            <Button key={`stop-${moved}`} label={moved ? '저장된 메모를 쓴다' : '취소'} size="sm" disabled={saving} onClick={stop} />
            <Button key={`save-${moved}`} label={saving ? '저장 중…' : moved ? '적던 글로 바꿔 저장' : '저장'} size="sm" kind="primary" disabled={saving} onClick={save} />
          </>
        )}
      </div>
    </div>
  )
}

// 저장하는 동안 떠나려 할 때. 결과를 모른 채 옮기지 않게 "버리고 옮기기"를 주지 않는다. 답이 오면 걷히거나(저장됨) 보통의 물음이 된다(못 함)
function Wait({ onStay }: { onStay: () => void }) {
  const stay = useRef<HTMLElement>(null)
  useEffect(() => {
    const timer = window.setTimeout(() => stay.current?.focus())
    return () => window.clearTimeout(timer)
  }, [])
  return (
    <p className="kb-ask" role="alert">
      저장하는 중이다. 답이 온 뒤에 옮길 수 있다. <Button ref={stay} label="계속 고치기" size="sm" onClick={onStay} />
    </p>
  )
}

const NO_ANSWER = '저장의 답이 오지 않아 저장됐는지 모른다'
function inTime<T>(answer: Promise<T>): Promise<T> {
  let timer = 0
  const late = new Promise<never>((_, no) => (timer = window.setTimeout(() => no(new Error(NO_ANSWER)), PATIENCE_MS)))
  return Promise.race([answer, late]).finally(() => window.clearTimeout(timer))
}

// 겹침의 답에만 now가 있다 (같은 409라도 책이 겹쳐 거절한 것에는 없다)
function nowOf(e: unknown): { description: string | null } | null {
  const now = e instanceof ApiError && e.status === 409 ? (e.body as { now?: { description?: unknown } } | undefined)?.now : undefined
  return now && (now.description === null || typeof now.description === 'string') ? { description: now.description } : null
}

function whyOf(e: unknown): string {
  const why = e instanceof Error ? e.message : String(e)
  // 이 칸을 모르는 옛 API는 본문을 통째로 거절한다 (packages/db edit.ts onlyKeys)
  if (e instanceof ApiError && e.status === 400 && /^고칠 수 없는 칸: was\b/.test(why)) return '저장하지 못함: 켜져 있는 API가 옛 판이다. API를 다시 켠 뒤 저장을 다시 누른다. 적던 글은 그대로 있다'
  if (why === NO_ANSWER) return `${why}. 적던 글은 그대로 있다. 저장을 다시 누르면 확인된다`
  return `저장하지 못함: ${why}. 적던 글은 그대로 있다`
}
