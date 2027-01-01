import type { ComponentType, CSSProperties, ReactNode } from 'react'
import type { TrashKind } from '@/entities/page-data'
import type { LoginTerms } from '@/entities/login'
import type { SessionLive } from '@/entities/session'
import type { SettingsSection } from '@/pages/settings'
import type { PageTools, PartOf, PartPersona, PartScreen, PlanShellPiece, ScreenChoice, SideLinkTo } from '@madeleine/foundry/part'
import type { GearCheck } from '@/widgets/activity-bar'
import type { SearchSources } from '@/widgets/global-search'
import type { HomeCardPiece, HomePieces } from '@/widgets/persona-home'
import type { BookPiece } from '@/widgets/schema-views'
import type { AppName } from './apps'
import type { Joined } from './assembly'

// 선언의 모양: 기능 묶음(parts/<이름>.tsx · 앱 꾸러미의 apps/<폴더>/src/part.tsx)과 늘 싣는 것(always.tsx)이 같은 꼴을 쓴다. 값과 이름만 적고, 하는 일은 pages · widgets의 파일에 둔다.
// 라우트 · 활동 막대 · 톱니 · 옆 패널 · 갈무리 보기 · 화면 지도 · 예약어가 모두 이것을 읽는다 (assembly.ts)

// 조립이 끝난 뒤에만 있는 것 — 화면 지도(page-map/ — 폴더가 없으면 null)와 시안 공간, 조각을 받는 화면(설정 · 휴지통)이 받는다. PageTools = 앱 꾸러미의 화면이 core의 pages 대신 쓰는 페이지
export type AppTools = PageTools & {
  Frame: ComponentType<{ children?: ReactNode; Provider?: ComponentType<{ children: ReactNode }>; inertNav?: boolean }>
  pageMap: ReactNode
  pieces: Joined
  goes: readonly string[] // 들어오는 자리의 ?go=가 받는 공통 화면 이름 (assembly.ts GOES)
}

// 주소 하나 · 묶음 하나의 꼴은 foundry에 (앱 꾸러미의 선언도 같은 꼴 — @madeleine/foundry/part). 여기서는 core의 값(조립 뒤의 것 · 조각 · 앱 이름)을 넣는다
export type Screen = PartScreen<AppTools, AppName>
export type { PartPersona, SideLinkTo }

// 다른 화면에 끼우는 조각. 받는 화면은 받은 것만 그린다 — 묶음이 빠지면 조각도 빠진다. 값과 이름만, 그리는 것은 widgets · pages의 파일에
export type Pieces = {
  homeCards?: HomeCardPiece[] // 홈 판이 이 꼴의 카드를 그리는 것. 없는 꼴은 안내 카드로 (widgets/persona-home)
  homeHops?: Record<string, string> // 홈 카드의 activity → 앞머리 뒤 주소 (제 활동 자리가 아닌 화면)
  homeScreens?: ScreenChoice[] // 바로가기가 고를 수 있는 화면의 이름
  homePages?: HomePieces['usePages'] // 바로가기가 여는 자유 페이지의 목록 (widgets/persona-home) — 하나만
  settings?: SettingsSection[] // 설정의 칸 (pages/settings)
  search?: SearchSources // 전역 검색의 묶음 (widgets/global-search)
  personaGoes?: string[] // 페르소나를 지우면 화면에서 함께 사라지는 것 — 지우기 전 글의 줄 (pages/personas)
  personaKeeps?: string[] // 페르소나를 지워도 파일이 남는 것 — 지우기 전 글의 줄 (pages/personas)
  trash?: TrashKind[] // 데이터 길 밖의 표가 휴지통에 보탠 줄을 되살리는 길 (API 쪽 보태는 줄은 core-api parts의 trash)
  gearChecks?: GearCheck[] // 톱니 메뉴의 켜고 끄는 항목
  background?: ComponentType<{ off?: boolean; style?: CSSProperties }> // 셸 머리 앞 형제 (집중 모드 바탕)
  side?: ComponentType<{ pathname: string }> // 옆 패널의 몸 맨 아래에 붙는 묶음 — 옆 패널이 있는 모든 화면에. 이름을 갈무리 보기에서 가리는 것은 조각의 몫이다 (자유 페이지)
  corner?: ComponentType<{ off?: boolean }> // 셸 오른쪽 아래 구석
  strip?: ComponentType<{ off?: boolean }> // 본문 바닥에 붙어 페이지를 따라다니는 띠 (widgets/command-center) — 하나만
  status?: ComponentType // 상태바 오른쪽 끝의 칸 (widgets/status-bar)
  around?: ComponentType<{ off?: boolean; children: ReactNode }> // 셸 전체를 감싸는 것 — 머리의 찾기도 그 안이다 (자유 페이지의 목록)
  wrap?: ComponentType<{ off?: boolean; children: ReactNode }> // 셸의 몸 전체를 감싸는 것 (에이전트 공간의 맥박). off = 시안용 더미 껍데기라 읽지 않는다
  book?: BookPiece // 책의 상세 맨 아래에 끼우는 조각 (widgets/schema-views LibraryBoard) — 하나만
  sessionLive?: SessionLive // 세션 이력에서 이어 열고 보내는 판 (pages/sessions) — 하나만
  login?: LoginTerms // `로그인 설정` 화면과 끝나기 전의 알림에 끼우는 터미널의 말과 일 (pages/login · widgets/login-end) — 하나만
  planShell?: PlanShellPiece // 시안 공간의 더미 껍데기가 빌릴 Lens와 읽지 않는 자료 (apps/dev/src/plan-shell.tsx)
}

export type Part = PartOf<AppTools, Pieces, AppName>

export const CLOSED = '실제 자료가 보이는 화면 (쓰는 사이트)'
export const PAGES = 'apps/core/src/pages'
