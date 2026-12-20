// 문서 파일 (이슈 #180). 길과 문의 판정은 ../documents/routes.ts
import { userDir } from '@madeleine/db/user-dir'
import { PUBLIC } from '@madeleine/db/user-folder'
import type { OpenPart, Part, ReadDoor, WriteDoor } from '@madeleine/gate'
import { documentDenyReason, documentSetupOf, isDocumentRoute, mountDocuments } from '../documents/routes.ts'

export default {
  prefixes: ['/documents'],
  env: [],
  noStore: true,
  screenOnly: true,
  open(_db, site): OpenPart {
    const setup = documentSetupOf(site, () => ({ dir: userDir(), own: PUBLIC }))
    const judged = { shape: isDocumentRoute, deny: (ask) => documentDenyReason(setup, site, ask), team: 'never' } satisfies Partial<WriteDoor>
    const opened: ReadDoor = { kind: 'opened', ...judged }
    const pressed: WriteDoor = { kind: 'pressed', ...judged }
    return {
      routes: { 'GET /documents/:name': opened, 'PUT /documents/:name': pressed },
      mount: (road) => mountDocuments(road, setup),
    }
  },
} satisfies Part
