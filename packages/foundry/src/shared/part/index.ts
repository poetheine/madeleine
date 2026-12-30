import type { ComponentType, ReactNode } from 'react'
import type { IconName } from '@madeleine/icons'
import type { PersonaDef } from '../persona'

// 선언(part)의 모양 — 본 앱(core)의 묶음과 앱 꾸러미(apps/gliam)의 선언이 같은 꼴을 쓴다 (이슈 #156, docs/plan/plan-gliam-app.md 12절 정할 것 2).
// 앱만 아는 것 셋은 형의 인자로 받는다: Tools = 조립이 끝난 뒤 앱이 내려 주는 것 · Pieces = 다른 화면에 끼우는 조각 · App = 앱 이름.
// core는 제 값을 넣어 Part를 짓고(apps/core/src/app/part.ts), 앱 꾸러미는 쓰는 것만 넣는다 — 앱 꾸러미의 선언이 core의 형을 부르지 않게

// 주소에서 Lens 앞머리(/<앱>/<Lens>)가 드는 자리 (docs/plan/plan-route-rule.md 5-3절). 선언 · 조립 · 화면 지도가 같은 글자를 쓴다
export const SLOT = '<앱>/<Lens>'

// 활동 막대의 공통 항목: 페르소나 활동의 위(top)나 아래(end). Link = 제 그림을 가진 항목 (에이전트 연결의 점).
// href = 다른 앱의 주소라 문서를 통째로 연다 (같은 창). useShown = 보일 때만 거짓이 아니다 — 훅이고, 목록은 빌드마다 정해져 있어 차례가 바뀌지 않는다
export type BarItem = { at: 'top' | 'end' } & (
  | { icon: IconName; title: string; also?: string[] /* 이 주소에서도 밝게 */; useShown?: () => boolean }
  | { icon: IconName; title: string; href: string; useShown: () => boolean }
  | { Link: ComponentType<{ to: string }>; itemClass?: string }
)
export type GearItem = { icon: IconName; order: number; label?: string /* 없으면 화면 이름 */; more?: GearMore }
// 그 화면에서 하는 일 하나를 바로 아래 줄에 (로그아웃). 화면으로 가면서 mark()를 이동에 실어 보낸다 — 주소에 적지 않으므로 주소만 열어서는 아무 일도 없다.
// useShown이 참일 때만 선다. read = 메뉴를 열 때마다 한 번 (켤 때는 묻지 않는다)
export type GearMore = { key: string; icon: IconName; label: string; useShown: () => boolean; read: () => void; mark: () => object }

// 홈의 바로가기가 고를 수 있는 화면의 이름 (to = Lens 데이터라 '/…'는 앞머리 뒤)
export type ScreenChoice = { to: string; label: string }

// 시안 공간의 더미 껍데기가 빌리는 것 (6-4절): 빌릴 Lens id와 읽지 않는 고정 자료를 감싸는 Provider. 받지 못하면 껍데기는 Lens 없이 그린다
export type PlanShellPiece = { lens: string; Provider: ComponentType<{ children: ReactNode }> }

// 앱이 화면에 내려 주는 페이지: 정의 파일(schemas/pages)이 그리는 화면과 빈 화면. 앱 꾸러미는 core의 pages를 부르지 않고 이것으로 그린다
export type PageTools = {
  SchemaPage: ComponentType<{ persona: string; route: string; fallback: ReactNode }>
  EmptyPage: ComponentType<{ title: string; app: string }>
}

