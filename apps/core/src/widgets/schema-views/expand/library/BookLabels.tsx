import { useRef, useState, type KeyboardEvent } from 'react'
import { createLabel, findLabels, LABEL_IDS_MAX, LabelChip, nameProblem, normalizeName, restoreLabel, trashedIn, type Label } from '@/entities/label'
import { labelsInOrder } from './rows'

// 책의 고치기 안의 책 레이블 칸 (이슈 #211, docs/plan/plan-bookshelf.md 15-3절): 이름을 치면 있는 것이 걸러지고, 없는 이름이면 그 자리에서 만든다.
// 만든 레이블은 바로 저장된다 — 책의 고치기를 취소해도 남는다. 책에 붙는 것은 책을 저장할 때다.
// 첫 레이블이 꽂을 선반이라(16절) 둘 이상 고르면 선반을 고르는 칸이 나온다. 고른 것이 맨 앞으로 가고 나머지의 차례는 그대로다.
// 키: 이름 칸 Enter = 그 이름의 레이블을 고르거나 만들기 · ↓ = 첫 상자 · Esc = 친 이름 지우기. 상자 ↓ ↑ = 상자 사이, 맨 위에서 ↑ = 이름 칸

type Props = {
  value: readonly string[] // 고른 번호, 붙인 차례대로. 휴지통에 있는 레이블의 번호도 들 수 있다 (보이지 않지만 지우지 않는다)
  labels: Label[] // 살아 있는 책 레이블, 설정의 차례
  onChange: (next: string[]) => void
  onAdded: (label: Label) => void // 새로 생겼거나 되살린 레이블
}

type Trashed = { id: number; name: string }

export function BookLabels(props: Props) {
  const { value, labels, onChange } = props
  const latest = useRef(props) // 만드는 사이에 고친 다른 칸을 옛 값으로 덮지 않게
  latest.current = props
  const root = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState('')
  const [error, setError] = useState('')
  const [trashed, setTrashed] = useState<Trashed | null>(null) // 휴지통에 같은 이름이 있다
  const name = q.trim()
  const same = name ? labels.find((l) => normalizeName(l.name) === normalizeName(name)) : undefined
  const found = findLabels(labels, q)
  const worn = labelsInOrder(value.map(Number), labels)
  const full = value.length >= LABEL_IDS_MAX
  const problem = name && !same ? nameProblem(name, null, labels) : null

  const type = (next: string) => {
    setQ(next)
    setSaid('')
    setError('')
    setTrashed(null)
  }
  const toggle = (l: Label) => {
    const id = String(l.id)
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id])
  }
  // 만들거나 되살린 것을 이 책에 고른다
  const add = async (job: () => Promise<Label>, did: string) => {
    if (busy || full) return
    setBusy(true)
    setError('')
    try {
      const l = await job()
      const now = latest.current
      now.onAdded(l)
      now.onChange([...now.value.filter((v) => v !== String(l.id)), String(l.id)])
      type('')
      setSaid(`「${l.name}」 레이블을 ${did} 골랐다. 책은 저장해야 바뀐다`)
      input.current?.focus() // 누른 단추가 사라진다
    } catch (e) {
      const id = trashedIn(e)
      if (id !== null) setTrashed({ id, name })
      else setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  const make = () => add(() => createLabel({ name, scope: 'books' }), '만들어')
  const revive = ({ id }: Trashed) => add(() => restoreLabel(id), '되살려')

  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.nativeEvent.isComposing) return
    const typing = e.target === input.current
    if (typing && e.key === 'Enter') {
      e.preventDefault()
      if (!name) return
      if (same) {
        if (!value.includes(String(same.id)) && !full) toggle(same)
        type('')
      } else if (trashed) void revive(trashed)
      else if (!problem) void make()
      return
    }
    if (typing && e.key === 'Escape' && q) {
      e.preventDefault()
      e.stopPropagation() // 첫 Esc는 친 이름만 지운다. 비었으면 옆 칸의 Esc 그대로
      type('')
      return
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const boxes = [...root.current!.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
    const at = boxes.indexOf(e.target as HTMLInputElement)
    if ((at < 0 && !typing) || !boxes.length) return
    e.preventDefault()
    const next = at + (e.key === 'ArrowDown' ? 1 : -1)
    if (next < 0) input.current?.focus()
    else boxes[Math.min(next, boxes.length - 1)].focus()
  }

  return (
    <div ref={root} className="bl" role="group" aria-label="책 레이블" onKeyDown={onKey}>
      <input ref={input} className="bl__name" type="text" autoComplete="off" spellCheck={false} placeholder="이름으로 찾거나 새로 만들기" aria-label="책 레이블 찾거나 새로 만들기" value={q} onChange={(e) => type(e.target.value)} />
      {found.length > 0 && (
        <ul className="bl__list" role="list">
          {found.map((l) => {
            const on = value.includes(String(l.id))
            return (
              <li key={l.id}>
                <label className="bl__item" title={l.description || undefined}>
                  <input type="checkbox" checked={on} disabled={full && !on} onChange={() => toggle(l)} />
                  <LabelChip label={l} title="" />
                </label>
              </li>
            )
          })}
        </ul>
      )}
      {worn.length > 1 && (
        <label className="bl__shelf">
          꽂을 선반
          <select value={worn[0].id} onChange={(e) => onChange([e.target.value, ...value.filter((v) => v !== e.target.value)])}>
            {labels.map((l) => worn.includes(l) && <option key={l.id} value={l.id} children={l.name} />)}
          </select>
        </label>
      )}
      {name && !same && !problem && (
        <p className="bl__make">
          {trashed && <span>휴지통에 같은 이름의 책 레이블이 있다. </span>}
          <button type="button" className="btn" data-size="sm" disabled={full || busy} onClick={() => void (trashed ? revive(trashed) : make())}>
            「{name}」 {trashed ? '되살리기' : '만들기'}
          </button>
        </p>
      )}
      {full && <p className="bl__note">책 한 권에 레이블은 {LABEL_IDS_MAX}개까지다. 하나를 풀면 더 붙일 수 있다.</p>}
      {(problem || error) && (
        <p className="bl__note error" role="alert">
          {problem || error}
        </p>
      )}
      <p className="bl__note" role="status">
        {said}
      </p>
    </div>
  )
}
