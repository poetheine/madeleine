import { LIST_MODES } from '@schemas/page-schema'
import { Button } from '@madeleine/foundry/ui'
import type { PageModes } from './modes'
import './view-buttons.css'

// 보기 단추: 페이지 이름 바로 옆 (docs/plan/plan-view-switch.md 2절). 보기가 하나뿐인 페이지에는 단추도 빈자리도 없다
export function ViewButtons({ modes, mode, pick }: PageModes) {
  if (modes.length < 2) return null
  return (
    <div className="view-buttons" role="group" aria-label="보기">
      {modes.map((m) => (
        <Button key={m} label={LIST_MODES[m].label} size="sm" pressed={m === mode} data-mode={m} onClick={(e) => pick(m, e.currentTarget)} />
      ))}
    </div>
  )
}
