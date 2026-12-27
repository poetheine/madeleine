// 사용자가 만든 페르소나의 껍데기와 기본 홈 (이슈 #21 걸음 2, docs/plan/plan-persona-create.md 4-1절). 파일에는 이름 · 배지 · 색만 있고 나머지는 여기서 채운다 — 어느 것이나 같다. 의존 없는 순수 TS
// 화면(apps/core/src/app/personas/mine.ts)과 홈 카드의 검사(packages/db/src/home-bind.ts)가 같은 것을 본다. 이름은 여기에 없다 (docs/security/security-persona-create.md PC12)
import type { HomePageSchema } from './page-schema.ts'

export const MY_PERSONA_APP = 'cns'

// 활동과 옆 패널 — 공통 화면뿐이다 (제 표가 없다)
export const MY_PERSONA_SHELL = {
  app: MY_PERSONA_APP,
  group: '내 페르소나',
  pages: true,
  scope: { label: '어디', items: [{ id: 'home', label: '홈' }] },
  activities: [
    { path: '', label: '오늘', icon: 'home' },
    { path: 'keywords', label: '키워드', icon: 'hashtag' },
  ],
  side: { label: '키워드', items: [{ path: 'keywords', label: '모든 키워드' }] },
  sideMore: [{ label: '링크', items: [{ path: 'links', label: '모든 링크' }] }],
  tabs: [],
  note: '내가 만든 페르소나. 링크와 키워드는 모든 페르소나와 함께 쓴다',
} as const

// GET /api/pages?persona=<만든 페르소나의 id>가 준다. 그 페르소나가 있는지는 보지 않는다
export const myPersonaHome = (id: string): HomePageSchema => ({
  id: `${id}.home`,
  persona: id,
  route: '',
  title: '오늘',
  view: 'home',
  sections: [
    {
      id: 'keywords',
      title: '최근 고친 키워드',
      weight: 'normal',
      source: { kind: 'table', ref: 'portal.keywords — 고친 때 최근 것부터', table: 'portal.keywords', order: ['-updatedAt'], row: { text: 'term', meta: ['updatedAt'] } },
      empty: '키워드 화면에서 고친 것이 최근 것부터 여기에 온다',
      activity: 'keywords',
    },
    {
      id: 'links',
      title: '최근 저장한 링크',
      weight: 'normal',
      source: { kind: 'table', ref: 'portal.links — 저장한 때 최근 것부터', table: 'portal.links', order: ['-createdAt'], row: { text: 'label', meta: ['createdAt'] } },
      empty: '링크 화면에서 저장한 것이 최근 것부터 여기에 온다',
      activity: 'links',
    },
  ],
})
