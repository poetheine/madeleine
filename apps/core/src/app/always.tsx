import { lazy, type ComponentType } from 'react'
import { Navigate } from 'react-router'
import { EntrancePage } from '@/pages/entrance'
import { LoginPage } from '@/pages/login'
import { loginNow, markOut, useLeaves } from '@/entities/login'
import { MemoPage } from '@/pages/memo'
import { PersonaAdminPage } from '@/pages/personas'
import { CommonPage } from '@/pages/schema-page'
import { SettingsPage } from '@/pages/settings'
import { SituationsPage } from '@/pages/situations'
import { TrashPage } from '@/pages/trash'
import { LibrarySettings } from '@/widgets/library-settings'
import { PUBLIC_EDITION } from '@/shared/config/notice'
import { setAsksBrunch, useAsksBrunch } from '@/shared/outside'
import { HAS_PRIMEUI } from '@madeleine/foundry/lib'
import type { GearMore } from '@madeleine/foundry/part'
import { resolveActivity, setStartInFocus, useStartInFocus, type PersonaDef } from '@madeleine/foundry/persona'
import { APPS } from './apps'
import { AppHop, MemoHop, PersonaEmpty, UnknownPage } from './hops'
import { late } from './late'
import { EDITION } from './edition'
import { CLOSED, PAGES, type Part, type Screen } from './part'
import { specsFor } from './personas/only-working'
import { fromSpec } from './personas/spec/fromSpec'
import { SPECS } from './personas/spec/specs'
import { BUTTON, TABS, UI_LIBRARIES } from './ui-libraries'

// 늘 싣는 것: 빠지지 않는 화면 · 데이터로 만드는 페르소나 · 개발용 화면. 선언의 꼴은 묶음과 같고, 차례는 parts.ts에서 정한다

// 부품 보기 (/cns/dev/ligand): 개발 서버에서만. 빌드에서는 import.meta.env.DEV가 false라 이 코드가 빠짐
const DevLigandPage = import.meta.env.DEV ? lazy(() => import('@/pages/dev-ligand').then((m) => ({ default: m.DevLigandPage }))) : null
// DataTable 커스텀 스크롤바 시험 (/cns/dev/datatable-scrollbar, 이슈 #3 · docs/spec/spec-datatable-scrollbar.md): 개발 서버에서만. PrimeUI 표의 시험이라 그 폴더에 있고, 폴더가 없으면 주소도 없다
const { primeui } = UI_LIBRARIES
const DevDataTableScrollbarPage =
  import.meta.env.DEV && primeui ? lazy(() => primeui.trialParts<{ loadScrollbar: () => Promise<{ DevDataTableScrollbarPage: ComponentType }> }>().then((m) => m.loadScrollbar()).then((m) => ({ default: m.DevDataTableScrollbarPage }))) : null
// 페르소나 없는 셸 확인 화면 (/cns/dev/shell-bare, docs/plan/plan-shell-package.md 정할 것 12 · 이슈 #100 걸음 5): 개발 서버에서만. 페르소나 틀 밖 — @madeleine/shell의 ShellFrame을 지어낸 값으로 바로 쓴다. 파일 자리로 찾아, 폴더가 없으면 주소도 없다
const [shellBare] = import.meta.env.DEV ? Object.values(import.meta.glob<{ DevShellBarePage: ComponentType }>('../pages/dev-shell-bare/index.ts')) : []
const DevShellBarePage = shellBare ? lazy(() => shellBare().then((m) => ({ default: m.DevShellBarePage }))) : null

// 키워드 · 링크 화면의 옆 패널 몸 (#201) — 어느 페르소나에서나 같다. 고리는 지금 Lens의 앞머리로 (/gliam/writer/keywords)
const KEYWORD_SIDE = [
  { label: '키워드', items: [{ path: 'keywords', label: '모든 키워드' }] },
  { label: '링크', items: [{ path: 'links', label: '모든 링크' }] },
]

