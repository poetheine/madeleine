// 이 탭의 `/memo`가 마지막으로 보여 준 페르소나 (docs/plan/plan-memo-list.md 9절, 정할 것 20-(나)) — 바뀐 뒤 처음 열 때 한 줄로 알리려고.
// 세션 저장소, 값은 페르소나 id 하나뿐 (글은 싣지 않는다). 못 쓰는 문맥이면 알리지 않을 뿐 화면은 그대로
import { browserKey } from '@madeleine/browser-keys'

const KEY = browserKey('memo.seen')

type Area = () => Pick<Storage, 'getItem' | 'setItem'>
const session: Area = () => window.sessionStorage

// 지금과 다른 페르소나를 보여 준 적이 있으면 그 id, 아니면 null (처음 여는 탭 · 그대로)
export function seenOther(personaId: string, area: Area = session): string | null {
  try {
    const seen = area().getItem(KEY)
    return seen && seen !== personaId ? seen : null
  } catch {
    return null
  }
}

export function markSeen(personaId: string, area: Area = session) {
  try {
    area().setItem(KEY, personaId)
  } catch {
    // 다음에 알리지 못할 뿐
  }
}
