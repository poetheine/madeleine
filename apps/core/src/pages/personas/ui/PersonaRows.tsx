import { Icon } from '@madeleine/icons'
import { useState, type DragEvent, type KeyboardEvent } from 'react'
import { personaName, type PersonaChoice, type PersonaDef } from '@madeleine/foundry/persona'

// 왼쪽 목록: 켬 · 순서 · 기본. 이름을 누르면 상세가 열린다
// 순서: 끌어 옮기기. 마우스 없이도 되게 손잡이에 초점을 두고 ↑ · ↓ 키로 옮긴다
type Props = {
  rows: PersonaChoice[]
  shownId: string
  currentId: string
  topName: string // 기본을 정하지 않았을 때 열릴 것 = 메뉴 맨 위
  editing: ReadonlySet<string> // 고치다 만 것이 있는 페르소나
  keep: (id: string, el: HTMLElement | null) => void // 이름 단추 — 초점을 되돌릴 자리
  onMove: (from: number, to: number) => void
  onToggle: (id: string) => void
  onDefault: (id: string | null) => void // null = 정하지 않음
  onShow: (id: string) => void
}

export const PersonaBadge = ({ of }: { of: Pick<PersonaDef, 'accent' | 'badge'> }) => (
  <span className="side-title__badge side-title__badge--persona" style={{ background: of.accent }} aria-hidden>
    {of.badge}
  </span>
)

export function PersonaRows({ rows, shownId, currentId, topName, editing, keep, onMove, onToggle, onDefault, onShow }: Props) {
  const [dragFrom, setDragFrom] = useState<number | null>(null)
  const [dragOver, setDragOver] = useState<number | null>(null)

  const onDragStart = (i: number) => (e: DragEvent) => {
    setDragFrom(i)
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', String(i))
  }
  const onDragOver = (i: number) => (e: DragEvent) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    if (dragOver !== i) setDragOver(i)
  }
  const onDrop = (i: number) => (e: DragEvent) => {
    e.preventDefault()
    const from = dragFrom ?? Number(e.dataTransfer.getData('text/plain'))
    if (Number.isInteger(from)) onMove(from, i)
    setDragFrom(null)
    setDragOver(null)
  }
  const onHandleKey = (i: number) => (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    e.preventDefault()
    const to = e.key === 'ArrowUp' ? i - 1 : i + 1
    onMove(i, to)
    // 옮긴 자리의 손잡이로 초점을 따라간다
    requestAnimationFrame(() => document.querySelectorAll<HTMLButtonElement>('.persona-admin__handle')[Math.max(0, Math.min(rows.length - 1, to))]?.focus())
  }

  const unset = !rows.some((r) => r.isDefault)
  return (
    <>
      <div className="persona-admin__head" aria-hidden>
        <span>메뉴에 보임</span>
        <span>기본</span>
      </div>
      <label className={`persona-admin__default persona-admin__unset${unset ? ' is-default' : ''}`}>
        <span>메뉴 맨 위 (정하지 않음){unset && ` — 지금은 ${topName}`}</span>
        <input type="radio" name="default-persona" checked={unset} onChange={() => onDefault(null)} />
      </label>
      <ol className="persona-admin" onDragEnd={() => (setDragFrom(null), setDragOver(null))}>
        {rows.map((r, i) => {
          const p = r.persona
          const defaultText = r.isDefault ? '기본' : '기본으로'
          return (
            <li
              key={p.id}
              className={[
                'persona-admin__row',
                r.enabled ? '' : 'is-off',
                p.id === shownId ? 'is-shown' : '',
                dragFrom === i ? 'is-dragging' : '',
                dragOver === i && dragFrom !== null && dragFrom !== i ? (dragFrom < i ? 'is-drop-after' : 'is-drop-before') : '',
              ]
                .filter(Boolean)
                .join(' ')}
              draggable
              onDragStart={onDragStart(i)}
              onDragOver={onDragOver(i)}
              onDrop={onDrop(i)}
            >
              <button type="button" className="persona-admin__handle" aria-label={`${personaName(p)} 순서 옮기기 (${i + 1}번째, ↑ · ↓ 키)`} title="끌어 옮기기 · ↑ ↓ 키" onKeyDown={onHandleKey(i)}>
                <Icon name="grip" />
              </button>
              <label className="persona-admin__check" title="배지 메뉴에 보임">
                <input type="checkbox" checked={r.enabled} onChange={() => onToggle(p.id)} aria-label={`${personaName(p)} 메뉴에 보임`} />
              </label>
              <button type="button" className="persona-admin__name" aria-current={p.id === shownId || undefined} title={p.id === shownId ? '한 번 더 누르면 상세로 간다' : undefined} ref={(el) => keep(p.id, el)} onClick={() => onShow(p.id)}>
                <PersonaBadge of={p} />
                <span className="persona-admin__words">
                  <strong>{personaName(p)}</strong>
                  {p.id === currentId && <> <span className="side-title__note">지금</span></>}
                  {editing.has(p.id) && <> <span className="side-title__note">고치는 중</span></>}
                </span>
              </button>
              <label className={`persona-admin__default${r.isDefault ? ' is-default' : ''}`} title="처음 들어올 때 열리는 페르소나">
                <span>{defaultText}</span>
                <input type="radio" name="default-persona" checked={r.isDefault} disabled={!r.enabled} onChange={() => onDefault(p.id)} aria-label={`${personaName(p)} ${defaultText}`} />
              </label>
            </li>
          )
        })}
      </ol>
    </>
  )
}
