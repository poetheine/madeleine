import { useLocation, type Location } from 'react-router'

// 이력의 칸과 화면의 자리. 커맨드 센터의 띠는 기록을 펼 때 같은 화면 위에 이력 한 칸을 더 쌓는다 — 뒤로 가기로 접히게.
// 그 칸은 어느 칸 위에 폈는지(라우터가 지은 그 칸의 열쇠)만 쥔다. 그래서 펴고 접어도 자리의 열쇠는 그대로이고,
// "주소가 바뀌면 ?open= · ?labels= · 넘겨받은 말을 다시 따른다"는 화면은 location.key가 아니라 이 열쇠를 본다
const OVER = 'commandCenter'

const overOf = (state: unknown): string | null => {
  const over = typeof state === 'object' && state !== null ? (state as Record<string, unknown>)[OVER] : null
  return typeof over === 'string' ? over : null
}
export const isUnfolded = (at: Pick<Location, 'state'>): boolean => overOf(at.state) !== null
export const placeKeyOf = (at: Pick<Location, 'key' | 'state'>): string => overOf(at.state) ?? at.key
export const unfoldedState = (at: Pick<Location, 'key' | 'state'>) => ({ ...(at.state as object | null), [OVER]: placeKeyOf(at) })
export const usePlaceKey = (): string => placeKeyOf(useLocation())

// 띠를 펴거나 접기만 한 이동인가: 화면도 자리도 같고 편 표시만 바뀐다.
// 검색 부분은 견주지 않는다 — 거르기가 라우터를 거치지 않고 주소창에만 적은 것(?labels= · ?scope=)은 접을 때 라우터에 처음 보인다
export const onlyFolds = (a: Location, b: Location): boolean => a.pathname === b.pathname && placeKeyOf(a) === placeKeyOf(b) && isUnfolded(a) !== isUnfolded(b)