// 브런치 링크를 열기 전의 물음을 끄고 켜는 항목. 받은 사람의 판에만 선다 — 이 저장소에서는 늘 묻는다
const BRUNCH_CHECK = PUBLIC_EDITION ? [{ key: 'brunch-ask', icon: 'external-link' as const, label: '브런치 링크를 열기 전에 묻기', useOn: useAsksBrunch, set: setAsksBrunch }] : []

const shellOnly = (p: PersonaDef) => p.contentReady === false // 껍데기만 있는 페르소나 (트레이더 · 직장인 · 선생님 · 학생 · 엄마 · 아빠)

// 톱니의 `로그아웃`: 비밀번호를 정했을 때만. 누르면 `로그인 설정`의 단추와 같은 일을 한다 (이슈 #18)
const LOGOUT: GearMore = { key: 'logout', icon: 'user', label: '로그아웃', useShown: useLeaves, read: () => void loginNow().catch(() => undefined), mark: markOut }

// 정의 파일(schemas/pages)이 그리는 화면. 앞머리 아래를 통째로 받는 라우트(persona-rest)가 그린다
const SHELL_SCREENS: Screen[] = [
  { id: 'ceo-home', path: '<앱>/ceo/company', name: 'CEO 홈' },
  { id: 'director-home', path: '<앱>/director/today', apps: ['studio'], name: 'Director 홈' },
  { id: 'parent-home', path: ['<앱>/parent/home', '<앱>/parent/kids'], name: '부모 홈' },
  { id: 'meals', path: '<앱>/parent/home/meals', name: '이번 주 식단' },
  { id: 'recipes', path: '<앱>/parent/home/meals/recipes', name: '레시피' },
  { id: 'ingredients', path: '<앱>/parent/home/meals/ingredients', name: '재료' },
  { id: 'foods', path: '<앱>/parent/home/meals/foods', name: '식품 · 영양 성분' },
  { id: 'shopping', path: '<앱>/parent/home/meals/shopping', name: '장보기' },
  { id: 'family', path: '<앱>/parent/home/family', name: '가족 구성원' },
  { id: 'parent-settings', path: '<앱>/parent/home/settings', name: '부모 설정' },
]

