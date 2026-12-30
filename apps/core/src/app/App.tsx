import { LigandAdapterProvider } from '@madeleine/ligand'
import { ShellFrame, WidgetBarProvider } from '@madeleine/shell'
import { useState, type ComponentType, type ReactNode } from 'react'
import { createBrowserRouter, Outlet, Route, Routes, useLocation } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { CaptureAddress, CaptureFocusPill, CaptureGate, CaptureShortcut, CaptureToggle, coverHrefs, rewriteAddress } from '@madeleine/foundry/capture-view'
import { MockProvider, TermsProvider, useMock } from '@madeleine/foundry/lib'
import { CaptureHidden, CellsProvider, ServerCommandProvider } from '@madeleine/foundry/ui'
import { FocusModeProvider, personaMark, PersonaPrefsProvider, useFocusState, usePersona, usePersonas, useRememberPersona, type PersonaDef } from '@madeleine/foundry/persona'
import { ASSEMBLY, GOES, NAV, routesOf } from './assembly' // 화면의 CSS가 위젯의 CSS보다 앞에 오게 여기서 부른다
import { EDITION } from './edition'
import { EmptyContentPage } from '@/pages/empty'
import { GonePage } from '@/pages/gone'
import { SchemaPage } from '@/pages/schema-page'
import { usePersonaNav } from '@/widgets/activity-bar'
import { ApiBehind } from '@/widgets/api-behind'
import { ControlBar } from '@/widgets/control-bar'
import { GlobalSearch } from '@/widgets/global-search'
import { HomePiecesProvider } from '@/widgets/persona-home'
import { BookPieceContext, DocSearchProvider } from '@/widgets/schema-views'
import { LoginEnd } from '@/widgets/login-end'
import { MessageRoll } from '@/widgets/message-roll'
import { PersonaStatusBar } from '@/widgets/status-bar'
import { MEMO_BAR_BUTTON_ID, MEMO_DRAWER, MEMO_DRAWER_ID, MEMO_TAB, MemoToggle } from '@/widgets/widget-bar'
import { Alone, aloneAt } from './alone'
import { isCaptureReady } from './capture-ready'
import { quietPath } from './key-quiet'
import { pageMap } from './map-slot'
import { AllPersonas, MyPersonaGate, myPersonaIdAt } from './my-persona'
import { SideGroups } from './side-groups'
import { hasSidePanel, screenBodyOf, screenSideOf, sideWidthOf } from './side-panel'
import { BUTTON, FORMS } from './ui-libraries'
import { PRODUCT_NAME } from '@/shared/config'
import { START_COMMAND } from '@/shared/config/notice'
import { ScreenBoundary } from './crash'
import { MyPersonasProvider } from '@/entities/my-persona'
import { SituationsProvider } from '@/entities/situation'
import { SituationLens, situationRoutes } from './situation'
import { NewSituation } from '@/widgets/situation-new'
import { BrunchAsk } from '@/widgets/brunch-ask'

// 다른 화면에 끼우는 조각 (묶음의 선언 — part.ts Pieces): 셸의 바탕 · 구석 · 상태바 · 검색은 여기서, 홈은 HomePiecesProvider로, 설정 · 휴지통은 TOOLS로 내려 준다
const PIECES = ASSEMBLY.pieces
const BACKGROUNDS = PIECES.backgrounds
const SIDES = PIECES.sides
const CORNERS = PIECES.corners
const STRIPS = PIECES.strips
const STATUSES = PIECES.statuses
const AROUNDS = PIECES.arounds
const WRAPS = PIECES.wraps
const HOME_PIECES = { cards: PIECES.homeCards, hops: PIECES.homeHops, screens: PIECES.homeScreens, hide: EDITION.hide, button: BUTTON, usePages: PIECES.homePages }

