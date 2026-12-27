import { browserKey } from '@madeleine/browser-keys'
import { useEffect, useState } from 'react'

// 페르소나 — 링크를 누른 세션을 따른다 (docs/spec/spec-vitepress-react-host.md 6-3, 정할 것 5).
// NeuroLens의 두 겹(packages/foundry/src/shared/persona/tab.ts)과 같은 열쇠 · 같은 규칙을 작게 다시 쓴다 (앱 코드를 부르지 않는다):
// - 탭의 값: sessionStorage madeleine.persona.tab (탭마다 따로)
// - 새 탭의 씨앗: localStorage madeleine.persona.current (탭의 값이 바뀔 때만 적는다)
// 문서 쪽이 아는 것은 페르소나 id 하나뿐 — 이름 · 색 · 활동은 앱 코드 안에 있다 (정할 것 8, 나중).
// 읽는 차례: 주소의 ?persona=<id> → 탭의 값 → 씨앗. 주소가 가리키면 주소가 이긴다 (탭 · 씨앗에 적음 — 앱의 choosePersona).
// 물려받은 값(씨앗)은 읽는 순간 이 탭에 고정한다 (앱의 pinTab). 미리 그리기(SSR) 중에는 저장소를 읽지 않는다 — 효과 안에서만.

const TAB_KEY = browserKey('persona.tab')
const LAST_KEY = browserKey('persona.current')
const QUERY = 'persona'

type Area = () => Pick<Storage, 'getItem' | 'setItem'>
const session: Area = () => window.sessionStorage
const local: Area = () => window.localStorage

// 페르소나 id의 꼴 — 이 밖의 글은 무시한다 (주소에서 오는 값이라)
const ID = /^[a-z0-9][a-z0-9-]{0,39}$/

function read(area: Area, key: string): string | null {
  try {
    const v = area().getItem(key)
    return v && ID.test(v) ? v : null
  } catch {
    return null
  }
}

function write(area: Area, key: string, id: string) {
  try {
    area().setItem(key, id)
  } catch {
    // 기억 못 해도 화면은 그대로
  }
}

// 앱의 choosePersona: 탭의 값이 그대로면 아무것도 적지 않는다
function choose(id: string) {
  if (read(session, TAB_KEY) === id) return
  write(session, TAB_KEY, id)
  write(local, LAST_KEY, id)
}

// 앱의 pinTab: 탭에 값이 없을 때만 적는다. 씨앗은 건드리지 않는다
function pin(id: string) {
  if (read(session, TAB_KEY) === null) write(session, TAB_KEY, id)
}

export function resolvePersona(search: string): string | null {
  const asked = new URLSearchParams(search).get(QUERY)
  if (asked && ID.test(asked)) {
    choose(asked)
    return asked
  }
  const id = read(session, TAB_KEY) ?? read(local, LAST_KEY)
  if (id) pin(id)
  return id
}

// 헤더에 적는 글. 사용자가 만든 페르소나는 이름을 물어보지 않고 "내 페르소나"로만 (docs/security/security-persona-create.md PC19).
// 꼴은 앱의 schemas/my-persona-schema.ts MY_PERSONA_ID와 같다 (my-persona-data.test.ts가 견준다)
export const MINE = /^p-[a-z0-9]{8}$/
export const personaText = (id: string | null) => (id === null ? '페르소나 없음' : MINE.test(id) ? '내 페르소나' : `페르소나 ${id}`)

// 지금 탭의 페르소나 id. 미리 그리기와 첫 그림은 null(표지 없음) — 효과가 돈 뒤 채운다 (수화 어긋남 없게)
export function useTabPersona(search: string): string | null {
  const [id, setId] = useState<string | null>(null)
  useEffect(() => {
    setId(resolvePersona(search))
  }, [search])
  return id
}
