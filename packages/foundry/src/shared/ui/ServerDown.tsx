import { createContext, useContext, type ReactNode } from 'react'
// 안내 쪽의 한 모양은 셸의 것 — 상대 경로인 까닭은 index.ts의 ScrollArea 줄과 같다 (foundry의 의존에 셸이 없다)
import { NoticeView } from '../../../../shell/src/ui/Notice.tsx'
import type { Notice } from '../../../../shell/src/model/notice.ts'
import { reachAgain } from '../api'

// 앱 서버에 닿지 못할 때 화면이 세우는 안내 (docs/plan/plan-notice-pages.md 5절 · 정할 것 6). 화면이 이미 받은 실패를 그대로 쓴다 —
// 서버가 살아났는지 저절로 다시 묻지 않는다. "다시 닿아 보기"를 누를 때만, 닿지 못한 읽기 모두 (옆 패널처럼 화면 밖의 것도). retry = 그 밖에 더 부를 것. 다시 읽을 것이 없으면 쪽을 새로 읽는다.
// 다시 켜는 명령은 판 · 사이트마다 다르다 — 앱이 ServerCommandProvider로 준다
const ServerCommand = createContext('pnpm start')
export const ServerCommandProvider = ({ value, children }: { value: string; children: ReactNode }) => <ServerCommand.Provider value={value}>{children}</ServerCommand.Provider>

export const serverDownNotice = (command: string, retry: () => void, place: Notice['place'] = 'body'): Notice => ({
  id: 'api-down',
  place,
  icon: 'server',
  title: '앱 서버에 닿지 못합니다',
  why: '앱을 켠 터미널이 닫혔거나 서버가 멈췄습니다. 다시 켜면 이 쪽은 그대로 이어집니다.',
  steps: [
    { kind: 'command', text: command, label: '앱 폴더에서 다시 켭니다' },
    { kind: 'button', label: '다시 닿아 보기', press: retry },
  ],
  lang: 'ko',
})

export function ServerDown({ retry, place }: { retry?: () => void; place?: Notice['place'] }) {
  const command = useContext(ServerCommand)
  const press = () => {
    retry?.()
    if (!reachAgain() && !retry) window.location.reload()
  }
  return <NoticeView notice={serverDownNotice(command, press, place)} />
}
