// 홈이 저절로 바뀔 때 읽던 자리를 지킨다 (docs/spec/spec-home-live.md 5-4 · 13절): 바뀌기 전에 보이던 카드가 바뀐 뒤에도 창의 같은 높이에 있게 굴린다. 카드마다 달리 밀렸으면 가장 넓게 보이던 쪽을 따른다.
// 맨 위에서는 굴리지 않는다 — 새 카드와 알리는 글이 위로 밀려나지 않게
export type Spot = { cards: [id: string, top: number, area: number][]; focused: Element | null; card: string | undefined } // card = 초점이 있던 카드

const cardsIn = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('[data-card]')]

export function readingSpot(root: HTMLElement): Spot {
  const top = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0 // 붙어 있는 머리의 아래 (shell.css)
  const cards = cardsIn(root).flatMap((el): Spot['cards'] => {
    const r = el.getBoundingClientRect()
    const high = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, top)
    return high > 0 ? [[el.dataset.card!, r.top, high * r.width]] : []
  })
  const focused = root.contains(document.activeElement) ? document.activeElement : null
  return { cards, focused, card: focused?.closest<HTMLElement>('[data-card]')?.dataset.card }
}

export function holdSpot(root: HTMLElement, spot: Spot) {
  if (window.scrollY <= 0) return
  const now = new Map(cardsIn(root).map((el) => [el.dataset.card!, el]))
  const moves = new Map<number, number>() // 밀린 크기 → 그만큼 밀린 카드들의 넓이
  for (const [id, top, area] of spot.cards) {
    const el = now.get(id)
    if (!el) continue
    const moved = Math.round(el.getBoundingClientRect().top - top)
    moves.set(moved, (moves.get(moved) ?? 0) + area)
  }
  const [moved] = [...moves].sort((a, b) => b[1] - a[1])[0] ?? [0]
  if (moved) window.scrollBy({ top: moved, behavior: 'instant' })
}