// 화면 주소 (React Router). 라우터 설정은 app 층에만 둔다. 어느 주소에 무엇을 그리나는 묶음의 선언에 있고(parts.ts · parts/ · always.tsx), 여기는 틀과 거는 일만.
// 껍데기: 맨 위 헤더 · 맨 왼쪽 활동 막대(아이콘) → 옆 패널 → 본문(위 탭 줄 + 페이지) → 맨 오른쪽 위젯 막대 · 맨 아래 상태바.
// 껍데기는 페르소나를 모르고, 칸을 채우는 값 · 데이터는 페르소나 정의(app/personas)가 준다 (docs/design/design-persona-switch.md)
// 주소가 페르소나를 정한다: /<앱>/<Lens>/… (/cns/trader/… = 트레이더, /gliam/writer/… = 작가). Lens 없는 주소는 이 탭의 지금 페르소나. `/`는 그 페르소나의 홈으로 보낸다 (pages/entrance)

// 페르소나 틀 = @madeleine/shell의 ShellFrame에 Madeleine을 끼우는 어댑터 (docs/plan/plan-shell-package.md 5-1, 이슈 #100 걸음 2).
// 틀은 칸 나누기만 알고, 칸의 내용 · 집중 모드 상태 기계 · 페르소나 · 데이터는 여기서 준다.
// - 그 페르소나의 데이터(Provider)가 껍데기와 상태바를 감싼다(wrap). 바꾸면 key가 바뀌어 앞 페르소나의 데이터가 내려간다 (2절 4)
// - 집중 모드(shared/persona/focus.ts): 껍데기 조각은 처음 펼칠 때 올리고(헤더는 처음부터), 숨은 동안 inert. 본문(Outlet)은 펼치고 접어도 같은 자리라 다시 그려지지 않는다
// children: 주소 대신 본문을 바로 받을 때 (시안의 shell: true). 없으면 주소에 맞는 페이지(Outlet)
// 선택 인자 둘은 시안용 더미 껍데기만 준다 (apps/dev/src/plan-shell.tsx, docs/spec/spec-team.md 8-7): Provider = 페르소나의 데이터 대신 (읽지 않는 목업) ·
// inertNav = 활동 막대 · 옆 패널을 눌러도 아무 일 없게 (HTML inert, 모양은 그대로) + 에이전트 연결 점을 읽지 않고 꺼짐으로. 본문은 그대로 산다
const NoData = ({ children }: { children: ReactNode; paused?: boolean }) => <>{children}</>
function PersonaFrame({ children, Provider: data, inertNav }: { children?: ReactNode; Provider?: ComponentType<{ children: ReactNode }>; inertNav?: boolean }) {
  const persona = usePersona()
  const bases = usePersonas().map((p) => p.base)
  const { on: covered } = useMock()
  // 페르소나 화면이 열리면 그 페르소나를 "지금 페르소나"로 적는다 (spec-entrance-modeling 3-1절 정한 것 8-①).
  // 시안용 더미 껍데기(inertNav)는 적지 않는다 — /cns/dev/plan은 페르소나 화면이 아니다 (펼침도 읽지도 적지도 않는다)
  useRememberPersona(!inertNav)
  const Provider = data ?? persona.Provider ?? NoData
  const { mode, attrs } = useFocusState(persona, !inertNav)
  const [shown, setShown] = useState(mode.opened) // 막대와 메모는 한 번 올리면 남는다 — 다른 페르소나의 집중 모드로 옮겨도 숨기만 한다 (칸이 이어지게)
  if (mode.opened && !shown) setShown(true)
  const { pathname } = useLocation()
  const side = hasSidePanel(persona.base, pathname)
  // 활동 막대의 항목 (widgets/activity-bar) · 옆 패널의 깊이 2와 몸 — 틀은 @madeleine/shell (걸음 3)
  const nav = usePersonaNav(NAV, EDITION.onlyWorking)
  const scope = persona.scopeOf(pathname)
  const Body = persona.SideBody
  const own = screenSideOf(persona.base, scope.to, pathname) // 화면이 제 몸을 주면 그것이 먼저 (키워드 · 링크, #201)
  const ScreenBody = screenBodyOf(persona.base, pathname) // 자료로 그리는 몸 (#252)
  // 갈무리 준비됨: 본문의 덮개와 화면이 준 옆 패널의 몸이 이 값 하나를 본다 (security-studio-app.md ST5)
  const ready = persona.situation ? isCaptureReady(pathname.replace(/\/+$/, ''), [persona.base], persona.home) : isCaptureReady(pathname, bases)
  const sideBody = ScreenBody ? (
    <CaptureGate ready={ready} cover={<CaptureHidden what="옆 패널" />}>
      <ScreenBody pathname={pathname} />
    </CaptureGate>
  ) : own ? (
    <SideGroups groups={own} pathname={pathname} />
  ) : (
    <Body pathname={pathname} scope={scope} />
  )
  return (
    <FocusModeProvider value={mode}>
      {/* 위젯 막대와 공통 메모는 페르소나 key의 밖 — 페르소나를 바꿔도 같은 칸 (docs/spec/spec-top-header.md 6절). 본문은 --rightside-w만큼 자리를 비워 둔다.
          상태 기계는 @madeleine/shell (걸음 4), 열림 · 핀의 열쇠와 id는 앱 것 그대로 (widgets/widget-bar/model/memo.ts) */}
      <WidgetBarProvider off={inertNav} remember={MEMO_TAB} drawerId={MEMO_DRAWER_ID} buttonId={MEMO_BAR_BUTTON_ID}>
        {AROUNDS.reduce<ReactNode>((inner, Around) => <Around off={inertNav}>{inner}</Around>, <ShellFrame
          // 껍데기보다 앞 형제여야 한다 (focus-background.css) · 페르소나 key의 밖 — 집중 모드인 채 페르소나를 바꿔도 이어서 재생
          before={BACKGROUNDS.map((Background, i) => <Background key={i} off={inertNav} style={attrs.style} />)}
          // 헤더는 집중 모드에서도 그 자리에 선다 — 배경 없이, 메모 단추만 숨김 · inert (plan-focus-search.md 11-1절, 이슈 #79)
          header={{
            title: PRODUCT_NAME,
            center: <GlobalSearch off={inertNav} sources={PIECES.search} />,
            // 갈무리 보기 단추는 메모 단추 옆 (plan-capture-safe 정한 것 2). 시안용 더미 껍데기에는 없다 — 시안 공간은 늘 켬 (끌 수 없음)
            end: (
              <>
                {!inertNav && <CaptureToggle />}
                <MemoToggle />
              </>
            ),
          }}
          wrap={(body) =>
            WRAPS.reduce<ReactNode>(
              (inner, Wrap) => <Wrap off={inertNav}>{inner}</Wrap>,
              <Provider key={persona.id} paused={!mode.opened}>
                {body}
              </Provider>,
            )
          }
          focus={{ focus: mode.focus, opened: mode.opened, attrs }}
          personaKey={persona.situation ? 'situation' : personaMark(persona.id, covered)} // 상황의 id는 문서에 적지 않는다
          inertNav={inertNav}
          nav={nav}
          // 옆 패널: 머리 = 깊이 2 고르기 (이름은 정의가 줌: 작업 공간 · 거래소), 몸 = 화면이 준 것(선언의 SideBody · side), 없으면 정의의 SideBody (docs/design/design-persona-switch.md). 폭 손잡이는 시안용 더미 껍데기에는 없다 (#198)
          side={side ? { label: persona.scope.label, scope: { label: persona.scope.label, items: persona.scope.items, current: scope, addLabel: persona.scope.addLabel }, body: <>{sideBody}{SIDES.map((Side, i) => <Side key={i} pathname={pathname} />)}</>, width: inertNav ? undefined : sideWidthOf(persona.situation ? 'situation' : persona.id) } : null}
          // 위 줄: 메시지 줄(왼쪽, 페르소나 문구) + 탭 줄(오른쪽)을 한 영역으로. 페이지 제목과의 자리는 나중에 한 번 맞춘다
          topBar={
            <>
              <MessageRoll key={`${persona.id}-msg`} />
              <ControlBar key={persona.id} />
            </>
          }
          status={<PersonaStatusBar>{STATUSES.map((Status, i) => <Status key={i} />)}</PersonaStatusBar>}
          // 오른쪽 끝: 위젯 막대(아래 묶음 = 메모 아이콘) + 공통 메모 Drawer(틀은 셸, 몸은 앱). 한 번 펼친 뒤로 남는다(shown). 시안용 더미 껍데기는 막대 모양만, Drawer 없음
          widgets={shown ? { items: <MemoToggle icon />, drawer: !inertNav && MEMO_DRAWER } : null}
          // 말할 때 움직이는 그림 (이슈 #92, docs/spec/spec-voice-visual.md): 셸 오른쪽 아래 · 상태바 위, 소리가 나는 동안만. 페르소나 key의 밖 — 바꿔도 이어서
          // + 집중 모드의 갈무리 보기 알약 (상태바가 숨는 동안만, features/capture-view)
          after={
            <>
              {CORNERS.map((Corner, i) => (
                <Corner key={i} off={inertNav} />
              ))}
              {/* 커맨드 센터의 띠 (이슈 #111): 라우트를 감싸지 않고 옆에 선다 — 띠가 바뀌어도 페이지를 다시 그리지 않는다 */}
              {STRIPS.map((Strip, i) => (
                <Strip key={i} off={inertNav} />
              ))}
              <CaptureFocusPill focus={mode.focus && !inertNav} />
              {!inertNav && <NewSituation />}
            </>
          }
        >
          {!mode.focus && !inertNav && <ApiBehind />}
          {/* 갈무리 보기: "갈무리 준비됨"이 아닌 화면은 켬일 때 본문 대신 덮개 (app/capture-ready.ts — 기본이 가림). 시안의 본문(children)은 늘 목업이라 덮지 않는다 */}
          {/* 화면이 그리다 던지면 본문만 안내로 바뀐다 — 셸 · 활동 막대 · 메모는 남는다 (crash.tsx) */}
          {children ?? (
            <ScreenBoundary at={pathname} place="body">
              <CaptureGate ready={ready}>
                <Outlet />
              </CaptureGate>
            </ScreenBoundary>
          )}
        </ShellFrame>)}
      </WidgetBarProvider>
    </FocusModeProvider>
  )
}

