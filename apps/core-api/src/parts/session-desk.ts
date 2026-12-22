// 세션 폴더 (폴더 · 저장소의 폴더 · 세션 표시의 읽기와 고치기) — DB. 세션 목록(묶음 sessions)은 이것에 기대지 않는다
import { READ, type OpenPart, type Part, type WriteDoor } from '@madeleine/gate'
import { ORIGINS, SITE } from '../gate/origin.ts'
import { dbDeskStore, deskDenyReason, isDeskWrite, mountSessionDesk } from '../session-desk.ts'
import { sessionSource } from '../session-source.ts'

// 세션 폴더 고치기(#138, POST /api/agents/session-desk/<동작> — session-desk.ts isDeskWrite의 정확한 길 모양만)는 엄한 판정 + 쓰는 사이트인지 직접 본다
// (MADELEINE_DB_WRITE로 열리지 않음 — security-session-folders.md SF1). 길 안에서 한 번 더
const desk: WriteDoor = { kind: 'pressed', shape: isDeskWrite, deny: ({ secFetchSite, origin }) => deskDenyReason(SITE, secFetchSite, origin, ORIGINS), team: 'never' }

export default {
  prefixes: ['/agents/session-desk'],
  env: [],
  open(db): OpenPart {
    return {
      routes: {
        'GET /agents/session-desk': READ,
        'POST /agents/session-desk/folder-add': desk,
        'POST /agents/session-desk/folder-rename': desk,
        'POST /agents/session-desk/folder-persona': desk,
        'POST /agents/session-desk/folder-remove': desk,
        'POST /agents/session-desk/repo-folder': desk,
        'POST /agents/session-desk/session-move': desk,
        'POST /agents/session-desk/session-state': desk,
        'POST /agents/session-desk/undo': desk,
      },
      mount(road) {
        // 이슈 #138, docs/plan/plan-persona-sessions.md 4절. 세션 자리는 세션 목록과 같은 곳에서 (session-source.ts — 판마다 다른 것은 그 파일 하나)
        mountSessionDesk(road, { site: SITE, origins: ORIGINS, store: dbDeskStore(db), source: sessionSource() })
      },
    }
  },
} satisfies Part
