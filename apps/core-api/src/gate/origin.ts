// 받아들이는 자리 목록 — 한 곳에서만 적는다. 웹 터미널(terminal.ts)과 REST의 쓰기 검사(server.ts)가 같이 쓴다
// (두 벌로 갈라져 어긋나지 않게: docs/plan/plan-login.md 16-1 정한 것 9-(가) · docs/spec/spec-agent-space-live.md)
// 지킬 것: 이 PC(127.0.0.1)에만 · 이 사이트의 화면에서 온 것만 (쓰는 사이트 43712 · 개발 사이트 43722, 포트는 ports.ts 한 곳에)
import { isEmbedded } from '@madeleine/db/db-choice'
import { readEnv } from '@madeleine/db/env'
import { hostsOf, originsOf, siteOf, type Site } from '../site.ts'

export const SITE = siteOf(readEnv(process.env, 'SITE'))
export const ORIGINS = originsOf(SITE)
export const HOSTS = hostsOf(SITE)

// 사이트마다 다른 기본값 (docs/spec/spec-two-sites.md 7절). 개발 사이트는 정확히 'on'일 때만 켜진다 — 빈 값 · 다른 값은 꺼짐
// 쓰는 사이트: DB 쓰기는 늘 됨(환경 변수를 보지 않음) · 터미널은 'off'일 때만 꺼짐
// 내장 DB면 개발 사이트도 DB에 쓴다: 막는 까닭이 "쓰는 사이트와 같은 DB"인데 내장 DB는 사이트마다 폴더가 다르다. 푸는 것은 DB 쓰기뿐이다 (docs/security/security-public-start.md ST7)
export const dbReadOnlyOf = (site: Site, write: string | undefined, embedded = false) => site.id === 'team' && !embedded && write !== 'on'
export const terminalOnOf = (site: Site, terminal: string | undefined) => (site.id === 'team' ? terminal === 'on' : terminal !== 'off')
export const DB_READ_ONLY = dbReadOnlyOf(SITE, readEnv(process.env, 'DB_WRITE'), isEmbedded(readEnv(process.env, 'DB')))
export const TERMINAL_ON = terminalOnOf(SITE, readEnv(process.env, 'TERMINAL'))

// 읽기 전용 사이트면 쓰는 방법을 DB에 닿기 전에 막는다: 까닭 한 줄, 통과면 null
export function readOnlyDenyReason(method: string, readOnly = DB_READ_ONLY): string | null {
  return readOnly && WRITE.has(method.toUpperCase()) ? READ_ONLY_REASON : null
}
// 세트 볼트 쓰기 스위치는 작가 API 묶음이 가진다 (apps/gliam/api/switch.ts — 이 사이트의 이름은 server.ts가 묶음을 열 때 내려 준다)
export const READ_ONLY_REASON = '개발 사이트는 DB를 읽기만 한다 — 쓰는 사이트와 같은 DB라 실제 자료가 바뀐다 (쓰기를 시험할 때만 MADELEINE_DB_WRITE=on으로 API를 켠다)'

// 상태를 바꾸는 방법. Origin 검사는 이것들에만 한다 (읽기의 Host 검사는 아래 hostDenyReason이 모든 요청에)
const WRITE = new Set(['POST', 'PATCH', 'PUT', 'DELETE'])

const short = (v: string) => (v.length > 60 ? `${v.slice(0, 60)}…` : v)

// 모든 요청(읽기 포함)의 Host 검사: 막아야 하면 까닭 한 줄, 통과면 null.
// 남의 사이트에서 부르는 읽기는 브라우저가 응답을 못 읽게 막지만, 이름을 127.0.0.1로 되묶는 페이지(DNS 되묶기)는 같은 자리로 보여
// 읽을 수 있다 — 그 페이지가 보내는 Host는 남의 이름이므로 여기서 막힌다 (docs/plan/plan-login.md 16-1 · spec-conversation-viewers.md 7-2)
// 화면 서버(개발 · vite preview)는 Host를 바꾸지 않고 넘긴다(changeOrigin 없음) → 그 사이트의 화면 포트로 들어온다
export function hostDenyReason(host: string | undefined): string | null {
  const h = String(host ?? '')
  return HOSTS.has(h) ? null : `이 Host로는 받지 않는다: ${short(h) || '(없음)'}`
}

// 쓰기를 막아야 하면 까닭 한 줄, 통과면 null.
// - Host는 늘 목록 안이어야 한다 (DNS 되묶기 막기)
// - Origin이 있으면 목록 안이어야 한다 → 브라우저는 POST에 Origin을 반드시 붙이므로 남의 사이트에서 온 쓰기(CSRF)가 여기서 막힌다
// - Origin이 없으면 (브라우저가 아닌 호출: curl · 스크립트) Host 검사만으로 통과시킨다 (토큰은 아직 열린 정할 것 9-(나))
export function writeDenyReason(method: string, host: string | undefined, origin: string | undefined): string | null {
  if (!WRITE.has(method.toUpperCase())) return null
  const h = String(host ?? '')
  if (!HOSTS.has(h)) return `이 Host로는 쓸 수 없다: ${short(h) || '(없음)'}`
  if (origin !== undefined && !ORIGINS.has(origin)) return `이 Origin에서 온 쓰기는 받지 않는다: ${short(origin) || '(빈 값)'}`
  return null
}
