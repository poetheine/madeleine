// 여러 부품이 함께 보는 읽기 하나 (이슈 #111 걸음 3, docs/plan/plan-command-center.md 3-2절). 몇이 보든 시계는 하나다.
// 보는 부품이 있고 창이 보이는 동안만 되풀이한다. 가려지면 쉬고, 돌아오면 바로 한 번 읽는다

// read가 받는 fresh = 이 읽기의 답을 아직 써도 되나 (그사이 가려졌거나 · 아무도 안 보거나 · 새로 읽기 시작했으면 거짓). 답 = 읽었나
export function watched(read: (fresh: () => boolean) => Promise<boolean>, wait: (failures: number) => number, onLeft?: () => void) {
  const heard = new Set<() => void>()
  let turn = 0
  let timer = 0

  const start = () => {
    window.clearTimeout(timer)
    const mine = ++turn
    const fresh = () => mine === turn
    let failures = 0
    const tick = async () => {
      const ok = await read(fresh)
      if (!fresh()) return
      failures = ok ? 0 : failures + 1
      timer = window.setTimeout(tick, wait(failures))
    }
    if (heard.size && document.visibilityState !== 'hidden') void tick()
  }

  return {
    // useSyncExternalStore의 subscribe
    watch(f: () => void) {
      heard.add(f)
      if (heard.size === 1) {
        document.addEventListener('visibilitychange', start)
        start()
      }
      return () => {
        heard.delete(f)
        if (heard.size) return
        document.removeEventListener('visibilitychange', start)
        start() // 보는 부품이 없으니 멈추기만 한다
        onLeft?.()
      }
    },
    again: start,
    tell: () => heard.forEach((f) => f()),
  }
}

// 이 부품은 보지 않는다
export const unwatched = () => () => undefined
