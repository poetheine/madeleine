import { LigandLayout, stopAtRefused, type FormData, type LigandNode, type RenderFieldMap } from '@madeleine/ligand'
import type { PageSchema } from '@schemas/page-schema'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createRow, patchRow, trashRow, type Row } from '@/entities/page-data'
import { ActionGap, Button, Cells, Head, NO_CELLS, useCells } from '@madeleine/foundry/ui'
import { announceChange, changedFields, toForm, type ResolvedCell } from './lib'

// 줄 하나 고치기 · 새로 만들기 (뷰 form이 쓰는 칸 묶음, list · week-grid가 줄을 누르면 연다)
// 바뀐 칸만 보낸다. 한 칸 = 기록 한 줄 (서버의 parent.edits)
// 열리면 곧 고치기다. 칸을 받는 동안과 못 받았을 때는 보기로 그리고 저장을 막는다 (shared/ui/cells.tsx)
export function RowEditor({
  page,
  cells,
  row,
  defaults,
  mocked,
  onDone,
  onCancel,
  title,
  canDelete = true,
  onDirty,
  size = 'md',
  more,
  foot,
  renderField,
  onFailed,
}: {
  page: PageSchema
  cells: ResolvedCell[]
  row: Row | null // null = 새 줄
  defaults?: Record<string, unknown>
  mocked: boolean
  onDone: (message: string) => void
  onCancel?: () => void
  title?: string
  canDelete?: boolean
  onDirty?: (dirty: boolean) => void // 저장하지 않은 것이 있나 (떠나기 전에 묻는 화면 — leave.ts). 닫히면 거짓
  size?: 'md' | 'sm' // 옆 칸 안에서는 작음
  more?: Record<string, unknown> // 새 줄에 함께 보낼 것 (칸이 아닌 것 — 담을 상황)
  foot?: ReactNode // 칸 아래
  renderField?: RenderFieldMap // 제 모습으로 그리는 칸 (고치기에서만)
  onFailed?: (e: unknown) => void
}) {
  const root = useRef<HTMLElement>(null)
  const { cells: drawn, failed } = useCells(cells.map((c) => c.type), !mocked)
  const original = toForm(row ?? defaults ?? {}, cells)
  const [value, setValue] = useState<FormData>(original)
  const dirty = Object.keys(changedFields(original, value, cells)).length > 0
  useEffect(() => {
    onDirty?.(dirty)
    return () => onDirty?.(false)
  }, [dirty]) // eslint-disable-line react-hooks/exhaustive-deps -- 바뀔 때만 알린다
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const table = page.source.table
  const nodes: LigandNode[] = [{ type: 'block', columns: 2, fields: cells.map((c) => ({ ...c, span: c.type === 'textarea' ? 2 : c.span })) }]

  const run = async (job: () => Promise<string>) => {
    setBusy(true)
    setError(null)
    try {
      const message = await job()
      announceChange(table)
      onDone(message)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      onFailed?.(e)
    } finally {
      setBusy(false)
    }
  }

  const saveRow = async () => {
    if (!row) {
      await createRow(table, { ...(defaults ?? {}), ...value, ...more })
      return '새로 적음'
    }
    const patch = changedFields(original, value, cells)
    if (!Object.keys(patch).length) return '바뀐 칸 없음'
    const r = await patchRow(table, row.id, patch)
    return `저장함 · 고친 칸 ${r.changed}개`
  }
  const save = () => {
    if (!stopAtRefused(root.current!)) void run(saveRow)
  }

  return (
    <section ref={root} className="row-editor" data-size={size} aria-label={title ?? (row ? '고치기' : '새로')}>
      <Head
        size={size}
        actions={
          mocked ? (
            <span className="muted">목업 표시 중에는 고칠 수 없다</span>
          ) : (
            <>
              {row && canDelete && (
                // 지우기 = 휴지통으로 (되살리기는 활동 막대 아래 휴지통에서)
                <>
                  <Button
                    label="지우기"
                    kind="danger"
                    size={size}
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await trashRow(table, row.id)
                        return '휴지통으로 옮김 — 활동 막대 아래 휴지통에서 되살릴 수 있다'
                      })
                    }
                  />
                  <ActionGap />
                </>
              )}
              {onCancel && <Button label="닫기" size={size} disabled={busy} onClick={onCancel} />}
              <Button label={busy ? '저장 중…' : '저장'} kind="primary" size={size} disabled={busy || !drawn} onClick={save} />
            </>
          )
        }
      >
        <strong>{title ?? (row ? '고치기' : '새로 적기')}</strong>
      </Head>
      <Cells cells={drawn}>
        <LigandLayout nodes={nodes} value={value} mode={mocked || !drawn ? 'view' : 'edit'} renderField={mocked || !drawn ? undefined : renderField} onChange={setValue} />
      </Cells>
      {foot}
      {failed && <p className="error" role="alert">{NO_CELLS}</p>}
      {error && <p className="error">저장하지 못함: {error}</p>}
    </section>
  )
}
