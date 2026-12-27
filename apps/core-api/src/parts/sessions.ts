// 세션 기록 (대화 목록 · 글 · 글에 적힌 그림 · 마지막 글) — 읽기만, DB를 부르지 않는다. 폴더 관리는 따로 된 묶음 session-desk
import { READ, type OpenPart, type Part, type ReadDoor } from '@madeleine/gate'
import { isLastRoute, lastDenyReason, mountLastWords } from '../session-last.ts'
import { sessionMedia, sessionRoles, sessionSource, stripOpen } from '../session-source.ts'
import { isPictureRoute, mountSessions, pictureDenyReason } from '../sessions.ts'

export default {
  prefixes: ['/agents/sessions'],
  env: ['TERMINAL_LAB'],
  open(_db, site): OpenPart {
    const pictures = sessionMedia(site.id)
    const picture: ReadDoor = { kind: 'opened', shape: isPictureRoute, deny: ({ secFetchSite }) => pictureDenyReason(pictures, secFetchSite), team: 'TERMINAL_LAB' }
    const last: ReadDoor = { kind: 'opened', shape: isLastRoute, deny: ({ secFetchSite }) => lastDenyReason(stripOpen(site.id), secFetchSite), team: 'TERMINAL_LAB' }
    return {
      routes: {
        'GET /agents/sessions': READ,
        'GET /agents/sessions/:root/:id': READ,
        'GET /agents/sessions/:root/:id/last': last,
        'GET /agents/sessions/:root/:id/media/:line/:part/:n': picture,
      },
      mount(road) {
        // Claude Code 세션 기록 (docs/spec/spec-conversation-viewers.md 7-2): 등록된 폴더의 것만 · 읽기만 · 글을 기록하지 않음. 어느 폴더인지는 session-source.ts
        const source = sessionSource()
        mountSessions(road, source, sessionRoles, pictures)
        mountLastWords(road, source, () => stripOpen(site.id))
      },
    }
  },
} satisfies Part
