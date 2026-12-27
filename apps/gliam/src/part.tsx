// Gliam의 선언: 작가 화면(책 · 글 · 브런치 · 세트)과 작가 페르소나 (이슈 #156, docs/plan/plan-gliam-app.md 12절 정할 것 2).
// core의 실을 목록(apps/core/src/app/parts.ts)이 이 파일을 묶음 writer로 싣는다. core를 부르지 않는다 — 선언의 꼴은 foundry, core만 아는 페이지는 조립 뒤에 tools로 받는다
import writerMessages from '@schemas/personas/writer.messages.json'
import type { PageTools, PartOf, PlanShellPiece, ScreenChoice } from '@madeleine/foundry/part'
import { messagesFrom, withBase, type Activity, type PersonaDef, type ScopeItem } from '@madeleine/foundry/persona'
import { PUBLIC } from '@madeleine/db/user-folder'
import { lazy } from 'react'
import { useLocation } from 'react-router'
import { BooksProvider } from './entities/book'
import { watchWorks, worksOpen } from './entities/work'
import { BookPage, PostCardsPage } from './pages/book'
import { BookMainPage } from './pages/book-main'
import { BooksPage } from './pages/books'
import { BrunchPage } from './pages/brunch'
import { PostPage } from './pages/post'
import { SetPage } from './pages/set'
import { LookPage, WorkPage, WorksPage } from './pages/works'
import { WRITER_LENS, writerPath } from './shared/lens'
import { writerHomeReads } from './widgets/writer-home'
import { WriterSideBody } from './widgets/writer-side'
import { WriterStatus } from './widgets/writer-status'

const PAGES = 'apps/gliam/src/pages' // 화면 지도 카드의 "정의가 있는 곳" (core의 PAGES와 같은 꼴)

// 작가 페르소나 (Gliam). 데이터 = 책 · 매니페스트 · 글 (neurolens DB `writer` 스키마, gliam API)
// 깊이 2 = 작업 공간: 온 · 오프라인을 아우른다. 나중에 설정에서 읽는다
const WORKSPACES: ScopeItem[] = [
  { id: 'books', label: 'Books', note: '책 · 오프라인', badge: 'B', to: writerPath('/books') },
  { id: 'brunch', label: 'Brunch', note: '발행처 · 온라인', badge: 'b', to: writerPath('/brunch') },
]

// 작업 공간 Works (이슈 #117, docs/security/security-gliam-works.md GW4): 줄 · 화면 · 요청이 개발 사이트의 화면에만 있다. 빌드와 공개판에서는 조각째 빠진다.
// 줄은 서버가 열려 있다고 답한 뒤에만 선다 (lateScope). 화면의 주소로 바로 들어오면 답이 오기 전에도 Works 안이다
const HERE = import.meta.env.DEV && !PUBLIC
const WORKS: ScopeItem = { id: 'works', label: 'Works', note: '작품 · 영상과 그림', badge: 'W', to: writerPath('/works') }
const SHOWN = [WORKS]
const HIDDEN: ScopeItem[] = []
const inWorks = (pathname: string) => HERE && (pathname === WORKS.to || pathname.startsWith(`${WORKS.to}/`))
// Works 안에서는 "책" 활동의 이름만 "작품"이다 (고른 작업 공간의 첫 화면)
function useWorksActivities(): Activity[] {
  const works = inWorks(useLocation().pathname)
  return works ? ACTIVITIES.map((a) => (a.to === undefined ? { ...a, label: '작품' } : a)) : ACTIVITIES
}

// 활동의 '/…'는 앞머리 뒤 (resolveActivity)
const ACTIVITIES: Activity[] = [
  { to: '/today', label: '오늘', icon: 'home', ready: true, end: true },
  // to 없음 = 고른 작업 공간의 첫 화면. 세트는 책 안에 있다 (이슈 #162 걸음 1, docs/plan/plan-writing-environment.md 4-2절) — 책 밖의 세트 주소에서도 여기가 밝다
  { label: '책', icon: 'book', ready: true, also: ['/set'] },
  { to: '/library', label: '책장', icon: 'books', ready: true },
  { to: '/manuscript', label: '원고', icon: 'file-edit', ready: false },
  { to: '/preview', label: '미리보기', icon: 'eye', ready: false },
  { to: '/team', label: '팀 보기', icon: 'sitemap', ready: false },
  { to: '/collect', label: '브런치 수집', icon: 'cloud-download', ready: false },
  { to: '/issues', label: '교정 이슈', icon: 'issue', ready: false },
  { to: '/print', label: '인쇄 · PDF', icon: 'print', ready: false },
]