// 셸 안의 라우트를 감싸는 자리: 주소에 ?only=<그 화면이 받는 값>이 있으면 셸 없이 (alone.tsx), 아니면 셸 안에
function ShellOrAlone() {
  const { base } = usePersona()
  const { pathname, search } = useLocation()
  const alone = aloneAt(base, pathname, search)
  return alone ? <Alone>{alone}</Alone> : <PersonaFrame />
}

const TOOLS = { Frame: PersonaFrame, pageMap, pieces: PIECES, goes: GOES, SchemaPage, EmptyPage: EmptyContentPage } // 둘 = 앱 꾸러미의 화면이 core의 pages 대신 쓰는 페이지 (foundry PageTools)

// 라우트 묶음. 밖으로 내보내는 까닭: 선언과 견주는 시험이 읽는다 (docs/plan/plan-page-map.md 7절 (나))
// mine = 주소가 가리키는, 사용자가 만든 페르소나. 켠 뒤에 읽으므로 선언에는 없고 그릴 때 더한다 (이슈 #21)
export const screenRoutes = (mine?: PersonaDef) => {
  const lines = routesOf(mine ? { ...ASSEMBLY, personas: [...ASSEMBLY.personas, { def: mine }] } : ASSEMBLY, TOOLS, (shell, dev) => <GonePage bare={!shell} dev={dev} />)
  const draw = (shell: boolean) => lines.filter((r) => r.shell === shell).map((r) => <Route key={r.path} path={r.path} element={r.element} />)
  return (
    <>
      {draw(false)}
      <Route element={<ShellOrAlone />}>{draw(true)}</Route>
    </>
  )
}

