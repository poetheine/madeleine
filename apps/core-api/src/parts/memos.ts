// 메모 (이슈 #170). 길과 문의 판정은 ../memos.ts
import type { OpenPart, Part, ReadDoor, WriteDoor } from '@madeleine/gate'
import { dbMemoStore, isMemoRoute, memoDenyReason, memoSetupOf, memosStarted, mountMemos } from '../memos.ts'

export default {
  prefixes: ['/memos'],
  env: [],
  noStore: true,
  screenOnly: true,
  open(db, site): OpenPart {
    const setup = memoSetupOf(site, () => dbMemoStore(db))
    const judged = { shape: isMemoRoute, deny: (ask) => memoDenyReason(setup, site, ask), team: 'never' } satisfies Partial<WriteDoor>
    const opened: ReadDoor = { kind: 'opened', ...judged }
    const pressed: WriteDoor = { kind: 'pressed', ...judged }
    return {
      routes: { 'GET /memos': opened, 'PUT /memos/:uid': pressed, 'POST /memos/:uid/trash': pressed, 'POST /memos/:uid/restore': pressed },
      mount: (road) => mountMemos(road, setup),
      started: (secFetchSite) => memosStarted(setup, secFetchSite),
    }
  },
} satisfies Part
