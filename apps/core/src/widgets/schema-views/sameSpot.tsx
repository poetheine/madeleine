import { stopAtRefused, type FormData, type LigandAdapter } from '@madeleine/ligand'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { patchRow, trashRow, type Row } from '@/entities/page-data'
import { ActionGap, Button, NO_CELLS, useLoadCells } from '@madeleine/foundry/ui'
import { changedFields, toForm, type ResolvedCell } from './lib'
import { detailScroller } from './expand/DetailBar'

// 같은 자리에서 보기 ↔ 고치기 (docs/plan/plan-keyword-link-ui.md 8절): 줄 하나의 폼 값 · 모드 · 저장. 그리는 것은 부르는 쪽의 LigandLayout 하나
// 고치는 칸은 [고치기]를 누를 때 받고(adapter), 다 받은 뒤에 고치기로 바꾼다. 못 받으면 보기에 머문다 (shared/ui/cells.tsx)
// 저장 요청은 RowEditor와 같다 — 바뀐 칸만 보낸다. 알림(announceChange) · 다시 읽기는 onDone이 하고, 그 동안은 "저장 중…"이라 옛 값이 비치지 않는다

type Args = {
  root: RefObject<HTMLElement | null>
  table: string
  row: Row
  cells: ResolvedCell[]
  clean?: (form: FormData) => FormData // 폼 값을 받을 때 다듬기
  onSave?: (saveRow: () => Promise<string>) => Promise<string> // 줄과 함께 저장할 것이 있을 때 (RowEditor.onSave와 같다)
  onDone: (message: string) => void | Promise<void>
}

export function useRowEdit({ root, table, row, cells, clean, onSave, onDone }: Args) {
  const original = toForm(row, cells)
  const [value, setValue] = useState<FormData>(original)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const loadCells = useLoadCells()
  const [adapter, setAdapter] = useState<LigandAdapter | null>(null)
  const opening = useRef(false)
  const latest = useRef(original) // 칸을 받는 사이 줄을 다시 읽었으면 새 값에서 시작한다
  latest.current = original
  const patch = editing ? changedFields(original, value, cells) : {}

  const run = async (verb: string, job: () => Promise<string>) => {
    setBusy(true)
    setError(null)
    try {
      await onDone(await job())
      setEditing(false)
    } catch (e) {
      setError(`${verb}: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy(false)
    }
  }
  const saveRow = async () => {
    if (!Object.keys(patch).length) return '바뀐 칸 없음'
    const r = await patchRow(table, row.id, patch)
    return `저장함 · 고친 칸 ${r.changed}개`
  }
  return {
    adapter,
    editing,
    busy,
    error,
    dirty: Object.keys(patch).length > 0,
    value,
    change: (next: FormData) => setValue(clean ? clean(next) : next),
    start: async () => {
      if (opening.current) return
      opening.current = true
      setError(null)
      try {
        setAdapter(await loadCells(cells.map((c) => c.type)))
        setValue(latest.current)
        setEditing(true)
      } catch {
        setError(NO_CELLS)
      } finally {
        opening.current = false
      }
    },
    cancel: () => {
      setError(null)
      setEditing(false)
    },
    save: async () => {
      if (root.current && stopAtRefused(root.current)) return
      await run('저장하지 못함', () => (onSave ? onSave(saveRow) : saveRow()))
    },
    trash: () =>
      run('지우지 못함', async () => {
        await trashRow(table, row.id)
        return '휴지통으로 옮김 — 활동 막대 아래 휴지통에서 되살릴 수 있다'
      }),
  }
}
export type RowEdit = ReturnType<typeof useRowEdit>

// [고치기] ↔ [지우기] — [취소] [저장]. 머리(Head)의 동작 자리에 선다. 누른 단추가 사라지므로 초점을 옮긴다: 고치기 = 첫 칸 · 끝나면 다시 [고치기]
export function EditBar({ edit, root, onTrash, onStart, onCancel }: { edit: RowEdit; root: RefObject<HTMLElement | null>; onTrash: () => void; onStart?: () => void; onCancel?: () => void }) {
  const { editing } = edit
  const was = useRef(editing)
  // 모드가 바뀌며 칸 · 링크 줄을 갈아 끼우는 사이 안이 잠깐 짧아져 옆 칸의 스크롤이 처음으로 튄다 (1920에서 잼) — 그리기 직전 자리로 되돌린다
  const box = detailScroller(root.current) // 떠 있는 스크롤바를 입힌 옆 칸이면 그 안쪽 상자 (#64)
  const top = box?.scrollTop ?? 0
  useLayoutEffect(() => {
    if (was.current !== editing && box) box.scrollTop = top
  }, [editing]) // eslint-disable-line react-hooks/exhaustive-deps -- 모드가 바뀐 그 그리기에서만
  useEffect(() => {
    if (was.current === editing) return
    was.current = editing
    let tries = 0
    let timer = 0
    const move = () => {
      const at = document.activeElement
      if (!editing && at !== document.body && !root.current?.contains(at)) return
      const to = root.current?.querySelector<HTMLElement>(editing ? '.ligand-layout :is(input, textarea)' : '.kb-exp__acts > .btn')
      if (to) to.focus({ preventScroll: true })
      else if (tries++ < 20) timer = window.setTimeout(move, 50) // 칸을 처음 읽는 동안
    }
    move()
    return () => window.clearTimeout(timer)
  }, [editing, root])
  return (
    <span className="kb-exp__acts">
      {editing ? (
        <>
          <Button key="trash" label="지우기" kind="danger" size="sm" disabled={edit.busy} onClick={onTrash} />
          <ActionGap />
          <Button
            key="cancel"
            label="취소"
            size="sm"
            disabled={edit.busy}
            onClick={() => {
              onCancel?.()
              edit.cancel()
            }}
          />
          <Button key="save" label={edit.busy ? '저장 중…' : '저장'} kind="primary" size="sm" disabled={edit.busy} onClick={() => void edit.save()} />
        </>
      ) : (
        <Button
          key="edit"
          label="고치기"
          kind="primary"
          size="sm"
          icon="pencil"
          onClick={() => {
            onStart?.()
            void edit.start()
          }}
        />
      )}
    </span>
  )
}

export function EditError({ edit }: { edit: RowEdit }) {
  return edit.error ? (
    <p className="error kb-edit-error" role="alert">
      {edit.error}
    </p>
  ) : null
}
