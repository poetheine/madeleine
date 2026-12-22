// 시험의 열쇠: 임시 열쇠 폴더(MADELEINE_KEYS_DIR)에 브라우저 자리 하나를 놓고, 그 자리의 쿠키 · 머리를 돌려준다 (docs/security/security-local-key.md KEY19).
// 진짜 API를 띄워 부르는 시험이 쓴다. 지어낸 응답으로 /api를 가로채는 시험에는 필요 없다
import { cookieNameOf } from '../../core-api/src/gate/key.ts'
import { hashOf, keyStore, newKey, prepareDir, type SiteId } from '../../core-api/src/gate/key-store.ts'

export function plantSeat(dir: string, site: SiteId, webPort: number, now = Date.now()): { cookie: string; 'x-madeleine-key': string } {
  prepareDir(dir)
  const a = newKey()
  const b = newKey()
  keyStore(dir, site).update((book) => void book.seats.push({ a: hashOf(a), b: hashOf(b), made: now, used: now }))
  return { cookie: `${cookieNameOf(webPort)}=${a}`, 'x-madeleine-key': b }
}
