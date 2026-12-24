import { useMemo, useState } from 'react'
import { usePersona } from '@madeleine/foundry/persona'
import { useOpenSituations, useSituations, type Situation } from './situations'

// 저장할 때 담을 상황 (docs/spec/spec-situations.md 4-2절): 상황 안에서는 지금 상황이 켜진 채, 밖에서는 모두 꺼진 채 시작한다. 저장 전에 켜고 끈다.
// 쓰는 중인 상황만 — 그사이 치워 둔 것은 고른 것에서도 빠진다. 새 링크 폼 · 새 키워드 · 친 주소(widgets/link-offer)가 함께 쓴다
export type Into = {
  situations: readonly Situation[] // 고를 수 있는 것. 비었으면 아무것도 그리지 않는다
  here: string | null // 지금 상황
  ids: readonly string[] // 켠 것
  flip: (id: string) => void
  set: (ids: readonly string[] | null) => void // null = 처음대로
  namesOf: (ids: readonly string[]) => string // 「봄」 · 「가을」
  reload: () => void
}
export function useInto(): Into {
  const persona = usePersona()
  const situations = useOpenSituations()
  const { reload } = useSituations()
  const here = persona?.situation ? persona.id : null // 메모 입력부는 페르소나 목록이 없는 자리에도 선다
  const [got, setGot] = useState<{ here: string | null; ids: readonly string[] | null }>({ here, ids: null })
  const picked = got.here === here ? got.ids : null // 다른 상황으로 옮겼으면 처음대로
  return useMemo(() => {
    const want = picked ?? (here === null ? [] : [here])
    const ids = situations.filter((s) => want.includes(s.id)).map((s) => s.id)
    const set = (next: readonly string[] | null) => setGot({ here, ids: next })
    return {
      situations,
      here,
      ids,
      set,
      flip: (id) => set(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]),
      namesOf: (of) => situations.flatMap((s) => (of.includes(s.id) ? `「${s.label}」` : [])).join(' · '),
      reload,
    }
  }, [picked, here, situations, reload])
}