const writer: PersonaDef = withBase({
  ...WRITER_LENS,
  brand: 'Gliam',
  label: '작가',
  badge: 'G',
  group: '일',
  contentReady: true,
  home: writerPath('/today'), // "오늘" = 페르소나 홈 (schemas/pages/writer/home.json, 이슈 #54). 책 목록은 <앞머리>/books 그대로
  homePaths: [writerPath('/today')],
  scope: { label: '작업 공간', items: WORKSPACES, addLabel: '작업 공간 더하기 (나중에, 설정에서)' },
  scopeOf: (pathname) => (inWorks(pathname) ? WORKS : undefined) ?? WORKSPACES.find((w) => pathname === w.to || pathname.startsWith(`${w.to}/`)) ?? WORKSPACES[0],
  activities: ACTIVITIES,
  ...(HERE && { useActivities: useWorksActivities, lateScope: { subscribe: watchWorks, items: () => (worksOpen() ? SHOWN : HIDDEN) } }),
  note: PUBLIC ? '원고 본문은 이 앱이 만들지도 고치지도 않는다 — 화면은 글 목록과 세트를 다룬다' : '화면은 원고를 읽기만 한다 — 고치는 일은 원고 저장소에서 한다',
  source: '코드 apps/gliam/src/part.tsx · 메시지 schemas/personas/writer.messages.json',
  messages: messagesFrom(writerMessages, 'schemas/personas/writer.messages.json'), // 메시지 줄: JSON 파일 (껍데기 스키마 쪽)
  tabs: [
    { key: 'collect', name: '브런치 수집', ready: false },
    { key: 'issues', name: '교정 이슈', ready: false },
    { key: 'build', name: '빌드 · PDF', ready: false },
  ],
  SideBody: WriterSideBody,
  StatusItems: WriterStatus,
  // statusEnd를 적지 않는다: 지금 사이트의 화면 자리(localhost:<번호>)를 core의 상태바가 채운다 — 사이트 번호는 core의 값
  Provider: BooksProvider,
  homeReads: writerHomeReads,
})

// 시안 공간(개발 서버에서만)의 고정 책 목록 — 빌드에서는 조각째 빠진다(시안 공간도 빌드에 없다, core always.tsx). 개발 서버에서도 나눠 묶어 처음 읽는 묶음에 목업이 실리지 않게
const PlanShellBooks = import.meta.env.DEV ? lazy(() => import('./plan-shell').then((m) => ({ default: m.PlanShellBooks }))) : null

// 다른 화면에 끼우는 조각 가운데 Gliam이 주는 것
type WriterPieces = { homeScreens: ScreenChoice[]; planShell?: PlanShellPiece }