export const ALWAYS = {
  // 데이터로 만드는 페르소나와 그 정의 파일(schemas/pages)이 그리는 화면 — 앞머리 아래를 통째로 받는 라우트(persona-rest)가 그린다
  shells: {
    personas: specsFor(SPECS, SHELL_SCREENS.flatMap((x) => x.path), EDITION).map((spec) => {
      const def = fromSpec(spec)
      return { def, sideLinks: (scope) => [spec.side, ...(spec.sideMore ?? [])].flatMap((g) => g.items).map((i) => ({ label: i.label, to: resolveActivity(i.path, scope, def.base) })) }
    }),
    screens: SHELL_SCREENS.filter((x) => !EDITION.personas || EDITION.personas.includes([x.path].flat()[0].split('/')[1])), // 내놓지 않은 페르소나의 화면은 자리도 없다
  },
  // `/`: 세션 확인 자리 — 지금은 바로 지금 페르소나의 홈으로 (docs/spec/spec-entrance-modeling.md 9절)
  entrance: {
    screens: [
      { id: 'root', path: '/', name: '들어오는 자리', element: ({ goes }) => <EntrancePage goes={goes} />, shell: false, why: '곧바로 지금 페르소나의 홈으로 넘긴다 (?go=<공통 화면 이름>이면 그 화면)', bare: true, via: ['주소로', '문서 사이트의 고리 (?go=)'], source: `${PAGES}/entrance` },
    ],
    // 홈이 시작하는 모습 — 어느 판에나 있는 홈의 것이라 빠질 수 있는 묶음에 두지 않는다
    pieces: { gearChecks: [{ key: 'home-start', icon: 'home', label: '홈을 집중 모드로 시작', useOn: useStartInFocus, set: setStartInFocus }, ...BRUNCH_CHECK] },
  },
  // docs/spec/spec-memo-page.md, 이슈 #27. 옆 패널을 두지 않는다: 좁은 창에서는 본문 위로 올라가 칸을 화면 밖으로 민다
  memo: {
    screens: [
      { id: 'memo', path: '<앱>/<Lens>/memo', name: '메모', element: <MemoPage button={BUTTON} />, alone: { only: 'memo', element: <MemoPage button={BUTTON} alone /> }, bar: { at: 'end', icon: 'note-sticky', title: '메모' }, noSide: true, via: ['홈의 메모 · 공통 메모 서랍의 "모두 보기"'], note: '주소 끝에 ?only=memo를 붙이면 셸 없이 열린다 (분할 화면 · 작은 창)', guard: CLOSED, source: `${PAGES}/memo` },
      { id: 'memo-hop', path: '<앱>/memo', apps: ['cns'], name: '메모 (Lens 없는 주소)', element: <MemoHop />, shell: false, hop: true, note: '이 탭의 페르소나의 메모로, 셸 없이 넘긴다' },
    ],
  },
  // 키워드 · 링크: 어느 페르소나에서도 같은 화면 (docs/design/design-reserved-routes.md 8절 3(가), 이슈 #64). 링크는 키워드 화면의 머리에서 간다.
  // 옆 패널의 몸도 화면의 것(side) — 페르소나의 몸 대신 (#201). CEO의 정의(schemas/personas/ceo.json)의 side · sideMore는 CEO의 다른 화면(홈 …)의 몸이라 그대로 둔다
  keywords: {
    screens: [
      { id: 'keywords', path: '<앱>/<Lens>/keywords', name: '키워드', element: <CommonPage path="keywords" tabs={TABS} />, bar: { at: 'end', icon: 'hashtag', title: '키워드 · 링크', also: ['links'] }, side: KEYWORD_SIDE, source: 'schemas/pages/ceo/keywords.json' },
      { id: 'links', path: '<앱>/<Lens>/links', name: '링크', element: <CommonPage path="links" tabs={TABS} />, side: KEYWORD_SIDE, via: ['키워드 화면의 머리', '키워드 · 링크 화면의 옆 패널'], source: 'schemas/pages/ceo/links.json' },
    ],
  },
  // 앱마다 — 그 앱의 표와 공통 표의 지운 줄 (plan-route-rule.md 5-6절). 페르소나 정의가 아니라 껍데기가 늘 둔다 (spec-parent-data.md 14절)
  trash: {
    screens: [{ id: 'trash', path: '<앱>/<Lens>/trash', name: '휴지통', element: ({ pieces }) => <TrashPage kinds={pieces.trash} />, bar: { at: 'end', icon: 'trash', title: '휴지통 (이 앱과 공통 자료)' }, guard: CLOSED, source: `${PAGES}/trash` }],
  },
  // docs/spec/spec-persona-admin.md
  personas: {
    screens: [{ id: 'personas', path: '<앱>/<Lens>/personas', name: '페르소나 관리', element: ({ pieces }) => <PersonaAdminPage folders={EDITION.sessionFolders} goes={pieces.personaGoes} keeps={pieces.personaKeeps} />, gear: { icon: 'users', order: 20 }, source: `${PAGES}/personas` }],
  },
  // docs/plan/plan-labels.md 7절, 이슈 #89 — 첫 칸은 레이블. 이름은 #76 정할 것 1의 답에 맞춰 바꾼다
  settings: {
    screens: [{ id: 'settings', path: '<앱>/<Lens>/settings', name: '설정', element: ({ pieces }) => <SettingsPage sections={pieces.settings} />, gear: { icon: 'sliders', label: '설정…', order: 10 }, via: ['레이블 거르기의 고리'], source: `${PAGES}/settings` }],
    pieces: { settings: [{ id: 'library', label: '책장', Section: LibrarySettings, screen: 'library' }] }, // 책등에 적을 것 (#211). 책장은 작가의 화면이고, 그리는 것은 core의 schema-views다
  },
  // docs/plan/plan-login.md, 이슈 #18 — 비밀번호 · 로그아웃 · 다른 브라우저
  login: {
    screens: [{ id: 'login', path: '<앱>/<Lens>/login', name: '로그인 설정', element: ({ pieces }) => <LoginPage terms={pieces.login} />, gear: { icon: 'lock', order: 25, more: LOGOUT }, source: `${PAGES}/login` }],
  },
  // docs/spec/spec-situations.md 5-2절, 이슈 #196. 상황 하나의 화면은 켠 뒤에 생겨 선언에 없다 (situation.tsx)
  situations: {
    screens: [{ id: 'situations', path: '<앱>/situations', name: '모든 상황', element: <SituationsPage />, via: ['배지 메뉴의 "모든 상황…"', '새 상황 창의 고리'], note: '지금 페르소나의 틀 안. 상황의 앞머리는 /cns/<상황 id>', guard: CLOSED, captureReady: true, source: `${PAGES}/situations` }],
  },
  // 개발용: 빌드에서도 지도에는 남고 "이 사이트에는 없음"으로 보인다
  dev: {
    screens: [
      { id: 'shell-bare', path: '<앱>/dev/shell-bare/*', name: '페르소나 없는 셸', element: DevShellBarePage && late(<DevShellBarePage />), shell: false, why: '개발용 — 셸 자체의 시험', source: `${PAGES}/dev-shell-bare` },
      { id: 'ligand', path: '<앱>/dev/ligand', name: '부품 보기', element: DevLigandPage && late(<DevLigandPage loadPrime={primeui?.adapter ?? null} />), note: '지금 페르소나의 틀 안 (기억에는 적지 않는다)', source: `${PAGES}/dev-ligand` },
      ...(HAS_PRIMEUI
        ? [{ id: 'scrollbar', path: '<앱>/dev/datatable-scrollbar', name: '스크롤바 시험', element: DevDataTableScrollbarPage && late(<DevDataTableScrollbarPage />), note: '지금 페르소나의 틀 안 (기억에는 적지 않는다)', source: 'packages/ui-primeui/src/trial/scrollbar' }]
        : []),
    ],
  },
  rest: {
    screens: [
      // 앱만 친 주소 (/cns · /gliam, docs/plan/plan-route-rule.md 정한 것 6): 그 앱의 지금 · 첫 Lens 홈으로. 껍데기 밖 — 넘기는 동안 기억을 덮어쓰지 않게
      { id: 'app-root', path: '<앱>', apps: APPS.map((a) => a.id), name: '앱만', element: <AppHop />, shell: false, hop: true, note: '그 앱의 지금 Lens(아니면 첫 Lens) 홈으로 넘긴다' },
      { id: 'bare-base', path: '<앱>/<Lens>', name: '앞머리만', element: (_, p) => p && <Navigate to={p.home} replace />, only: (p) => p.home !== p.base, hop: true, note: '그 페르소나의 첫 주소로 넘긴다' },
      { id: 'persona-rest', path: '<앱>/<Lens>/*', name: '앞머리 아래 모르는 주소', element: <PersonaEmpty />, only: shellOnly, hop: true, note: '작가를 뺀 페르소나: 넘기지 않는다 — 메뉴에 있는 주소는 빈 화면, 메뉴에도 없는 주소는 "<페르소나>에는 이 주소가 없습니다"' },
      // **껍데기 밖에 둔다** — 껍데기 안에 두면 이 쪽이 그려지는 동안 useRememberPersona가 "주소가 가리키는 페르소나"(모르는 주소라 작가)를 적어 기억을 덮어쓴다
      { id: 'unknown', path: '*', name: '그 밖의 모르는 주소', element: <UnknownPage />, shell: false, hop: true, note: '넘기지 않고 "없는 주소입니다"를 덮는다 — "홈으로"가 지금 페르소나의 홈' },
    ],
  },
} satisfies Record<string, Part>
export type AlwaysName = keyof typeof ALWAYS
