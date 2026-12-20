import { CHIP_MAX, splitChips, type Label } from '../model/types'
import './label.css'

// 칩 하나: 점 + 이름 (docs/plan/plan-labels.md 8-1절). 색은 --label-<색>-* 토큰. 이름이 늘 보여 색만으로 뜻을 전하지 않는다
export function LabelChip({ label, title }: { label: Pick<Label, 'name' | 'color' | 'description'>; title?: string }) {
  return (
    <span className="lc" data-color={label.color} title={title ?? (label.description || undefined)}>
      <span className="lc__dot" aria-hidden="true" />
      {label.name}
    </span>
  )
}

// 줄 안의 칩 묶음: 둘까지 보이고 나머지는 "+N" (손을 올리면 남은 이름 — 화면 읽기에는 모든 이름을 글로)
// named = 바로 앞에 "레이블" 글이 이미 보이는 자리 (옆 칸 보기) — 화면 읽기 머리말을 겹쳐 읽지 않게
export function LabelChips({ labels, max = CHIP_MAX, named = false }: { labels: Label[]; max?: number; named?: boolean }) {
  if (!labels.length) return null
  const { shown, rest } = splitChips(labels, max)
  return (
    <span className="lc-row" data-names={labels.map((l) => l.name).join(', ')}>
      {!named && <span className="sr-only">레이블 </span>}
      {shown.map((l) => (
        <LabelChip key={l.id} label={l} />
      ))}
      {rest.length > 0 && (
        <>
          <span className="lc lc--more" title={rest.map((l) => l.name).join(' · ')} aria-hidden="true">
            +{rest.length}
          </span>
          <span className="sr-only">{rest.map((l) => l.name).join(', ')}</span>
        </>
      )}
    </span>
  )
}
