// 문의 판정. 길마다 문을 하나 적고(형은 @madeleine/gate), 문지기(server.ts)가 요청이 걸린 길의 문을 여기서 본다.
// 선언대로 걸렸는지는 gate/assemble.ts가 켤 때 본다 — 어긋나면 API가 뜨지 않는다
import { readEnv } from '@madeleine/db/env'
import type { Ask, Door } from '@madeleine/gate'
import { ORIGINS, readOnlyDenyReason, SITE } from './origin.ts'
import { strictDenyReason } from './same-screen.ts'

export const LOOSE_REASON = '선언한 문보다 느슨한 판정이라 닫았다'

// 막아야 하면 까닭 한 줄. 판정이 선언한 종류 · 사이트보다 느슨하면 선언 쪽으로 닫는다
export function doorDenyReason(door: Door, ask: Ask): string | null {
  switch (door.kind) {
    case 'read':
    case 'inside':
      return null
    case 'write':
      return readOnlyDenyReason(ask.method)
    case 'opened':
    case 'pressed':
    case 'switched': {
      const elsewhere = door.kind === 'pressed' ? strictDenyReason(ask.secFetchSite, ask.origin, ORIGINS) !== null : door.kind === 'opened' && ask.secFetchSite !== 'same-origin'
      const teamClosed = SITE.id === 'team' && door.team !== 'always' && (door.team === 'never' || readEnv(process.env, door.team) === undefined)
      return door.deny(ask) ?? (elsewhere || teamClosed ? LOOSE_REASON : null)
    }
    default:
      return LOOSE_REASON
  }
}
