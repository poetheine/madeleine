import { usePersona } from '@madeleine/foundry/persona'
import { NoticeView, type Notice, type NoticeStep } from '@madeleine/shell'
import { useLocation } from 'react-router'

// 아직 만들지 않은 화면 (docs/design/design-persona-switch.md 2절 6): 그릴 자료가 없는 활동.
// 가짜 숫자를 그리지 않고, 실제 화면이 다른 곳에 있으면 그것만 말한다. 모양은 안내 쪽의 한 모양, 글은 그대로 (docs/plan/plan-notice-pages.md 3-3)
export function emptyNotice({ title, app, href, home, here }: { title: string; app: string; href?: string; home: string; here: boolean }): Notice {
  const steps: NoticeStep[] = [
    ...(here ? [] : [{ kind: 'link', to: home, label: '홈으로' } as const]), // 홈 자체가 빈 페르소나에는 돌아갈 곳이 없다
    ...(href ? [{ kind: 'link', to: href, label: `${app} 대시보드 ↗`, newTab: true } as const] : []),
  ]
  return { id: 'empty', place: 'body', icon: 'hourglass', title: `${title} · ${app}`, why: '아직 만들지 않은 화면이다.', steps, lang: 'ko' }
}

export function EmptyContentPage({ title, app, href }: { title: string; app: string; href?: string }) {
  const { home } = usePersona()
  const here = useLocation().pathname === home
  return <NoticeView notice={emptyNotice({ title, app, href, home, here })} />
}
