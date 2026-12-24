import type { Situation } from '../model/situations'
import { SituationBadge } from './HeldMarks'
import './situation.css'

// 상황마다 켜고 끄는 칸 하나: 옆 칸의 "담긴 상황"과 저장할 때의 "담을 상황"이 함께 쓴다. 쓰는 중인 상황이 없으면 그리지 않는다
type Props = {
  legend: string
  of: readonly Situation[]
  has: (id: string) => boolean
  noteOf?: (id: string) => string // 이름 뒤의 작은 글
  onFlip: (s: Situation, on: boolean) => void
}
export function SituationChecks({ legend, of, has, noteOf, onFlip }: Props) {
  if (!of.length) return null
  return (
    <fieldset className="sit-checks">
      <legend>{legend}</legend>
      {of.map((s) => {
        const note = noteOf?.(s.id)
        return (
          <label key={s.id}>
            <input type="checkbox" checked={has(s.id)} onChange={(e) => onFlip(s, e.target.checked)} /> <SituationBadge of={s} /> {s.label}
            {note && <small> {note}</small>}
          </label>
        )
      })}
    </fieldset>
  )
}
