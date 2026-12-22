// 세션 기록 (대화 목록 · 글) — 읽기만, DB를 부르지 않는다. 폴더 관리는 따로 된 묶음 session-desk
import { READ, type OpenPart, type Part } from '@madeleine/gate'
import { sessionRoles, sessionSource } from '../session-source.ts'
import { mountSessions } from '../sessions.ts'

export default {
  prefixes: ['/agents/sessions'],
  env: [],
  open(): OpenPart {
    return {
      routes: {
        'GET /agents/sessions': READ,
        'GET /agents/sessions/:root/:id': READ,
      },
      mount(road) {
        // Claude Code 세션 기록 (docs/spec/spec-conversation-viewers.md 7-2): 등록된 폴더의 것만 · 읽기만 · 글을 기록하지 않음. 어느 폴더인지는 session-source.ts
        mountSessions(road, sessionSource(), sessionRoles)
      },
    }
  },
} satisfies Part
