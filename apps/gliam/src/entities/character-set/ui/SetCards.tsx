import { Link } from 'react-router'
import type { SetSummary } from '../model/types'
import './set-cards.css'

const countsText = (s: SetSummary) =>
  s.counts ? `인물 ${s.counts.characters} · 장소 ${s.counts.places} · 장면 ${s.counts.scenes} · 사실 ${s.counts.facts} · 자료 ${s.counts.sources}` : ''

// 세트 카드의 목록. 원고 자리와 겹친 세트 · 폴더가 없는 세트는 까닭 한 줄과 함께 (누를 수 없음). note = 카드마다 더할 한 줄
export function SetCards({ sets, label, hrefOf, note }: { sets: SetSummary[]; label: string; hrefOf: (name: string) => string; note?: (s: SetSummary) => string }) {
  return (
    <ul className="set-list" aria-label={label}>
      {sets.map((s) => {
        const more = note?.(s)
        return (
          <li key={s.name}>
            {s.status === 'ready' ? (
              <Link to={hrefOf(s.name)} className="set-card" data-status={s.status}>
                <span className="set-card__title">{s.title}</span>
                <span className="set-card__meta">{countsText(s)}</span>
                {more && <span className="set-card__meta">{more}</span>}
              </Link>
            ) : (
              <div className="set-card" data-status={s.status}>
                <span className="set-card__title">{s.title}</span>
                <span className="set-card__reason">
                  {s.status === 'refused' ? '막힘' : '없음'} — {s.reason}
                </span>
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
