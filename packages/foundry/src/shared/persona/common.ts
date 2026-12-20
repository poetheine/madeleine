// 어느 페르소나에서나 같은 화면 가운데 페이지 스키마로 그리는 것 (docs/design/design-reserved-routes.md 8절 3(가), 이슈 #64): <앞머리>/keywords · <앞머리>/links (예: /cns/ceo/keywords).
// 활동 · 옆 패널 · 홈 섹션의 path가 이 이름으로 시작하면 깊이 2 아래가 아니라 앞머리 바로 뒤다
export const COMMON_SCREENS = [
  { path: 'keywords', label: '키워드' },
  { path: 'links', label: '링크' },
] as const
export type CommonPath = (typeof COMMON_SCREENS)[number]['path']

export const commonTo = (base: string, path: CommonPath) => `${base}/${path}`

export const isCommonPath = (path: string) => COMMON_SCREENS.some((s) => path === s.path || path.startsWith(`${s.path}/`))