function Screens() {
  const { pathname } = useLocation()
  const at = myPersonaIdAt(pathname)
  const mine = usePersonas().find((p) => p.id === at)
  return (
    <SituationLens>
      {/* 갈무리 보기의 주소창: 켬이면 식별자가 든 주소를 촬영용 주소로 바꿔 쓴다 (features/capture-view) */}
      <CaptureAddress />
      {/* 셸 밖 화면이나 셸 자체가 던지면 화면을 덮는 안내 (crash.tsx). 셸 안 화면은 PersonaFrame 안의 경계가 먼저 받는다 */}
      <ScreenBoundary at={pathname} place="cover">
        <MyPersonaGate>
          <Routes>
            {screenRoutes(mine)}
            {situationRoutes(TOOLS)}
          </Routes>
        </MyPersonaGate>
      </ScreenBoundary>
    </SituationLens>
  )
}

// 데이터 라우터 하나에 위의 화면들을 그대로 얹는다 — 고치던 것이 있을 때 화면 이동 · 앞뒤를 막고 묻는 useBlocker가 데이터 라우터에서만 돈다
// (shared/ui/leave.ts, docs/plan/plan-keyword-link-ui.md 받아들이는 조건 6). 읽기(loader)는 쓰지 않는다
const router = createBrowserRouter([{ path: '*', element: <Screens /> }])
// 갈무리 보기: 앱 안 이동이 이력에 넣은 실제 주소 · 켜기 전 이력 칸으로 뒤로 · 앞으로 간 주소를 그 자리에서 촬영용 주소로 덮는다 (React가 다시 그리기 전에 — features/capture-view)
if (EDITION.capture) {
  coverHrefs(router)
  router.subscribe(({ location }) => rewriteAddress(location))
}