// 주소 하나(또는 같은 화면의 주소 여럿). 주소 꼴과 화면 이름만 적는다 — 책 · 글 · 세션 · 받은 것의 제목이나 id는 넣지 않는다
export type PartScreen<Tools = never, App extends string = string> = {
  id: string
  // 자리 표기 (docs/plan/plan-route-rule.md 5-3절): <앱>/<Lens>/x = 그 화면이 서는 앱의 Lens마다 · <앱>/x = 그 앱의 Lens 없는 자리 · 그 밖(/ · * · /docs/*)은 앱 밖
  path: string | string[]
  apps?: App[] // 이 화면이 서는 앱 — 없으면 실을 목록 줄의 app. 앱이 '*'인 줄에서 Lens 없는 자리(<앱>/x)는 꼭 적는다
  name: string
  // 그리는 것. 없으면 라우트를 걸지 않는다: 다른 앱의 주소 · 앞머리 아래를 통째로 받는 라우트가 정의 파일로 그리는 주소 · 빌드에 없는 개발용
  element?: ReactNode | ((tools: Tools, persona: PersonaDef | null) => ReactNode)
  only?: (p: PersonaDef) => boolean // 이 Lens에만 (path에 <앱>/<Lens>가 있을 때)
  shell?: false // 셸 밖
  alone?: { only: string; element: ReactNode } // 같은 주소에 ?only=<값>이 붙으면 셸 없이 그리는 것 (셸 안의 화면만)
  why?: string // 셸 밖인 까닭 (design-reserved-routes 4-1). 셸 밖이면 꼭
  bar?: BarItem // 활동 막대의 항목
  gear?: GearItem // 톱니 메뉴의 항목
  noSide?: true | string[] // 옆 패널을 올리지 않는다 — 본문이 그 자리까지 쓴다. 이 화면의 주소 가운데 일부만이면 그 꼴들
  // 이 화면에 있는 동안 옆 패널의 몸을 페르소나의 것 대신 이 묶음들로 (#201). 머리(깊이 2 고르기) · 폭은 페르소나의 것 그대로.
  // 항목의 path는 페르소나 정의의 활동과 같은 꼴 — 공통 화면 이름(keywords)은 지금 Lens의 앞머리 뒤, '/…'는 앞머리 뒤, 그 밖은 지금 깊이 2 뒤
  side?: SideGroupDecl[]
  // 위와 같은 자리를 자료로 그리는 몸 (#252, docs/security/security-studio-app.md ST5 ~ ST7). 앱 하나에 서는 묶음의 화면만, side와 함께 적지 않는다.
  // 껍데기가 그릴 때마다 지금 주소로 고른다 — 화면이 켜진 뒤에 등록하는 길은 없다. 갈무리 보기에서는 본문의 덮개와 같은 값으로 껍데기가 가리고, 몸도 스스로 가린다
  SideBody?: ComponentType<{ pathname: string }>
  // 갈무리 준비됨. **적지 않으면 켬일 때 본문 대신 덮개가 선다.** 화면이 비공개 값을 다 가렸고 scripts/capture-view-check.mjs로 잰 뒤에만
  captureReady?: true
  via?: string[] // 화면 안 고리처럼 코드에서 얻지 못하는 들어가는 길
  note?: string
  guard?: string // 시험이나 확인으로 열지 않는 화면과 그 까닭 (실제 자료가 보이는 화면)
  source?: string // 정의가 있는 곳 (없으면 이 선언 파일)
  hop?: true // 화면이 아니라 주소를 옮기거나 받아내는 규칙
  bare?: true // 가릴 본문이 없다
  unlisted?: true // 첫 층 이름을 일부러 예약어 표에 넣지 않았다
}

export type SideLinkTo = { label: string; to: string }
// 옆 패널의 묶음 하나 (선언의 꼴 — 페르소나 정의 schemas/personas의 side와 같다)
export type SideGroupDecl = { label: string; items: { path: string; label: string }[] }
// sideLinks = 옆 패널의 고리 가운데 정의에 적힌 것 (화면 지도가 읽는다). 자료가 그리는 것은 화면의 via에
export type PartPersona = { def: PersonaDef; sideLinks?: (scope: string) => SideLinkTo[] }

export type PartOf<Tools = never, Pieces = never, App extends string = string> = { screens: PartScreen<Tools, App>[]; personas?: PartPersona[]; pieces?: Pieces }
