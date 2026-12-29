import { HELP_IDS, helpDrawer, HelpToggle, NoticeView, ShellFrame, StatusBar, WidgetBarProvider, type Notice, type ShellHelpEntry, type ShellNav, type ShellSide, type SideMemory } from '@madeleine/shell'
import { lazy, Suspense, useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { Content, useData, useRoute, withBase } from 'vitepress-react'
import { browserKey } from '@madeleine/browser-keys'
// 기본 테마 부품 (명세 11-3): 기본 테마 틀(Layout) 없이 돈다 — 문맥은 useData · useRoute(vitepress-react 앱 뿌리)와 부품 갈아 끼우기 문맥(없으면 기본 부품)뿐.
// 내보내지 않는 부품이라 package.json exports의 ./dist/* 경로로 부른다. 기본 테마 입구(vitepress-react/theme)는 부르지 않는다 — base.css 등 전역 CSS가 따라온다
import { VPDocAsideOutline } from 'vitepress-react/dist/client/theme-default/components/VPDocAsideOutline.js'
import { VPSidebarGroup } from 'vitepress-react/dist/client/theme-default/components/VPSidebarGroup.js'
import { VPNavBarSearch } from 'vitepress-react/dist/client/theme-default/components/vp-nav-bar-search.js'
import { COVER_ATTR, COVER_EVENT } from '../../cover.ts'
import type { DocsEdition, DocsLocale, DocsNavItem } from '../../edition.ts'
import type { DocGroup } from './sidebar'
import { personaText, useTabPersona } from './persona'

// 옆 패널 폭을 기억하는 곳 (#198): 문서 목록의 값 하나 'docs' — NeuroLens 앱(apps/core app/side-panel.ts sideWidthOf)과 같은 꼴의 열쇠, 페르소나의 값과는 따로.
// 처음에는 옛 열쇠(모두가 함께 쓰던 값)를 이어받고, 두 번 눌러 되돌리면 빈 글을 적어 처음 폭으로
const SIDE_WIDTH_KEY = browserKey('side-panel.width.docs')
const SIDE_WIDTH_SHARED = browserKey('side-panel.width')
const SIDE_WIDTH: SideMemory = {
  read: () => {
    try {
      return window.localStorage.getItem(SIDE_WIDTH_KEY) ?? window.localStorage.getItem(SIDE_WIDTH_SHARED)
    } catch {
      return null
    }
  },
  keep: (raw) => {
    try {
      window.localStorage.setItem(SIDE_WIDTH_KEY, raw ?? '')
    } catch {
      // 이 탭에서만
    }
  },
}

// 직관 신호 표 (#199): 자료(빌드 때 굳힌 신호 줄 전부)가 커서 그 쪽에서만 따로 읽는다 — 테마 조각에 넣으면 모든 문서 쪽이 받는다.
// 미리 그리기(renderToString)는 나중 조각을 기다리지 못해(그대로 두면 화면이 React 오류 419를 낸다) 지은 HTML에는 빈자리로 두고, 화면에 붙은 뒤 조각을 받아 그린다.
// 표는 작업실에만 있다: 파일이 없는 판에서는 찾기가 빈 목록을 돌려주고 표를 그리지 않는다
const loadSignals = import.meta.glob<{ Signals: () => ReactNode }>('./Signals.tsx')['./Signals.tsx']
const Signals = loadSignals ? lazy(() => loadSignals().then((m) => ({ default: m.Signals }))) : null
const noop = () => () => {}
function LaterSignals() {
  const onScreen = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  )
  return onScreen && Signals ? (
    <Suspense fallback={null}>
      <Signals />
    </Suspense>
  ) : null
}

declare const __PRODUCT_NAME__: string // 제품의 이름 (schemas/product.ts, ../config.ts의 define)
declare const __DOCS_EDITION__: DocsEdition // 이 사이트의 글과 차례 (같은 define). 표를 통째로 부르지 않는다 — 다른 사이트의 줄이 이 사이트의 조각에 실리지 않게

// 문서 쪽 주인의 셸 어댑터 (docs/spec/spec-vitepress-react-host.md 5절 4 · 정할 것 5): NeuroLens의 PersonaFrame처럼
// @madeleine/shell의 ShellFrame에 이 주인의 칸을 채워 넘긴다. 본문 = VitePress React의 <Content />(지금 쪽의 마크다운).
// 칸: 머리 · 활동 막대(문서 고리 + NeuroLens로 가는 고리 — 주인이 아니라 통째 이동) · 옆 패널(문서 묶음) · 상태바 · 위젯 막대(도움말).