// 실제 화면의 폼은 모두 한 라이브러리로 (ui-base.ts — 지금 Vaadin, #142 걸음 5). 폼은 고칠 때 쓸 칸을 다 받아서 쓴다 (CellsProvider — shared/ui/cells.tsx).
// 바깥의 어댑터는 그 길을 안 쓰는 자리(시안의 폼)와 보기가 쓴다
export function App() {
  return (
    <LigandAdapterProvider adapter={FORMS.late}>
      <CellsProvider value={FORMS.ready}>
        <MockProvider off={!EDITION.capture}>
          {/* 갈무리 보기 단축키 — 앱 어디서나 (껍데기 밖 /memo도) */}
          <CaptureShortcut />
          <MyPersonasProvider off={!EDITION.myPersonas || quietPath(window.location.pathname)}>
            <AllPersonas>
              {/* 떠 있는 앱의 페이지는 페르소나가 없다 — 그 페이지에서 다른 화면으로 가는 길도 없어 처음 주소만 본다 */}
              <PersonaPrefsProvider off={quietPath(window.location.pathname)}>
                <HomePiecesProvider value={HOME_PIECES}>
                  <DocSearchProvider value={PIECES.search.docs ?? null}>
                    <BookPieceContext value={PIECES.book ?? null}>
                      <TermsProvider value={EDITION.terms}>
                        {/* 앱 서버에 닿지 못할 때의 안내가 보일 다시 켜는 명령 (foundry ServerDown) */}
                        <ServerCommandProvider value={START_COMMAND}>
                          <SituationsProvider off={quietPath(window.location.pathname)}>
                            <RouterProvider router={router} />
                            <BrunchAsk />
                            {!quietPath(window.location.pathname) && <LoginEnd terms={PIECES.login} />}
                          </SituationsProvider>
                        </ServerCommandProvider>
                      </TermsProvider>
                    </BookPieceContext>
                  </DocSearchProvider>
                </HomePiecesProvider>
              </PersonaPrefsProvider>
            </AllPersonas>
          </MyPersonasProvider>
        </MockProvider>
      </CellsProvider>
    </LigandAdapterProvider>
  )
}
