// 브런치의 주소인가 — 호스트가 brunch.co.kr이거나 그 하위 도메인. 경로 · 질의에만 든 것과 비슷한 이름은 아니다 (이슈 #221)
export function isBrunch(href: string, base?: string): boolean {
  if (!URL.canParse(href, base)) return false
  const { protocol, hostname } = new URL(href, base)
  const host = hostname.replace(/\.$/, '') // 끝에 점이 붙은 이름도 같은 곳이다
  return /^https?:$/.test(protocol) && (host === 'brunch.co.kr' || host.endsWith('.brunch.co.kr'))
}
