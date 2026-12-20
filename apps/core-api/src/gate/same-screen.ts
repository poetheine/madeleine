// 엄한 문: 이 화면에서 누른 요청만 들인다 (순수 함수). 쓰기 길의 문들이 이것 위에 저마다의 조건을 더한다
// 정한 것 1: 브라우저의 같은 자리 요청만 — 에이전트 · curl 한 줄은 이 머리를 붙이지 않는다.
// 동작 · 로그 모두 POST이고, Sec-Fetch-Site: same-origin 과 목록 안의 Origin 둘 다 꼭. 다른 사이트는 Sec-Fetch-* 를 꾸밀 수 없다 (브라우저가 정하는 머리)
export function strictDenyReason(secFetchSite: string | undefined, origin: string | undefined, origins: Set<string>): string | null {
  if (secFetchSite !== 'same-origin') return '이 길은 이 화면에서 누른 것만 받는다 (Sec-Fetch-Site: same-origin)'
  if (origin === undefined) return '이 길은 이 화면에서 누른 것만 받는다 (Origin 없음)'
  if (!origins.has(origin)) return '이 Origin에서 온 요청은 받지 않는다'
  return null
}
