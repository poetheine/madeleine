import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router'
import { ScrollArea } from '@madeleine/foundry/ui'
import { findLabels, LabelChip, LabelChips, pickerNeeded, toggleLabel, toggleNone, type Label, type LabelFilter } from '@/entities/label'

// 레이블 거르기 줄 (docs/plan/plan-labels.md 8-3절): 키워드는 찾기 칸 아래, 링크는 머리 줄 아래 (두 화면이 같은 부품).
// 레이블마다 누름 단추(aria-pressed — 켜지면 ✓ + 테두리, 색만이 아님), 끝에 "레이블 없음"(켜면 다른 레이블이 꺼짐) · 켠 것이 있을 때만 "거르기 풀기" · "레이블 관리 ↗"(설정).
// 셈 글은 화면마다 이미 있는 글 줄(aria-live)이 함께 쓴다 — 줄이 하나 늘지 않게.
// 열둘까지 펼쳐 두고, 넘으면 누름 단추들 대신 "레이블 ▾" 고르기 상자 하나 (정한 것 6, 걸음 4)
export function LabelFilterRow({ labels, filter, onChange, manageTo }: { labels: Label[]; filter: LabelFilter; onChange: (f: LabelFilter) => void; manageTo: string }) {
  if (!labels.length)
    return (
      <p className="lf lf--empty">
        레이블로 거르려면 <Link to={manageTo}>설정에서 만든다 ↗</Link>
      </p>
    )
  const on = filter.none || filter.ids.length > 0
  return (
    <div className="lf" role="group" aria-label="레이블로 거르기">
      {pickerNeeded(labels.length) ? (
        <LabelPicker labels={labels} filter={filter} onChange={onChange} />
      ) : (
        <>
          <span className="lf__name" aria-hidden="true">
            레이블
          </span>
          {labels.map((l) => {
            const pressed = filter.ids.includes(l.id)
            return (
              <button key={l.id} type="button" className="lf__opt" aria-pressed={pressed} onClick={() => onChange(toggleLabel(filter, l.id))} title={l.description || undefined}>
                {pressed && (
                  <span className="lf__check" aria-hidden="true">
                    ✓
                  </span>
                )}
                <LabelChip label={l} title="" />
              </button>
            )
          })}
        </>
      )}
      <button type="button" className="lf__opt lf__opt--plain" aria-pressed={filter.none} onClick={() => onChange(toggleNone(filter))}>
        {filter.none && (
          <span className="lf__check" aria-hidden="true">
            ✓
          </span>
        )}
        레이블 없음
      </button>
      {on && (
        <button type="button" className="lf__clear" onClick={() => onChange({ ids: [], none: false })}>
          거르기 풀기
        </button>
      )}
      <Link className="lf__manage" to={manageTo}>
        레이블 관리 ↗
      </Link>
    </div>
  )
}

// 고르기 상자 (레이블이 열둘을 넘을 때): "레이블 ▾" 단추 → 아래에 찾기 칸 + 체크 목록. 고르는 즉시 거른다 (누름 단추와 같음 — 적용 단추 없음).
// 키: 단추 Enter · Space = 열기 (초점은 찾기 칸) · 찾기 칸 ↓ = 첫 칸 · 목록 ↓ ↑ = 칸 사이, 맨 위에서 ↑ = 찾기 칸 · Space = 켜고 끔 · Esc = 닫고 단추로.
// 상자 밖을 누르거나 Tab으로 상자를 떠나면 닫힌다. 켠 것의 이름은 셈 글이 읽는다 — 단추에는 켠 수만 (줄 높이가 늘 같게)
function LabelPicker({ labels, filter, onChange }: { labels: Label[]; filter: LabelFilter; onChange: (f: LabelFilter) => void }) {
  const id = useId().replace(/:/g, '')
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const root = useRef<HTMLSpanElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const found = findLabels(labels, q)
  const count = filter.ids.length

  useEffect(() => {
    if (!open) return
    input.current?.focus()
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  const close = () => {
    setOpen(false)
    button.current?.focus()
  }
  const boxes = () => [...(root.current?.querySelectorAll<HTMLInputElement>('.lp__list input[type="checkbox"]') ?? [])]
  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation() // 옆 칸 · 목록의 Esc로 번지지 않게
      close()
      return
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const all = boxes()
    if (!all.length) return
    e.preventDefault()
    const at = all.indexOf(document.activeElement as HTMLInputElement)
    if (at < 0) {
      if (e.key === 'ArrowDown') all[0].focus()
      return
    }
    const next = at + (e.key === 'ArrowDown' ? 1 : -1)
    if (next < 0) input.current?.focus()
    else all[Math.min(next, all.length - 1)].focus()
  }

  return (
    <span
      ref={root}
      className="lp"
      onBlur={(e) => {
        if (open && !root.current?.contains(e.relatedTarget as Node | null) && e.relatedTarget !== null) setOpen(false)
      }}
    >
      <button
        ref={button}
        type="button"
        className="lf__opt lp__btn"
        aria-expanded={open}
        aria-controls={open ? `${id}-panel` : undefined}
        data-on={count > 0 || undefined}
        onClick={() => {
          setOpen((o) => !o)
          setQ('')
        }}
      >
        {count > 0 && (
          <span className="lf__check" aria-hidden="true">
            ✓
          </span>
        )}
        레이블{count > 0 ? ` ${count}` : ''} <span aria-hidden="true">▾</span>
        {count > 0 && <span className="sr-only">개 켬</span>}
      </button>
      {open && (
        <div id={`${id}-panel`} className="lp__panel" role="group" aria-label="레이블 고르기" onKeyDown={onKey}>
          <input
            ref={input}
            className="lp__find"
            type="search"
            autoComplete="off"
            spellCheck={false}
            placeholder="레이블 찾기"
            aria-label="레이블 찾기"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {found.length ? (
            <ScrollArea className="lp__scroll">
              <ul className="lp__list">
                {found.map((l) => (
                  <li key={l.id}>
                    <label className="lp__item" title={l.description || undefined}>
                      <input type="checkbox" checked={filter.ids.includes(l.id)} onChange={() => onChange(toggleLabel(filter, l.id))} />
                      <LabelChip label={l} title="" />
                    </label>
                  </li>
                ))}
              </ul>
            </ScrollArea>
          ) : (
            <p className="lp__none">맞는 레이블이 없다</p>
          )}
          <p className="sr-only" aria-live="polite">
            {q.trim() ? `레이블 ${found.length}개` : ''}
          </p>
        </div>
      )}
    </span>
  )
}

// 옆 칸 보기의 레이블 줄 (8-2절): 칸 이름 "레이블" + 칩(모두). 고치는 중인데 레이블이 0개면 설정으로 가는 한 줄. 키워드 · 링크 옆 칸이 함께 쓴다
export function LabelCellLine({ editing, labels, settingsTo, className }: { editing: boolean; labels: Label[]; settingsTo: string; className?: string }) {
  return (
    <p className={`kb-labels${className ? ` ${className}` : ''}`} data-part="labels">
      <span className="kb-labels__k">레이블</span>
      {editing ? (
        <Link to={settingsTo}>설정에서 레이블을 만든다 ↗</Link>
      ) : labels.length ? (
        <LabelChips labels={labels} max={99} named />
      ) : (
        <span className="muted">없음</span>
      )}
    </p>
  )
}