export default {
  personas: [{ def: writer }], // 옆 패널은 자료가 그린다 → 화면의 via
  screens: [
    { id: 'books', path: '<앱>/<Lens>/books', name: '책 목록', element: <BooksPage />, captureReady: true, via: ['옆 패널'], source: `${PAGES}/books` },
    { id: 'book', path: '<앱>/<Lens>/books/:bookId', name: '책', element: <BookMainPage />, captureReady: true, via: ['옆 패널', '책 목록'], source: `${PAGES}/book-main` },
    // 책의 글 목록 (이슈 #162 걸음 2, docs/plan/plan-writing-environment.md 4-1절): 걸음 2 전의 책 화면이 그대로 옮겨 왔다
    { id: 'book-posts', path: '<앱>/<Lens>/books/:bookId/posts', name: '책의 글 목록', element: <BookPage />, captureReady: true, via: ['옆 패널 (책 안)', '책', '글'], source: `${PAGES}/book` },
    { id: 'book-post-cards', path: '<앱>/<Lens>/books/:bookId/posts/cards', name: '책의 글 카드', element: <PostCardsPage />, captureReady: true, via: ['책의 글 목록'], source: `${PAGES}/book` },
    // 글 화면: <앞머리>/books/<책>/posts/<출처>/<번호>
    { id: 'post', path: '<앱>/<Lens>/books/:bookId/posts/:source/:id', name: '글', element: <PostPage />, captureReady: true, via: ['책', '책의 글 목록', '묶음'], source: `${PAGES}/post` },
    // 작업 공간 Brunch (깊이 2): 같은 매니페스트를 발행처 쪽에서
    { id: 'brunch', path: '<앱>/<Lens>/brunch', name: '브런치', element: <BrunchPage />, captureReady: true, source: `${PAGES}/brunch` },
    { id: 'group', path: '<앱>/<Lens>/brunch/:groupId', name: '브런치 묶음', element: <BrunchPage />, captureReady: true, via: ['옆 패널', '브런치'], source: `${PAGES}/brunch` },
    // 세트 (이슈 #85): 책 안의 주소와 책 밖의 주소가 같은 화면이다 (이슈 #162 걸음 1) — 무대 기본 · 표 · 인물 시트 · 핫시팅 · 관계도
    { id: 'book-sets', path: '<앱>/<Lens>/books/:bookId/set', name: '책의 세트 목록', element: <SetPage />, via: ['옆 패널 (책 안)'], source: `${PAGES}/set` },
    { id: 'book-set', path: ['<앱>/<Lens>/books/:bookId/set/:name/:view', '<앱>/<Lens>/books/:bookId/set/:name'], name: '책의 세트', element: <SetPage />, via: ['옆 패널 (책 안)', '책의 세트 목록'], source: `${PAGES}/set` },
    { id: 'set', path: '<앱>/<Lens>/set', name: '세트 목록', element: <SetPage />, via: ['책 목록', '책의 세트 목록'], source: `${PAGES}/set` },
    { id: 'set-one', path: ['<앱>/<Lens>/set/:name/:view', '<앱>/<Lens>/set/:name'], name: '세트', element: <SetPage />, via: ['책 목록', '세트 목록'], source: `${PAGES}/set` },
    // 작품 (이슈 #117): 개발 사이트에서만. captureReady를 적지 않는다 — 갈무리 보기에서는 덮개가 선다 (docs/security/security-gliam-works.md GW4)
    ...(HERE
      ? [
          { id: 'works', path: '<앱>/<Lens>/works', name: '작품 목록', element: <WorksPage />, via: ['작업 공간 고르기'], source: `${PAGES}/works` },
          { id: 'work', path: '<앱>/<Lens>/works/:work', name: '작품', element: <WorkPage />, via: ['옆 패널', '작품 목록'], source: `${PAGES}/works` },
          { id: 'work-look', path: '<앱>/<Lens>/works/:work/look/:moment', name: '작품의 이야기와 영상', element: <LookPage />, via: ['옆 패널 (작품 안)', '작품 목록'], source: `${PAGES}/works` },
        ]
      : []),
    // "오늘" = 페르소나 홈 (schemas/pages/writer/home.json, docs/plan/plan-persona-home.md 13-3절). 정의의 pages를 켜지 않는다 — 휴지통이 "자기 것만"으로 바뀐다
    // 정의 파일이 그리는 화면은 core의 페이지라 조립 뒤의 tools로 받는다 (foundry PageTools)
    { id: 'writer-home', path: '<앱>/<Lens>/today', name: '작가 홈', element: ({ SchemaPage, EmptyPage }) => <SchemaPage persona="writer" route="" fallback={<EmptyPage title="오늘" app="작가" />} />, captureReady: true },
    // 읽은 책의 목록 (이슈 #211). captureReady를 적지 않는다 — 갈무리 보기에서는 그리지도 읽지도 않고 덮개가 선다 (docs/security/security-bookshelf.md BS5)
    { id: 'library', path: '<앱>/<Lens>/library', name: '책장', element: ({ SchemaPage, EmptyPage }) => <SchemaPage persona="writer" route="library" fallback={<EmptyPage title="책장" app="작가" />} /> },
  ],
  pieces: {
    // 홈의 바로가기가 고를 수 있는 화면의 이름 (CODE_SCREENS의 작가 화면 — 나머지는 활동 · 공통 화면에서). Lens 데이터라 '/…'는 앞머리 뒤 (resolveActivity)
    homeScreens: [
      { to: '/books', label: '책 목록' },
      { to: '/brunch', label: '브런치' },
      { to: '/set', label: '세트' },
      { to: '/library', label: '책장' },
    ],
    // 시안 공간의 더미 껍데기가 빌리는 작가 Lens와 읽지 않는 책 목록 (6-4절) — 개발 서버에서만
    ...(PlanShellBooks && { planShell: { lens: WRITER_LENS.id, Provider: PlanShellBooks } }),
  },
} satisfies PartOf<PageTools, WriterPieces>
