// "지금 페르소나"의 두 겹 (docs/plan/plan-memo-list.md 4-2절) — 저장소만 다루는 함수. 화면 쪽은 current.ts.
// - 탭의 값: 세션 저장소 madeleine.persona.tab — 탭마다 따로, 탭을 닫으면 사라진다
// - 마지막에 고른 값: localStorage madeleine.persona.current — 새 탭의 씨앗. 탭의 값이 바뀔 때만 적는다
//   (그릴 때마다 적으면 오래된 탭을 새로 고치기만 해도 방금 다른 탭에서 고른 값을 덮는다 — 4-3절)
// 값은 페르소나 id 하나뿐. 저장소를 못 쓰는 문맥(사생활 보호 모드 등)에서는 "값 없음"과 같다
import { browserKey } from '@madeleine/browser-keys'

export const TAB_KEY = browserKey('persona.tab')
export const LAST_KEY = browserKey('persona.current')

// 저장소를 부르는 것부터 던질 수 있어(막힌 문맥) 함수로 받는다
export type Area = () => Pick<Storage, 'getItem' | 'setItem'>

function read(area: Area, key: string): string | null {
  try {
    return area().getItem(key) || null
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

// 이 탭에서 마지막에 본 홈의 모습 — "<페르소나 id>:<open | focus>" 하나. 새로 고쳐도 펼친 것은 펼친 채, 접은 것은 접은 채로. 규칙은 focus.ts
// 앞의 열쇠(home.open)는 펼친 id만 적어 접은 것과 적은 적 없는 것을 가르지 못했다 → 새 이름. 옛 값은 읽지 않는다
export const VIEW_KEY = browserKey('home.view')
export type HomeLook = 'open' | 'focus'
export type ViewArea = () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

// null = 적은 것이 없거나 다른 페르소나의 것 → 시작하는 규칙대로
export function readHomeView(tab: ViewArea, id: string): HomeLook | null {
  const value = read(tab, VIEW_KEY)
  return value === `${id}:open` ? 'open' : value === `${id}:focus` ? 'focus' : null
}

export const keepHomeView = (tab: ViewArea, id: string, look: HomeLook) => write(tab, VIEW_KEY, `${id}:${look}`)

// `/`로 들어왔다
export function forgetHomeView(tab: ViewArea) {
  try {
    tab().removeItem(VIEW_KEY)
  } catch {
    // 기억 못 해도 화면은 그대로
  }
}

// 읽는 차례:탭의 값 → 마지막에 고른 값. (주소는 이보다 앞 — usePersona, 둘 다 없거나 모르는 id면 기본 페르소나 — currentPersona)
export function readPersonaId(tab: Area, last: Area): string | null {
  return read(tab, TAB_KEY) ?? read(last, LAST_KEY)
}

// 물려받은 값을 이 탭에 고정한다 — 다른 탭이 나중에 바꿔도 이 탭은 따라가지 않게. 마지막에 고른 값은 건드리지 않는다
export function pinTab(tab: Area, id: string) {
  if (read(tab, TAB_KEY) === null) write(tab, TAB_KEY, id)
}

// 이 탭에서 페르소나를 골랐다 (페르소나 화면에 들어감). 탭의 값이 그대로면 아무것도 적지 않는다
export function choosePersona(tab: Area, last: Area, id: string) {
  if (read(tab, TAB_KEY) === id && read(tab, SITUATION_TAB_KEY) === null) return
  write(tab, TAB_KEY, id)
  write(last, LAST_KEY, id)
  leaveSituation(tab, last)
}

// 상황에서 나왔다. 페르소나의 값은 그대로 둔다
export function leaveSituation(tab: Area, last: Area) {
  if (read(tab, SITUATION_TAB_KEY) !== null) write(tab, SITUATION_TAB_KEY, '')
  if (read(last, SITUATION_LAST_KEY) !== null) write(last, SITUATION_LAST_KEY, '')
}

// ── 상황 ── 페르소나의 값과 따로 적는다: 상황에 있는 동안에도 위의 두 값은 마지막 페르소나다 (docs/security/security-situations.md SI8). 값은 상황 id 하나뿐 — 이름은 적지 않는다 (SI5)
export const SITUATION_TAB_KEY = browserKey('situation.tab')
export const SITUATION_LAST_KEY = browserKey('situation.current')

// 이 탭에서 페르소나를 고른 적이 있으면 다른 탭의 상황을 따라가지 않는다
export function readSituationId(tab: Area, last: Area): string | null {
  return read(tab, SITUATION_TAB_KEY) ?? (read(tab, TAB_KEY) === null ? read(last, SITUATION_LAST_KEY) : null)
}

export function chooseSituation(tab: Area, last: Area, id: string) {
  const persona = readPersonaId(tab, last)
  if (persona !== null) pinTab(tab, persona)
  if (read(tab, SITUATION_TAB_KEY) === id) return
  write(tab, SITUATION_TAB_KEY, id)
  write(last, SITUATION_LAST_KEY, id)
}