// 원문의 쪽 위에 서는 한 줄 (../../drawn.ts): 서버가 쪽을 내줄 때 이 빈 칸에 글을 넣는다. 화면이 붙기 전에 한 번 읽어 두고 그대로 그린다 — 쪽을 옮기거나 덮개를 걷어 다시 그려도 남는다
const DRAWN = typeof document === 'undefined' ? '' : (document.querySelector('.docs-drawn')?.textContent ?? '')

// 판 갈래(../../edition.ts)의 언어 — 쪽의 언어 열쇠('root' · 'ko')로 찾는다. 모르면 뿌리
const EDITION = __DOCS_EDITION__
const LOCALES = EDITION.locales
const keyOf = (l: DocsLocale) => l.dir || 'root'
const localeOf = (key: string) => LOCALES.find((l) => keyOf(l) === key) ?? LOCALES[0]
const atOf = (l: DocsLocale) => (l.dir ? `${l.dir}/` : '')
const named = (text: string) => text.replaceAll('{name}', __PRODUCT_NAME__)

// 활동 막대: 위 = 이 주인의 쪽(그 언어 안), 아래 = 앱(주인 core)으로 가는 고리 — 누르면 문서 통째 이동 (theme/index.ts)
function nav(l: DocsLocale): ShellNav {
  const w = l.words
  const link = (to: string) => ({ key, label, icon, end }: DocsNavItem) => ({ key, to, end, label: named(label), icon, ready: true })
  return {
    appName: `${__PRODUCT_NAME__} ${w.docs}`,
    home: { to: withBase(`/${atOf(l)}`), title: w.home },
    identity: { kind: 'mark', badge: w.badge, label: w.docs },
    activities: w.top.map((i) => link(i.to.startsWith('/') ? i.to : withBase(`/${atOf(l)}${i.to}`))(i)),
    endActivities: w.end.map((i) => link(i.to)(i)),
    note: w.note,
  }
}

// 언어 바꾸기: 지금 쪽의 다른 언어 짝으로. 짝이 없으면 그 언어의 첫 쪽 (짝 목록은 ../config.ts의 langPages). 언어가 하나면 없다
function LangSwitch({ here, relativePath, missing }: { here: DocsLocale; relativePath: string; missing: boolean }) {
  const { theme } = useData<{ langPages?: Record<string, string[]> }>()
  if (LOCALES.length < 2) return null
  const rest = missing ? '' : relativePath.slice(atOf(here).length).replace(/\.md$/, '').replace(/(^|\/)(index|README)$/, '')
  return (
    <nav className="docs-langs" aria-label="Language">
      {LOCALES.map((l, i) => {
        const sep = i ? <span aria-hidden="true"> | </span> : null
        if (l === here)
          return (
            <span key={keyOf(l)}>
              {sep}
              <span lang={l.lang} aria-current="true">
                {l.label}
              </span>
            </span>
          )
        const page = theme.langPages?.[keyOf(l)]?.includes(rest) ? rest : ''
        return (
          <span key={keyOf(l)}>
            {sep}
            <a href={withBase(`/${atOf(l)}${page}`)} lang={l.lang} hrefLang={l.lang}>
              {l.label}
            </a>
          </span>
        )
      })}
    </nav>
  )
}

// 없는 문서 (docs/plan/plan-notice-pages.md 5절 · 정할 것 7): 기본 글("404 Page Not Found") 대신 안내 쪽의 한 모양으로, 쪽의 언어로.
// 다음 걸음 = 그 언어의 첫 쪽 · 다른 언어의 첫 쪽 · 검색 창 열기. 요청하지 않는다 (문서 쪽은 connect-src 'none')
const MISSING = {
  ko: { title: '없는 문서입니다', why: '주소가 바뀌었거나 이 언어로는 아직 쓰지 않은 문서입니다.', home: '문서 첫 쪽으로', search: '검색 (⌘K)' },
  en: { title: 'Page not found', why: 'The address may have changed, or this page is not written in English yet.', home: 'Docs home', search: 'Search (⌘K)' },
} as const
const langOf = (l: DocsLocale) => (l.lang.toLowerCase().startsWith('ko') ? 'ko' : 'en')
const openSearch = () => document.querySelector<HTMLButtonElement>('.docs-search button')?.click()
export function missingNotice(here: DocsLocale, locales: readonly DocsLocale[] = LOCALES, base: (path: string) => string = withBase): Notice {
  const lang = langOf(here)
  const w = MISSING[lang]
  return {
    id: 'docs-404',
    place: 'body',
    icon: 'book',
    title: w.title,
    why: w.why,
    steps: [
      { kind: 'link', to: base(`/${atOf(here)}`), label: w.home },
      ...locales.filter((l) => l !== here).map((l) => ({ kind: 'link', to: base(`/${atOf(l)}`), label: l.label }) as const),
      { kind: 'button', label: w.search, press: openSearch },
    ],
    lang,
  }
}

