// 세션 기록 보기 (docs/spec/spec-conversation-viewers.md 7절 ㉯, 이슈 #40)
import { usePersona, usePersonas } from '@madeleine/foundry/persona'
import type { SessionLive } from '@/entities/session'
import { GonePage } from '@/pages/gone'
import { SessionsPage } from '@/pages/sessions'
import { EDITION } from '../edition'
import { PAGES, type Part } from '../part'

// 이 판에서 그 페르소나의 세션 기록이 없는 주소인가 (edition.ts hide — 폴더가 없는 판은 한 페르소나에만 둔다)
const useHidden = () => EDITION.hide.includes(`${usePersona().base}/sessions`)

// 숨긴 페르소나에서 연 주소: 세션 기록이 있는 페르소나로 가는 단추를 먼저 (docs/plan/plan-notice-pages.md 5절)
function SessionsScreen({ live }: { live?: SessionLive }) {
  const personas = usePersonas()
  if (!useHidden()) return <SessionsPage folders={EDITION.sessionFolders} rootWord={EDITION.sessionRootWord} open={EDITION.sessionsOpen} live={live} />
  const there = personas.find((p) => !EDITION.hide.includes(`${p.base}/sessions`))
  return <GonePage bare={false} elsewhere={there && { label: there.label, to: `${there.base}/sessions`, what: '세션 기록', icon: 'comments' }} />
}

export default {
  screens: [
    {
      id: 'sessions',
      // 폴더 하나의 주소 /sessions/<폴더 id> (이슈 #139) · 세션 하나의 주소 /sessions/<등록 이름>/<세션 id> (이슈 #86) — 라우트 하나(/*)라 세션을 바꿔도 화면이 다시 서지 않는다.
      // 뒤의 칸은 화면이 읽고, 꼴이 깨지면(칸 셋 …) 화면이 /sessions로 갈아 끼운다 (entities/session/model/address)
      path: '<앱>/<Lens>/sessions/*',
      name: '세션 기록',
      element: ({ pieces }) => <SessionsScreen live={pieces.sessionLive} />, // 판은 웹 터미널을 가진 묶음이 끼운다 (parts/agents.tsx)
      bar: { at: 'end', icon: 'comments', title: '세션 기록 (Claude Code 세션 보기)', useShown: () => !useHidden() },
      noSide: ['<앱>/<Lens>/sessions', '<앱>/<Lens>/sessions/:folder', '<앱>/<Lens>/sessions/:root/:id'], // 칸이 둘까지일 때만 (docs/spec/spec-top-header.md 2절 1)
      captureReady: true,
      note: '폴더 하나는 sessions/<폴더 id>, 세션 하나는 sessions/<등록 이름>/<id>, 관리 탭은 sessions?tab=manage',
      guard: '쓰는 사이트의 관리 탭에는 실제 자료가 보인다',
      source: `${PAGES}/sessions`,
    },
  ],
} satisfies Part
