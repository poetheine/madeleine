import type { KeyboardEvent } from 'react'
import type { Scene } from '../../../entities/character-set'

// 연표 띠 (시안 ui/Timeline.tsx): 장면을 고르는 줄. ← → 로 앞뒤 장면, Home · End로 처음 · 끝.
// 고른 장면 하나만 Tab에 걸린다 (단추마다 Tab을 쓰지 않게). 끌기로만 옮기는 동작은 두지 않는다
export function Timeline({ scenes, order, onPick, placeName }: { scenes: Scene[]; order: number; onPick: (o: number) => void; placeName: (id: string) => string }) {
  const move = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = scenes.findIndex((s) => s.order === order)
    let next = -1
    if (e.key === 'ArrowRight') next = Math.min(scenes.length - 1, i + 1)
    else if (e.key === 'ArrowLeft') next = Math.max(0, i - 1)
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = scenes.length - 1
    if (next < 0) return
    e.preventDefault()
    const bar = e.currentTarget // 합성 사건의 currentTarget은 다음 그림 전에 비므로 먼저 잡아 둔다
    const to = scenes[next].order
    onPick(to)
    requestAnimationFrame(() => bar.querySelector<HTMLButtonElement>(`button[data-order='${to}']`)?.focus())
  }
  return (
    <div className="cs-timeline" role="toolbar" aria-label="장면 연표 (← → 로 옮김, Home · End로 처음 · 끝)" onKeyDown={move}>
      {scenes.map((s) => {
        const on = s.order === order
        return (
          <button key={s.id} type="button" className="cs-timeline__scene" data-order={s.order} aria-pressed={on} tabIndex={on ? 0 : -1} onClick={() => onPick(s.order)}>
            <span className="cs-timeline__no">{s.order}</span>
            <span className="cs-timeline__title">{s.title}</span>
            <span className="cs-timeline__when">
              {[s.when, s.place ? placeName(s.place) : ''].filter(Boolean).join(' · ')}
            </span>
          </button>
        )
      })}
    </div>
  )
}
