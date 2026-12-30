import type { ReactNode } from 'react'
import './legend.css'

// 범례 (이슈 #211): 화면에 쓴 작은 표시의 뜻을 한 줄로 한 번만. mark = 그 화면이 쓰는 표시 그대로(화면 읽기에는 숨긴다), text = 그 뜻.
// 색만 다른 표시는 넣지 않는다 — 모양으로도 갈려야 한다. 화면에 없는 표시는 부르는 쪽이 뺀다. 남은 것이 없으면 아무것도 그리지 않는다
export type LegendItem = { key: string; mark: ReactNode; text: string }

export function Legend({ label, items }: { label: string; items: readonly LegendItem[] }) {
  if (!items.length) return null
  return (
    <ul className="legend" role="list" aria-label={label}>
      {items.map(({ key, mark, text }) => (
        <li key={key} className="legend__item">
          <span className="legend__mark" aria-hidden="true">
            {mark}
          </span>
          {text}
        </li>
      ))}
    </ul>
  )
}
