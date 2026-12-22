import type { IconName } from '@madeleine/icons'
import { NoticeView, type Notice } from '@madeleine/shell'
import { docsKo, PUBLIC_EDITION } from '@/shared/config/notice'

// 이 버전(판)에 싣지 않은 기능의 주소를 직접 열었을 때. 말없이 홈으로 보내면 고장으로 보인다 (docs/plan/plan-notice-pages.md 5절 · 정할 것 8).
// 받은 사람의 판은 "이 버전", 작업실의 빌드에 없는 개발용 화면은 "이 사이트". 다른 페르소나에 그 화면이 있으면(elsewhere) 그리 가는 단추가 먼저
export type Elsewhere = { label: string; to: string; what: string; icon: IconName } // label = 페르소나 이름 · what = 화면 이름 (세션 기록) · icon = 그 화면의 아이콘

export function goneNotice({ bare, dev = false, elsewhere, workshop = !PUBLIC_EDITION }: { bare: boolean; dev?: boolean; elsewhere?: Elsewhere; workshop?: boolean }): Notice {
  const place = bare ? 'cover' : 'body'
  const home = { kind: 'link', to: '/', label: '홈으로' } as const
  if (elsewhere)
    return {
      id: 'gone-elsewhere',
      place,
      icon: elsewhere.icon,
      title: `${elsewhere.what}은 ${elsewhere.label}에서 봅니다`,
      why: `이 버전에서는 ${elsewhere.what}을 한 페르소나에만 둡니다.`,
      steps: [{ kind: 'link', to: elsewhere.to, label: `${elsewhere.label}의 ${elsewhere.what}으로` }, home],
      lang: 'ko',
    }
  if (dev && workshop)
    return { id: 'gone', place, icon: 'hourglass', title: '이 사이트에는 없는 화면입니다', why: '개발용 화면이라 개발 서버에서만 엽니다.', steps: [home], lang: 'ko' }
  return {
    id: 'gone',
    place,
    icon: 'hourglass',
    title: '이 버전에는 없는 화면입니다',
    why: workshop ? '이 화면의 묶음을 싣지 않은 판입니다.' : '이 화면은 이 버전에 싣지 않았습니다. 새 버전에서 들어올 수 있습니다.',
    steps: [home],
    ...(workshop ? {} : { more: { to: docsKo('faq#새-버전은-어떻게-받나요'), label: '새 버전 받기', whole: true } }),
    lang: 'ko',
  }
}

export function GonePage(props: { bare: boolean /* 셸 밖 — 화면을 덮는다 */; dev?: boolean; elsewhere?: Elsewhere }) {
  return <NoticeView notice={goneNotice(props)} />
}