// 지은 판의 404.html은 한 장(뿌리 언어로 미리 그림)이라 쪽의 언어 열쇠가 늘 뿌리다 → 없는 문서에서는 주소의 앞머리로 언어를 고른다 (안내 · 언어 바꾸기 · 활동 막대 · 옆 패널 · 도움말 모두).
// 미리 그린 글과 처음 그린 글이 같게, 주소는 그린 뒤에 읽는다
export function localeAt(path: string, locales: readonly DocsLocale[] = LOCALES, base: (path: string) => string = withBase): DocsLocale {
  return locales.find((l) => l.dir && `${path}/`.startsWith(base(`/${l.dir}/`))) ?? locales[0]
}
const noPath = () => () => {}
function useLocale(localeIndex: string, missing: boolean): DocsLocale {
  const path = useSyncExternalStore(
    noPath,
    () => window.location.pathname,
    () => null,
  )
  return missing && path ? localeAt(path) : localeOf(localeIndex)
}

// 옆 패널 몸 = 기본 테마의 사이드바 묶음 (명세 11-3 3). VPSidebar(틀 — fixed 자리 · 열고 닫기 · useLayout)는 쓰지 않고
// 그 안의 VPSidebarGroup → VPSidebarItem만 셸 옆 패널(aside.side-panel) 안에 그린다. 묶음 제목 · 접고 펴기(collapsed 값) · 지금 쪽(is-active · aria-current) ·
// 고리(VPLink — base를 붙인 보통 <a>, 누르면 VitePress React 라우터가 가로챈다)는 그 부품 그대로. 모양 맞춤은 docs.css "옆 패널"
function DocsSide({ groups }: { groups: DocGroup[] }) {
  // 긴 제목은 한 줄 말줄임이라(docs.css) 글 전체를 고리의 title로 (전의 SideLink title과 같은 뜻). VPSidebarItem은 title을 받지 않아 그린 뒤 붙인다
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    box.current?.querySelectorAll<HTMLAnchorElement>('a.link').forEach((a) => {
      a.title = a.textContent?.trim() ?? ''
    })
  }, [groups])
  return (
    <div className="docs-sidebar" ref={box}>
      <VPSidebarGroup items={groups} />
    </div>
  )
}

