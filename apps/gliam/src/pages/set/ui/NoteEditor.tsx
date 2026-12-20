import { LigandLayout, stopAtRefused, type FieldType, type FormData, type LigandNode } from '@madeleine/ligand'
import { useRef, useState, type ReactNode } from 'react'
import { applyChange, displayOf, isEmptyPatch, patchNote, type FormValues, type NoteFile, type NotePatchBody } from '../../../entities/character-set'
import { ApiError } from '@madeleine/foundry/api'
import { Button, Cells, Head, NO_CELLS, useCells } from '@madeleine/foundry/ui'

// 카드 노트 하나 고치기 (이슈 #85 걸음 3, docs/plan/plan-character-set.md 11-4절): ligand 폼 칸 · 저장 · 겹침(409).
// 사람이 고친 칸만 들고 있다(edits) — 다시 읽어도 고친 칸은 남고, 고치지 않은 칸은 새로 읽은 값을 보인다. 저장하면 고친 칸만 보낸다.
// 열리면 곧 고치기다. 칸을 받는 동안과 못 받았을 때는 보기로 그리고 저장을 막는다 (shared/ui/cells.tsx)
// 겹침 규칙: 화면이 읽은 뒤 노트가 다른 곳(Obsidian 등)에서 바뀌었으면 서버가 409 → "다른 곳에서 고쳐짐 — 다시 읽기". 덮어쓰지 않는다
const TYPES: FieldType[] = ['text', 'textarea', 'select', 'radio-group', 'checkbox-group'] // 카드 폼 셋이 쓰는 칸 (CardEditors.tsx)

type Status =
  | { state: 'idle' }
  | { state: 'saving' }
  | { state: 'saved'; changed: number }
  | { state: 'same' }
  | { state: 'conflict'; message: string }
  | { state: 'reloading' }
  | { state: 'reloaded' }
  | { state: 'error'; message: string }

export type EditorProps = {
  name: string // 세트 이름
  title: string
  file: NoteFile | undefined
  original: FormValues
  nodes: (shown: FormValues) => LigandNode[]
  toPatch: (original: FormValues, edits: FormValues) => NotePatchBody
  extra?: (shown: FormValues, edit: (patch: FormValues) => void) => ReactNode
  refresh: () => Promise<void> // 세트를 다시 읽는다 (화면 상태는 그대로)
  onClose: () => void
}

export function NoteEditor({ name, title, file, original, nodes, toPatch, extra, refresh, onClose }: EditorProps) {
  const root = useRef<HTMLElement>(null)
  const { cells, failed } = useCells(TYPES)
  const [edits, setEdits] = useState<FormValues>({})
  const [status, setStatus] = useState<Status>({ state: 'idle' })
  const shown = displayOf(original, edits)
  const patch = toPatch(original, edits)
  const dirty = !isEmptyPatch(patch)
  const count = Object.keys(patch.fields).length + (patch.text !== undefined ? 1 : 0)
  const busy = status.state === 'saving' || status.state === 'reloading'

  const edit = (p: FormValues) => setEdits((e) => ({ ...e, ...p }))
  const onChange = (next: FormData) => {
    setEdits((e) => applyChange(original, e, next))
    if (status.state === 'saved' || status.state === 'same') setStatus({ state: 'idle' })
  }

  const save = async () => {
    if (!file || busy || stopAtRefused(root.current!)) return
    if (!dirty) {
      setStatus({ state: 'same' })
      return
    }
    setStatus({ state: 'saving' })
    try {
      const r = await patchNote(name, { path: file.path, base: { mtimeMs: file.mtimeMs, size: file.size }, ...patch })
      setEdits({})
      setStatus({ state: 'saved', changed: r.changed.length })
      await refresh()
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) setStatus({ state: 'conflict', message: err.message })
      else setStatus({ state: 'error', message: err instanceof ApiError ? err.message : String(err) })
    }
  }
  const reread = async () => {
    setStatus({ state: 'reloading' })
    try {
      await refresh()
      setStatus({ state: 'reloaded' })
    } catch (err) {
      setStatus({ state: 'error', message: String(err) })
    }
  }

  const message =
    status.state === 'saving'
      ? '저장하는 중…'
      : status.state === 'saved'
        ? `저장함 — 볼트 노트의 Frontmatter 칸 ${status.changed}개를 바꿈 (본문은 그대로)`
        : status.state === 'same'
          ? '바뀐 칸이 없다'
          : status.state === 'conflict'
            ? `다른 곳에서 고쳐짐 — 저장하지 않았다. 다시 읽은 뒤 저장한다 (내가 고친 칸 ${count}개는 남겨 둠)`
            : status.state === 'reloading'
              ? '다시 읽는 중…'
              : status.state === 'reloaded'
                ? `다시 읽음 — 내가 고친 칸 ${count}개는 남겨 둠. 저장하면 그 칸만 바뀐다`
                : status.state === 'error'
                  ? `저장 못 함 — ${status.message}`
                  : dirty
                    ? `고친 칸 ${count}개 — 저장하면 볼트 노트(${file?.path ?? '?'})의 Frontmatter에 들어간다`
                    : `고칠 노트: ${file?.path ?? '찾지 못함'}`

  return (
    <section ref={root} className="cs-edit" aria-label={`${title} 고치기`} data-status={status.state} data-dirty={dirty || undefined}>
      <Head
        actions={
          <>
            <Button label={dirty ? '고친 것 버리고 닫기' : '닫기'} disabled={busy} onClick={onClose} />
            <Button label={status.state === 'saving' ? '저장 중…' : '저장'} kind="primary" disabled={busy || !cells || !file || status.state === 'conflict'} onClick={save} />
          </>
        }
      >
        <h3>{title} 고치기</h3>
      </Head>
      {failed && (
        <p className="error" role="alert">
          {NO_CELLS}
        </p>
      )}
      <p className="cs-edit__status" role="status" aria-live="polite" data-state={status.state}>
        {status.state === 'conflict' && <strong className="cs-edit__flag">겹침</strong>}
        {status.state === 'error' && <strong className="cs-edit__flag">오류</strong>}
        {message}
        {status.state === 'conflict' && <Button label="다시 읽기" size="sm" onClick={reread} />}
      </p>
      <Cells cells={cells}>
        <LigandLayout nodes={nodes(shown)} value={shown} mode={cells ? 'edit' : 'view'} onChange={onChange} />
      </Cells>
      {cells && extra?.(shown, edit)}
      <p className="muted cs-edit__note">Frontmatter 칸만 바꾼다 — 노트의 본문 · 모르는 칸 · 주석 줄은 그대로. Obsidian에서 그사이 고쳤으면 덮어쓰지 않고 멈춘다.</p>
    </section>
  )
}

// 고치기 단추: 쓰기가 꺼진 사이트에서는 꺼진 채 까닭과 함께 (색이 아니라 글로)
export function EditButton({ label, write, onClick, id }: { label: string; write: { enabled: boolean; reason: string }; onClick: () => void; id: string }) {
  return (
    <span className="cs-edit-btn">
      <Button label={label} icon="pencil" disabled={!write.enabled} onClick={onClick} describedBy={write.enabled ? undefined : id} />
      {!write.enabled && (
        <span id={id} className="muted cs-edit-btn__why">
          고치기 꺼짐 — {write.reason}
        </span>
      )}
    </span>
  )
}
