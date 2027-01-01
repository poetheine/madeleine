import type { AlwaysName } from './always'
import type { AppName } from './apps'
import type { Part } from './part'

// 실을 목록: 기능 묶음의 이름 · 차례 · 주소 앞머리. 묶음은 parts/<이름>.tsx — 파일이 없으면 빠지고, 여기 없는 파일은 있어도 읽지 않는다.
// 앱 꾸러미의 묶음은 그 폴더의 선언 apps/<폴더>/src/part.tsx (writer = apps/gliam, docs/plan/plan-gliam-app.md 12절 정할 것 2 · plan = apps/dev, docs/plan/plan-dev-workspace.md 6절 — 개발용, 공개판에는 폴더가 없다 · studio = apps/studio, docs/plan/plan-studio-app.md — Director의 작품, 공개판에는 폴더가 없다). core에서 앱 꾸러미를 부르는 곳은 이 줄들뿐이다
// 차례 = 활동 막대 · 배지 메뉴 · 화면 지도의 차례 (톱니는 선언의 order).
// 앞머리를 여기 적는 까닭: 파일이 빠진 판에서도 "그 기능의 주소"를 알아야 홈으로 보내지 않고 없는 화면이라고 말한다. 묶음의 주소는 모두 이 안에 있어야 한다.
// always = 늘 싣는 것 (always.tsx). 묶음 사이의 차례만 여기서 정한다
// 앞머리가 빈 묶음 = 제 주소 없이 다른 화면에 끼우는 조각만 가진 것 (part.ts Pieces)
// app = 그 묶음의 화면이 서는 앱 (apps.ts). '*' = 모든 앱 · null = 앱 밖 (/ · *). 앞머리 · 화면의 주소는 자리 표기로 적는다 (part.ts Screen.path)
// 앞머리 하나가 앱을 따로 가지면 { path, apps } — 모든 앱에 서는 줄의 Lens 없는 자리(<앱>/x)는 꼭 이 꼴로 앱을 정한다
type Files = Record<string, { default: Part }>
export type Prefix = string | { path: string; apps: AppName[] }
export type PartLine = { name: string; app: AppName; prefixes: Prefix[]; file: Files }
export type Line = PartLine | { always: AlwaysName; app: AppName | null }

export const LIST: Line[] = [
  { name: 'writer', app: 'gliam', prefixes: ['<앱>/<Lens>/today', '<앱>/<Lens>/books', '<앱>/<Lens>/brunch', '<앱>/<Lens>/set', '<앱>/<Lens>/library'], file: import.meta.glob('../../../gliam/src/part.tsx', { eager: true }) },
  { name: 'studio', app: 'studio', prefixes: ['<앱>/<Lens>/works'], file: import.meta.glob('../../../studio/src/part.tsx', { eager: true }) },
  { name: 'trader', app: 'cns', prefixes: ['<앱>/trader'], file: import.meta.glob('./parts/trader.tsx', { eager: true }) },
  { always: 'shells', app: 'cns' },
  { always: 'entrance', app: null },
  { always: 'memo', app: '*' },
  { name: 'voice', app: 'cns', prefixes: ['<앱>/overlay/voice'], file: import.meta.glob('./parts/voice.tsx', { eager: true }) },
  { name: 'home-background', app: '*', prefixes: [], file: import.meta.glob('./parts/home-background.tsx', { eager: true }) },
  { name: 'plan', app: 'cns', prefixes: ['<앱>/dev/plan'], file: import.meta.glob('../../../dev/src/part.tsx', { eager: true }) },
  { name: 'agents', app: '*', prefixes: ['<앱>/<Lens>/agents', { path: '<앱>/dev/teaser', apps: ['cns'] }], file: import.meta.glob('./parts/agents.tsx', { eager: true }) },
  { name: 'received', app: '*', prefixes: ['<앱>/<Lens>/received'], file: import.meta.glob('./parts/received.tsx', { eager: true }) },
  { always: 'keywords', app: '*' },
  { name: 'documents', app: '*', prefixes: ['<앱>/<Lens>/document'], file: import.meta.glob('./parts/documents.tsx', { eager: true }) },
  { name: 'conversations', app: '*', prefixes: ['<앱>/<Lens>/conversations'], file: import.meta.glob('./parts/conversations.tsx', { eager: true }) },
  { name: 'sessions', app: '*', prefixes: ['<앱>/<Lens>/sessions'], file: import.meta.glob('./parts/sessions.tsx', { eager: true }) },
  { name: 'docs', app: '*', prefixes: ['/docs'], file: import.meta.glob('./parts/docs.tsx', { eager: true }) },
  { always: 'trash', app: '*' },
  { name: 'services', app: '*', prefixes: ['<앱>/<Lens>/services'], file: import.meta.glob('./parts/services.tsx', { eager: true }) },
  { name: 'issue-turns', app: 'cns', prefixes: [], file: import.meta.glob('./parts/issue-turns.tsx', { eager: true }) },
  { name: 'calendar', app: '*', prefixes: [], file: import.meta.glob('./parts/calendar.tsx', { eager: true }) },
  { name: 'claude-usage', app: '*', prefixes: [], file: import.meta.glob('./parts/claude-usage.tsx', { eager: true }) },
  { always: 'personas', app: '*' },
  { always: 'settings', app: '*' },
  { always: 'login', app: '*' },
  { name: 'book-info', app: '*', prefixes: [], file: import.meta.glob('./parts/book-info.tsx', { eager: true }) },
  { name: 'relay-update', app: '*', prefixes: ['<앱>/<Lens>/relay-update'], file: import.meta.glob('./parts/relay-update.tsx', { eager: true }) },
  { name: 'search', app: '*', prefixes: [], file: import.meta.glob('./parts/search.tsx', { eager: true }) },
  { name: 'map', app: '*', prefixes: ['<앱>/<Lens>/map'], file: import.meta.glob('./parts/map.tsx', { eager: true }) },
  { name: 'free-pages', app: '*', prefixes: ['<앱>/<Lens>/b'], file: import.meta.glob('./parts/free-pages.tsx', { eager: true }) },
  { always: 'situations', app: 'cns' },
  { always: 'dev', app: 'cns' },
  { always: 'rest', app: '*' },
]