// 도움말: 언어마다 한 벌. 처음 그린 것을 언어별로 기억한다
const helpDrawers = new Map<string, ReturnType<typeof helpDrawer>>()
function helpOf(l: DocsLocale) {
  let drawer = helpDrawers.get(keyOf(l))
  if (!drawer) {
    const entry: ShellHelpEntry = {
      id: 'host',
      title: l.words.help.title,
      body: (
        <>
          {l.words.help.body.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </>
      ),
    }
    drawer = helpDrawer([entry])
    helpDrawers.set(keyOf(l), drawer)
  }
  return drawer
}

// 갈무리 보기로 덮인 동안 (../../cover.ts가 켜고 끈다)
const onCover = (tell: () => void) => {
  window.addEventListener(COVER_EVENT, tell)
  return () => window.removeEventListener(COVER_EVENT, tell)
}
const useCovered = () =>
  useSyncExternalStore(
    onCover,
    () => document.documentElement.hasAttribute(COVER_ATTR),
    () => false,
  )

// 덮인 동안에는 본문 · 옆 패널 · 검색을 그리지 않는다 — 감추기만 하면 쪽 안 찾기와 화면 읽기에 남는다
export default function Layout() {
  return useCovered() ? null : <DocsLayout />
}

function DocsLayout() {
  const { site, theme, page, frontmatter, localeIndex } = useData<{ sidebar?: DocGroup[] }>()
  const locale = useLocale(localeIndex, page.isNotFound === true)
  // 없는 문서에서 고른 언어가 쪽의 언어 열쇠와 다르면 문서 목록도 그 언어의 것으로
  const groups = (keyOf(locale) === localeIndex ? undefined : (site.locales[keyOf(locale)]?.themeConfig as { sidebar?: DocGroup[] } | undefined)?.sidebar) ?? theme.sidebar ?? []
  const w = locale.words
  const route = useRoute()
  const persona = useTabPersona(route.query)
  const side: ShellSide = { label: w.side, body: <DocsSide groups={groups} />, width: SIDE_WIDTH }
  // 목차 aside는 절 제목(h2 · h3)이 있는 쪽에만 (기본 테마 useLayout의 hasAside와 같은 뜻 — page.headers가 비면 없음)
  const hasOutline = !page.isNotFound && (page.headers?.length ?? 0) > 0
  // 포크 문제: 다른 쪽의 절로 가는 SPA 이동(검색 결과 · `/docs/x#절` 고리)에서 라우터는 새 쪽을 상태에 넣자마자 절을 찾는다
  // (node_modules/vitepress-react/dist/client/app/router.js 29 ~ 46 · 49 ~ 57) — React가 아직 그리기 전이라 못 찾고 맨 위로 간다.
  // 새 쪽을 그린 뒤(이 효과) 주소의 # 절을 한 번 더 찾아 옮긴다. 같은 쪽 안의 # 이동은 라우터가 바로 옮기므로 쪽 경로가 바뀔 때만
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1))
    // 제목의 id는 프로그램이 한글을 풀어서(NFKD) 짓는다 — 모아 쓴 글자로 적은 주소(앱의 고리 · 손으로 적은 것)도 찾게
    if (id) (document.getElementById(id) ?? document.getElementById(id.normalize('NFKD')))?.scrollIntoView()
  }, [route.path])
  const terms = EDITION.terms
  return (
    <WidgetBarProvider drawerId={HELP_IDS.drawerId} buttonId={HELP_IDS.buttonId}>
      <ShellFrame
        header={{
          title: `${__PRODUCT_NAME__} · ${w.docs}`,
          // 가운데 칸 = 로컬 검색 (NeuroLens에서 전역 검색이 앉는 자리). 단추 + 창은 기본 테마 그대로, 단축키 ⌘K · Ctrl+K · '/'
          center: <VPNavBarSearch className="docs-search" />,
          end: (
            <>
              <LangSwitch here={locale} relativePath={page.relativePath} missing={page.isNotFound === true} />
              {terms && (
                <span className="docs-persona">
                  {personaText(persona)}
                </span>
              )}
            </>
          ),
        }}
        nav={nav(locale)}
        side={side}
        status={terms ? <StatusBar items={<span className="status-bar__item">주소 주인 docs-server · /docs/</span>} end={page.relativePath || w.noPage} /> : <StatusBar />}
        widgets={{ items: <HelpToggle />, drawer: helpOf(locale) }}
        personaKey={persona ?? undefined}
      >
        {EDITION.draft && <p className="docs-drawn">{DRAWN}</p>}
        {/* 본문 + 목차 aside (명세 11-3 6): aside는 본문 칸(.main) 안 오른쪽 — 셸의 오른쪽 칸(--rightside-w, 위젯 막대 자리)은 쓰지 않는다.
            위에 붙어 따라오고(sticky), 좁은 창에서는 숨는다 (docs.css "목차 aside") */}
        <div className="docs-page">
          {/* 직관 신호 표 (#199): 머리에 `signals: true`가 있는 쪽만 본문 아래에 — 본문과 같은 article 안이라 표 · 제목 모양(docs.css)을 함께 입는다 */}
          {page.isNotFound ? (
            // article이 아닌 칸: 본문 글의 고리 · 제목 모양(docs.css의 article 규칙)을 입지 않는다
            <div className="docs-missing">
              <NoticeView key={keyOf(locale)} notice={missingNotice(locale)} />
            </div>
          ) : frontmatter.signals ? (
            <article>
              <Content />
              <LaterSignals />
            </article>
          ) : (
            <Content as="article" />
          )}
          {hasOutline && (
            <aside className="docs-aside">
              <VPDocAsideOutline key={route.path} />
            </aside>
          )}
        </div>
      </ShellFrame>
    </WidgetBarProvider>
  )
}
