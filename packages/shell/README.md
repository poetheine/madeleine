# @madeleine/shell

Madeleine의 셸(머리 · 활동 막대 · 옆 패널 · 위 줄 · 상태바 · 위젯 막대)을 React 앱끼리 함께 쓰는 패키지다. 지금 어떻게 생겼는지를 한 장으로 적는다. 어떻게 옮겼는지와 정한 것의 기록은 `docs/plan/plan-shell-package.md`(이슈 #100)에 있다.

- **React 패키지다.** 웹 컴포넌트는 2단계의 생각으로만 적혀 있고 만들지 않았다 (기획안 13절)
- **빌드가 없다.** 쓰는 앱이 소스(`src/index.ts`)를 바로 묶는다. 그래서 같은 작업 공간 안에서만 쓴다
- **쓰는 앱은 지금 하나다**: `apps/core`. 두 번째 앱이 생기면 이 문서의 "다른 앱에서 쓰기"를 실제로 확인하게 된다

## 한 줄

셸은 **틀만 안다.** 무엇을 보여 줄지는 쓰는 앱이 전부 넘긴다.

## 앱 · 셸 · 페이지의 관계

```
apps/core/src/app/main.tsx
  └ CSS를 차례대로 불러옴 (아래 "CSS 차례")

apps/core/src/app/App.tsx
  └ 라우터를 만듦 (셸은 라우터를 만들지 않는다)
      └ <WidgetBarProvider>           ← 위젯 막대의 상태
          └ PersonaFrame              ← 앱과 셸이 만나는 어댑터, 이 한 곳
              └ <ShellFrame …>        ← @madeleine/shell
                  ├ header   앱이 넘김: 타이틀 · 가운데(전역 검색) · 오른쪽 끝
                  ├ nav      앱이 넘김: 활동 막대의 항목 · 페르소나 · 설정 메뉴
                  ├ side     앱이 넘김: 옆 패널의 이름 · 범위 · 내용
                  ├ topBar   앱이 넘김: 위 줄의 내용
                  ├ status   앱이 넘김: 상태바
                  ├ widgets  앱이 넘김: 위젯 막대의 단추 · Drawer
                  └ children 앱이 넘김: 본문 = <Outlet /> (주소에 맞는 페이지)
                        └ pages/* (책 · 키워드 · 링크 · 세션 · 에이전트 공간 …)
```

화면에 놓이는 차례는 `ShellFrame`이 정한다.

```
before
TopHeader                      (집중 모드에서도 그 자리)
┌ div.shell ─────────────────────────────────────┐
│ ActivityBar │ aside.side-panel │ main.main      │
│             │                  │  ├ .top-bar    │
│             │                  │  └ children    │
└─────────────────────────────────────────────────┘
div.shell-status
WidgetDrawer · WidgetBar       (오른쪽 끝)
after
```

## ShellFrame이 받는 칸

칸을 안 주면 그 자리도 없다. 페르소나가 없는 앱은 `personaKey`와 페르소나 메뉴를 안 주면 된다.

| 칸 | 넘기는 것 | 안 주면 |
|---|---|---|
| `header` | 타이틀 · 가운데 · 오른쪽 끝 | 머리는 서고, 타이틀은 비어 있다 |
| `nav` | 활동 막대의 항목 (`ShellNav`) | 막대 칸이 없다 |
| `side` | 옆 패널의 이름 · 범위 · 내용 (`ShellSide`) | 옆 패널 칸이 없다 |
| `topBar` | 위 줄의 내용 | 위 줄 자리가 없다 |
| `status` | 상태바 (보통 `<StatusBar>`) | 그 자리가 없다 |
| `widgets` | 위젯 막대의 단추 · Drawer (`ShellWidgets`) | 둘 다 없다 |
| `children` | 본문 | 빈 본문 |
| `before` · `after` · `wrap` | 틀 앞뒤에 놓을 것 · 몸을 감쌀 것 | 없음 |
| `focus` | 집중 모드 (`ShellFocus`) | 집중 모드 없음, 늘 펼침 |
| `personaKey` | `div.shell`의 `data-persona` | 표지 없음 |
| `inertNav` | 활동 막대 · 옆 패널을 눌러도 아무 일 없게 | 평소대로 |

정확한 타입은 `src/ui/ShellFrame.tsx`의 `ShellFrameProps`가 원본이다.

## 앱의 어디가 셸을 부르나

`apps/core` 기준이다 (기획자 시안 `apps/dev/plan/`은 뺐다).

| 자리 | 쓰는 것 | 무엇을 하나 |
|---|---|---|
| `app/main.tsx` | CSS 넷 | 스타일 |
| `app/App.tsx` (`PersonaFrame`) | `ShellFrame` · `WidgetBarProvider` | **어댑터** — 칸을 채워 넘긴다 |
| `widgets/activity-bar` | `ShellNav` · `ShellActivity` 등 타입 | 활동 막대의 항목을 만든다 |
| `widgets/status-bar` | `StatusBar` | 상태바를 만든다 |
| `widgets/widget-bar` | `WidgetToggle` · `useWidgetBar` · `ShellDrawer` | 공통 메모의 단추 · Drawer |
| `app/personas/*` | `SideGroup` · `SideLink` | 옆 패널의 묶음과 고리. 고른 줄은 앱이 `active`로 정한다 |
| `pages/agents` | `PageWidgets` · `PageDrawer` · `usePageDrawer` | 페이지가 자기 위젯 · Drawer를 건다 |
| `widgets/control-bar` | `OpenTabs` · `PageDrawer` | 위 탭 줄과 거기서 내려오는 서랍 |
| `widgets/message-flow` | `OpenTabs` | 메시지의 처리 과정 |
| `pages/dev-shell-bare` | 거의 전부 | 페르소나 없는 모양의 시험 화면 (개발 때만) |

**페이지는 `ShellFrame`을 부르지 않는다.** 페이지가 셸에 닿는 길은 훅과 작은 부품뿐이다: `PageWidgets` · `PageDrawer` · `usePageDrawer`(페이지 위젯과 서랍) · `OpenTabs`(누르면 열리는 탭 줄) · `useWidgetBar`(위젯 막대의 상태) · `HelpToggle` · `helpDrawer`(도움말 칸).

## 패키지가 지키는 것

`apps/core/test/shell-bare.test.ts`의 "패키지 지킴"이 `src/`를 주석까지 훑어 지킨다.

- 서버에 묻지 않는다 — 요청 · 알림 연결이 없다
- 빌드 환경 값 · 열쇠 · 저장소(브라우저에 기억하는 것)의 열쇠 이름을 갖지 않는다. 기억할 열쇠는 쓰는 앱이 준다
- 라우터는 `src/router.ts` 한 파일에서만 부른다. 셸은 라우터를 만들지 않고, 앱이 만든 라우터 안에서 그려진다
- 아이콘은 부품이 아니라 이름으로 받는다 — 그림은 `@madeleine/icons`의 자료에서 온다
- 셸이 그리는 것은 모두 이 패키지의 것이다 — UI 라이브러리를 부르지 않는다 (이슈 #142)
- React · react-router는 peer 의존이다 — 앱과 한 벌을 같이 쓴다.
- 메뉴는 브라우저의 popover를 쓴다 (Firefox는 125부터)

## CSS 차례

쓰는 앱이 이 차례로 불러온다. 차례가 바뀌면 겉모습이 달라진다 (기획안 6-2절).

1. `@madeleine/shell/tokens.css` — 토큰
2. `@madeleine/shell/shell.css` — 셸의 틀
3. `@madeleine/shell/base.css` — 바탕
4. `@madeleine/shell/ligand.css` — ligand 부품의 맞춤
5. 앱 자신의 CSS

## 파일

| 자리 | 든 것 |
|---|---|
| `src/index.ts` | 밖으로 내보내는 것 전부 |
| `src/ui/` | `ShellFrame` · `TopHeader` · `StatusBar` · `ActivityBar` · `WidgetBar` · `WidgetDrawer` · `WidgetToggle` · `PageWidgets` · `PageDrawer` · `OpenTabs` · `Help` · `SidePanel` · `Menu`와 그것을 쓰는 `PersonaMenu` · `SettingsMenu` |
| `src/model/` | 위젯 막대의 상태 (`useWidgetBar`) · 되살린 값 다루기 |
| `src/router.ts` | 라우터를 부르는 단 한 곳 |

## 다른 앱에서 쓰기

아직 해 본 앱은 없다. 패키지가 요구하는 것은 다음과 같다.

1. 작업 공간 의존으로 `@madeleine/shell`을 더하고 peer 의존 한 벌을 맞춘다
2. 앱의 시작 파일에서 CSS를 위 차례로 불러온다.
3. 앱이 라우터를 만든다
4. 어댑터 하나를 쓴다 — `WidgetBarProvider` 안에서 `ShellFrame`에 그 앱의 칸을 채워 넘긴다. 본보기는 `apps/core/src/app/App.tsx`의 `PersonaFrame`, 페르소나 없는 모양은 `pages/dev-shell-bare`

## 템플릿 · 라우터 뷰 방식과 다른 점

흔한 방식에서는 레이아웃 템플릿이 메뉴와 머리의 내용을 스스로 알고, 가운데에 라우터 뷰를 둔다. 여기서는 그 앎이 틀 밖에 있다.

| | 레이아웃 템플릿 + 라우터 뷰 | 이 패키지 |
|---|---|---|
| 메뉴 · 머리의 내용을 아는 쪽 | 레이아웃 | 쓰는 앱 (칸으로 넘김) |
| 라우터를 가진 쪽 | 레이아웃이 라우터 뷰를 품음 | 앱 — 본문(`<Outlet />`)도 앱이 `children`으로 넘김 |
| 자료를 가져오는 쪽 | 레이아웃이 가져오기도 함 | 앱만. 셸은 요청이 없다 |
| 다른 앱에서 다시 쓰기 | 레이아웃을 복사하거나 갈라 냄 | 어댑터 하나를 새로 씀 |

라우터 뷰가 없어진 것은 아니다. 그 자리의 주인이 틀에서 앱으로 옮겨졌다.
