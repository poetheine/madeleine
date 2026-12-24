import type { Situation } from '../model/situations'
import './situation.css'

// 상황의 표시: 테두리 네모 배지와 이름. 레이블(색 있는 알약)과 색이 아니라 꼴로 가른다 (docs/spec/spec-situations.md 5-5절)
export const SituationBadge = ({ of }: { of: Pick<Situation, 'badge'> }) => (
  <span className="sit-badge" aria-hidden="true">
    {of.badge}
  </span>
)

const MAX = 2
// 줄 안의 표시: 둘까지와 "+N". 화면 읽기에는 모든 이름을 글로
export function HeldMarks({ of }: { of: readonly Situation[] }) {
  if (!of.length) return null
  const rest = of.slice(MAX)
  return (
    <span className="sit-marks">
      <span className="sr-only">담긴 상황 </span>
      {of.slice(0, MAX).map((s) => (
        <span key={s.id} className="sit-held" title={s.label}>
          <SituationBadge of={s} />
          <span className="sit-held__name">{s.label}</span>
        </span>
      ))}
      {rest.length > 0 && (
        <>
          <span className="sit-held" title={rest.map((s) => s.label).join(' · ')} aria-hidden="true">
            +{rest.length}
          </span>
          <span className="sr-only">{rest.map((s) => s.label).join(', ')}</span>
        </>
      )}
    </span>
  )
}
