import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { browserKey } from '@madeleine/browser-keys'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitepress-react'
import { anchors } from './anchors.ts'
import { autolinkFirst } from './autolink-first.ts'
import { PRODUCT_NAME } from '../../../schemas/product.ts'
import { COVER_ATTR, COVER_EVENT, COVER_TEXT, installCover } from '../cover.ts'
import { FRONTMATTER, FS_ALLOW, imagesInside, textOnly } from '../guard.ts'
import { checkPlan, hasBracket, isShipped, type Mode } from '../make.ts'
import { DOCS_EDITION, type DocsEdition, type DocsLocale } from '../edition.ts'
import { SITES } from '../sites.ts'
import type { DocGroup, DocLink } from './theme/sidebar.ts'

// 셸 하나, 바탕 둘 — 문서 쪽 주소 주인 (이슈 #114, docs/spec/spec-vitepress-react-host.md 5절 · 6-2).
// VitePress React가 `/docs/` 앞머리의 주인이 되어 docs/ 글을 그대로 읽고, @madeleine/shell 틀(theme/Layout.tsx) 안에 그린다.
// 지금 문서 사이트(docs/.vitepress/config.mts, Vue)는 고치지 않는다 — 옆 패널 묶음은 그 파일의 GROUPS · 제목 규칙과 같은 결로 여기서 다시 만든다.

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO = join(HERE, '../../..')
// 지을 때만 ../build.ts가 넘긴다: 판(committed · folder, 기본값 없음) · 글의 자리 · 뺄 글 · 통째로 뺄 폴더 · 실을 파일의 목록 · 앞머리와 화면 글(책의 사이트, ../books.ts). 개발 서버에는 없다 — 쓰는 중인 글도 보인다
declare global {
  var __DOCS_BUILD__: { mode: Mode; src: string; skip: string[]; skipDirs: string[]; committed: string[]; prefix?: string; edition?: DocsEdition } | undefined
}
const BUILD = globalThis.__DOCS_BUILD__
if (BUILD) checkPlan(BUILD.mode, BUILD) // 판이 없거나 목록이 빠졌으면 여기서 멈춘다
const DOCS = BUILD?.src ?? join(REPO, SITES[0].src)
const PREFIX = BUILD?.prefix ?? SITES[0].prefix
const EDITION = BUILD?.edition ?? DOCS_EDITION // 넘겨받은 것이 있으면 책의 사이트다
// 직관 신호 표(theme/Signals.tsx)는 우리 문서에만 있다 — 파일이 없는 판 · 책의 사이트에서는 표도 목차 줄도 없다 (docs/security/security-book-reading.md BK2)
const BOOK = EDITION !== DOCS_EDITION
const SIGNALS = !BOOK && existsSync(join(HERE, 'theme/Signals.tsx'))
const noSignals: Plugin = { name: 'docs-server:no-signals', enforce: 'pre', load: (id) => (id.endsWith('/theme/Signals.tsx') ? 'export const Signals = () => null' : null) }
// 갈아 끼우는 원본: packages/shell/src/router.ts → 이 어댑터
const ROUTER_ADAPTER = join(HERE, 'theme/shell-router.tsx')

// 글(docs/*.md)이 JSX로 바뀌면 `react/jsx-runtime`을 부른다. 그런데 srcDir가 이 앱 밖(docs/)이라 그 자리에서는 pnpm이 react를 찾지 못한다
// (Vue 문서 사이트는 vitepress가 저장소 맨 위 node_modules에 있어 닿는다). 빌드가 "failed to resolve import react/jsx-runtime"으로 멈춘다.
// → docs/ 안의 글이 부르는 react · react-dom만 이 앱의 자리에서 찾은 것처럼 푼다 (같은 react 한 벌 — 미리 그리기의 바깥 처리도 Vite가 그대로 정한다)
const APP_IMPORTER = join(HERE, 'theme/index.ts')
function reactFromApp(): Plugin {
  return {
    name: 'docs-server:react-from-app',
    enforce: 'pre',
    // 빌드에서만: 개발 서버는 미리 묶은 react를 맨 이름(react/jsx-runtime)으로 찾는다 — 여기서 파일 경로로 풀면 미리 묶기를 비켜 CJS가 그대로 가 깨진다
    // (개발 서버 쪽은 theme/index.ts 머리의 두 줄이 맡는다)
    apply: 'build',
    resolveId(id, importer, options) {
      // Vite의 id는 Windows에서도 /로 적힌다
      if (!importer || !importer.startsWith(`${DOCS.split(sep).join('/')}/`) || !/^react(-dom)?(\/|$)/.test(id)) return null
      return this.resolve(id, APP_IMPORTER, { ...options, skipSelf: true })
    },
  }
}

// 개발 서버가 파일로 내주는 자리를 좁힌다 (NeuroLens vite.config.ts의 fs.allow와 같은 뜻).
// VitePress React는 자기 config 훅에서 server.fs.allow에 저장소 전체(searchForWorkspaceRoot)를 더하고(포크 src/node/plugin.ts 179 ~ 186),
// config 훅의 배열은 합쳐지기만 해서 넘긴 값으로는 좁혀지지 않는다 → 맨 뒤(post) 훅에서 값을 바꿔 놓는다.
// 이것 없이 `/docs/@id/<저장소>/package.json?import` · `/docs/@id/<저장소>/apps/core/vite.config.ts`가 200.
// Vite의 fs.deny 기본값(.env · *.pem 등)은 건드리지 않는다
function narrowFsAllow(): Plugin {
  return {
    name: 'docs-server:narrow-fs-allow',
    enforce: 'post',
    config(config) {
      config.server ??= {}
      config.server.fs ??= {}
      config.server.fs.allow = [...FS_ALLOW] // 목록은 ../guard.ts — mount.ts의 앞 검사와 같은 것
    },
  }
}

// 검색 창의 CSS를 이 테마의 것으로 갈아 끼운다 (명세 11-3 1).
// 기본 테마의 검색 창(components/local-search.js)이 스스로 부르는 vp-local-search.scoped.css는 이름만 scoped이고 실제로는 전역 클래스다
// (`.shell` · `.title` · `.input` · `.actions` · `.backdrop` …, data-v 속성 없음). 그대로 들이면 `.shell { display: flex; width: min(100vw - 3.75rem, 56.25rem); margin: 4rem auto … }`이
// @madeleine/shell의 셸 틀(div.shell)을 덮어 문서 쪽 셸 칸이 무너진다 → 같은 규칙을 창 뿌리(.overlayRoot) 아래로 가둔 theme/local-search.css를 대신 읽힌다.
// 포크 · 설치본은 고치지 않는다. 개발 서버 · 빌드 모두 이 파일 id를 load로 읽으므로 두 길에 같이 걸린다 (vitepress-react는 미리 묶기에서 빠져 있다 — 포크 plugin optimizeDeps.exclude)
const LOCAL_SEARCH_CSS = join(HERE, 'theme/local-search.css')
function scopedLocalSearchCss(): Plugin {
  return {
    name: 'docs-server:scoped-local-search-css',
    enforce: 'pre',
    load(id) {
      if (!/\/vitepress-react\/dist\/client\/theme-default\/styles\/components\/vp-local-search\.scoped\.css(\?|$)/.test(id)) return null
      this.addWatchFile(LOCAL_SEARCH_CSS)
      return readFileSync(LOCAL_SEARCH_CSS, 'utf-8')
    },
  }
}

// 제목 = 문서의 첫 "# " 줄, 앞의 종류 표시("설계 메모: " · "명세: " …)는 뺀다 (묶음 이름이 말해 준다 — Vue 설정과 같은 규칙)
const titleOf = (file: string) => {
  let h1 = ''
  try {
    h1 = readFileSync(join(DOCS, file), 'utf-8').match(/^# (.+)$/m)?.[1] ?? ''
  } catch {
    // 못 읽으면 파일 이름
  }
  return (h1 || file.replace(/\.md$/, '')).replace(/^(설계 메모|설계 · 구현|명세|조사 · 로드맵 초안|조사|기획안)\s*:\s*/, '')
}
// 빌드가 깨지는 글만 뺀다 (명세 3-3 · 9-2) — docs/ 기준 경로. 옆 패널에서도 뺀다 (없는 쪽으로 가는 고리가 되지 않게)
// 지금은 없다: 하나 있던 plan/plan-neurolens-entrance.md(자동 고리 `<https://…/>`가 `/>`로 끝나 JSX 요소로 읽힘)는
// 주소를 꺾쇠가 아니라 백틱으로 감싸면 피할 수 있다
// 쓰는 사이트를 지을 때는 커밋하지 않은 글이 여기에 든다 — 쪽 · 옆 패널 · 검색 색인이 모두 이 목록을 본다 (docs/security/security-docs-on-site.md DS6)
const EXCLUDE: string[] = BUILD?.skip ?? []
const asGlob = (file: string) => file.replace(/[\\()[\]{}*?!+@|]/g, '\\$&') // 이름을 무늬로 읽지 않게
// 프로그램이 글을 찾는 검색은 고리를 따라간다 — 지을 때는 넘겨받은 목록 밖의 것을 모두 뺀다. 대괄호 이름의 글은 판과 상관없이 늘 (개발 서버도)
const SRC_EXCLUDE = [...EXCLUDE.map(asGlob), ...(BUILD?.skipDirs ?? []).map((d) => `${asGlob(d)}/**`), '**/*\\[*', '**/*\\]*', '**/*\\[*/**', '**/*\\]*/**']
// 옆 패널 · 제목이 읽는 글: 지을 때는 넘겨받은 목록에서만(쪽 수 검사와 같은 목록), 개발 서버는 폴더에서
const LISTED = BUILD && BUILD.committed.filter(isShipped).filter((f) => !EXCLUDE.includes(f))
const mdIn = (dir: string) =>
  LISTED
    ? LISTED.filter((f) => (dir ? f.startsWith(`${dir}/`) && !f.slice(dir.length + 1).includes('/') : !f.includes('/'))).map((f) => f.slice(dir ? dir.length + 1 : 0)).sort()
    : existsSync(join(DOCS, dir))
      ? readdirSync(join(DOCS, dir))
          .filter((f) => f.endsWith('.md') && !hasBracket(f) && !EXCLUDE.includes(dir ? `${dir}/${f}` : f))
          .sort()
      : []

// 옆 패널 자료: 고리는 base 없는 주소(`/spec/…`) — 화면이 withBase로 `/docs/`를 붙인다 (base를 바꿔도 이 자료는 그대로)
const item = (path: string): DocLink => ({ text: titleOf(path), link: `/${path.replace(/\.md$/, '')}` })
// 언어마다 한 벌 (판 갈래 ../edition.ts): 첫 묶음 = 그 언어의 첫 쪽 + 맨 위 글(정한 차례, 나머지는 이름 차례), 그 뒤 = 폴더 묶음
const { locales: LOCALES, order: ORDER, groups: GROUPS } = EDITION
const ROOT_LOCALE = LOCALES[0]
const keyOf = (l: DocsLocale) => l.dir || 'root'
const atOf = (l: DocsLocale) => (l.dir ? `${l.dir}/` : '')
// 원문의 장: 제목 맨 앞의 수('6장 …'). 수가 없는 글은 장들의 뒤에 이름 차례로
const chapterOf = (file: string) => Number(/^\s*(\d+)\s*장/.exec(titleOf(file))?.[1] ?? Infinity)
const rank = (f: string) => {
  const i = ORDER.indexOf(f.replace(/\.md$/, ''))
  return i < 0 ? ORDER.length : i
}
const topOf = (l: DocsLocale) =>
  mdIn(l.dir)
    .filter((f) => f !== 'README.md' && f !== 'index.md')
    .map((f) => ({ f, at: EDITION.draft ? chapterOf(`${atOf(l)}${f}`) : rank(f) }))
    .sort((a, b) => (a.at === b.at ? 0 : a.at - b.at) || (a.f < b.f ? -1 : a.f > b.f ? 1 : 0))
    .map(({ f }) => f)
function sidebar(l: DocsLocale): DocGroup[] {
  const at = atOf(l)
  return [
    // collapsed: false — 접힘 아이콘은 이 값이 있는 묶음에만 그려진다. 값이 없어도 제목을 누르면 접혀서(포크의 VPSidebarItem) 아이콘 없이 접히던 것 (#204 15-2 2)
    { text: l.words.first, collapsed: false, items: [{ text: l.words.index, link: `/${at}` }, ...topOf(l).map((f) => item(`${at}${f}`))] },
    ...GROUPS.map(({ dir, text, collapsed, recent }) => {
      const files = mdIn(`${at}${dir}`)
      return { text, collapsed: collapsed ?? false, items: (recent ? files.reverse() : files).map((f) => item(`${at}${dir}/${f}`)) }
    }).filter((g) => g.items.length),
  ]
}
// 언어 바꾸기가 짝 쪽을 찾는 목록: 언어마다 그 언어 뿌리에서 본 쪽 이름 ('' = 첫 쪽). 언어가 하나면 없다
const langPages = () =>
  Object.fromEntries(LOCALES.map((l) => [keyOf(l), ['', ...topOf(l).map((f) => f.replace(/\.md$/, '')), ...GROUPS.flatMap(({ dir }) => mdIn(`${atOf(l)}${dir}`).map((f) => `${dir}/${f.replace(/\.md$/, '')}`))]]))
const named = (text: string) => text.replaceAll('{name}', PRODUCT_NAME)
const titleIn = (l: DocsLocale) => `${PRODUCT_NAME} ${l.words.docs}`
const themeIn = (l: DocsLocale) => ({ sidebar: sidebar(l), outline: { level: [2, 3] as [number, number], label: l.words.outline } })
const searchLocales = Object.fromEntries(LOCALES.flatMap((l) => (l.words.search ? [[keyOf(l), { translations: l.words.search }]] : [])))

// 갈무리 보기의 덮개 (../cover.ts): 쪽 머리의 맨 앞에 서는 파일 하나. 인라인은 응답의 정책이 막으므로 파일로 낸다.
// 덮개를 끈 판에서도 이 파일은 낸다 — 검색 단추의 ⌘ 글자 고르기가 여기 있다 (열쇠가 null이면 덮지 않는다)
const TITLE = titleIn(ROOT_LOCALE)
const COVER_TITLE = titleIn(DOCS_EDITION.locales[0]) // 덮인 동안의 창 제목은 어느 사이트에서나 우리 문서의 것 — 책을 연 것이 드러나지 않게 (BK7)
const COVER = `(${installCover.toString()})(${[EDITION.cover ? browserKey('capture-view') : null, COVER_ATTR, COVER_EVENT, COVER_TEXT, COVER_TITLE].map((v) => JSON.stringify(v)).join(',')})\n`
const COVER_FILE = `assets/cover.${createHash('sha256').update(COVER).digest('hex').slice(0, 8)}.js`

export default defineConfig({
  lang: ROOT_LOCALE.lang,
  title: TITLE,
  description: named(ROOT_LOCALE.words.description),
  // 언어가 둘 이상인 판만: 뿌리 + 폴더 하나씩 (글과 폴더는 옮기지 않는다 — ko/의 글이 /docs/ko/…)
  ...(LOCALES.length > 1 && {
    locales: Object.fromEntries(LOCALES.map((l) => [keyOf(l), { label: l.label, lang: l.lang, ...(l.dir && { link: `/${l.dir}/` }), title: titleIn(l), description: named(l.words.description), themeConfig: themeIn(l) }])),
  }),

  // 창 아이콘: 앱과 같은 파일(apps/core/public/favicon.svg — 같은 출처의 맨 위). 없으면 브라우저가 /favicon.ico를 찾아 404가 콘솔에 남는다 (#204 15-2 1)
  head: [['link', { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }]],

  srcDir: DOCS,
  base: PREFIX,
  // 빌드가 깨지는 쪽만 뺀다 (명세 3-3, 위 EXCLUDE의 까닭)
  srcExclude: SRC_EXCLUDE,
  // docs/ 아래의 config.* 파일을 층층 설정으로 읽지 않는다 (docs/.vitepress/config.mts는 Vue 사이트의 것)
  additionalConfig: {},

  // 목차(README.md)를 첫 화면으로 (Vue 설정과 같음)
  rewrites: { 'README.md': 'index.md' },
  cleanUrls: true,
  lastUpdated: false,
  // 셸이 밝기를 정한다 (tokens.css의 light-dark()) — VitePress의 어두운 화면 단추 · 스크립트는 쓰지 않는다
  appearance: false,

  // 문서는 글뿐이다: 꺾쇠를 HTML로 읽지 않는다 (Vue 설정과 같음 — JSX로 바뀌는 본문이 태그에 걸리지 않게)
  // 자동 고리 `<https://…/>`를 포크가 JSX 요소로 읽어 쪽 변환이 깨지던 것(명세 9-2 1)을 막는다 — 까닭은 autolink-first.ts
  // 나머지 넷을 끄는 것 · frontmatter · textOnly: 글은 코드가 되지 않고 다른 파일을 끼워 넣지 않는다 (../guard.ts)
  markdown: { html: false, component: false, include: false, snippet: false, attrs: false, frontmatter: FRONTMATTER, config: (md) => void (EDITION.draft ? md.use(anchors) : md).use(autolinkFirst).use(textOnly) },
  // 글 머리의 head 칸은 쪽 머리에 태그를 넣는다 → 버린다
  // 직관 신호 표(#199, theme/Signals.tsx)의 제목을 목차 aside에도 — Vue판은 목차를 그린 화면에서 읽어 그 제목이 든다. 이쪽 목차는 글의 절(page.headers)만 안다
  transformPageData: (page) => {
    delete page.frontmatter.head
    if (BOOK) delete page.frontmatter.signals
    if (page.frontmatter.signals && SIGNALS) page.headers = [...(page.headers ?? []), { level: 2, title: '쌓인 줄', slug: '쌓인-줄', link: '#쌓인-줄', children: [] }]
  },
  // 프로그램이 쪽 머리에 넣는 인라인 스크립트(⌘ 글자 고르기)는 응답의 정책이 막는다 → 뺀다
  // 그 자리의 일은 덮개 파일이 맡고, 덮개는 글과 제목보다 먼저 돌게 머리의 맨 앞에 선다
  transformHtml: (html) => html.replace(/\s*<script id="check-mac-os">[\s\S]*?<\/script>/, '').replace('<meta charset="utf-8">', `$&\n    <script src="${PREFIX}${COVER_FILE}"></script>`),
  buildEnd: ({ outDir }) => {
    mkdirSync(join(outDir, 'assets'), { recursive: true })
    writeFileSync(join(outDir, COVER_FILE), COVER)
  },

  // 깨진 고리 검사에서 뺄 것 (Vue 설정과 같은 규칙): docs 밖(../../apps/…)과 개발 서버 주소
  // 이 시험에서 더한 둘: ① 뺀 글(EXCLUDE)로 가는 고리 ② `../README` — 포크의 깨진 고리 검사가 rewrites(README.md → index.md)를 거치지 않아 깨졌다고 본다
  ignoreDeadLinks: [
    (url) => /^(\.\/)?\.\.\/\.\.\//.test(url) || /^(\.\/)?\.\.\/(?!(plan|spec|design|research|handoff|history|security|intuition)\/|hold-queue|glossary|README)/.test(url),
    /^https?:\/\/(localhost|127\.0\.0\.1)[:/]/,
    (url) => EXCLUDE.some((f) => url.replace(/[?#].*$/, '').endsWith(f.replace(/\.md$/, '').split('/').pop() ?? f)),
    /(^|\/)README$/,
  ],

  vite: {
    // 글 폴더의 설정은 돌리지 않는다: vite.config · postcss.config · .env · public/ (DS2)
    configFile: false,
    envDir: false,
    publicDir: false,
    css: { postcss: { plugins: [] } },
    resolve: {
      // 셸의 라우터 한 곳(packages/shell/src/router.ts — react-router)을 이 주인의 어댑터로 갈아 끼운다 (정할 것 3, 셸 패키지는 한 줄도 고치지 않음).
      // alias는 경로가 아니라 import 글자에 맞춘다 — 셸 안의 `../router` · `../../router`. 이 앱 · 쓰는 꾸러미에 확장자 없는 같은 글자가 없음을 확인했다 (보고)
      alias: [{ find: /^(?:\.\.\/)+router$/, replacement: ROUTER_ADAPTER }],
    },
    define: { __PRODUCT_NAME__: JSON.stringify(PRODUCT_NAME), __DOCS_PREFIX__: JSON.stringify(PREFIX), __DOCS_EDITION__: JSON.stringify(EDITION) }, // 테마가 쓴다 (theme/Layout.tsx · owners.ts) — 개발 서버가 schemas/ · edition.ts를 파일로 내주지 않아도 되게
    plugins: [reactFromApp(), narrowFsAllow(), scopedLocalSearchCss(), ...(BOOK ? [noSignals] : []), imagesInside(DOCS, BUILD && new Set(BUILD.committed))],
    // 개발 서버의 미리 묶기가 처음부터 react 조각을 알게: 훑기 시작점을 이 테마로 (뿌리 docs/에는 html이 없어 훑을 곳이 없다).
    // 이것이 없으면 VitePress React 런타임(node_modules 안이라 늦게 찾은 의존으로 치지 않음)이 미리 묶기 전의 CJS react를 받아
    // "does not provide an export named 'createContext'"로 깨진 채 굳는다 (2026-12-08 다시 켠 뒤 겪음)
    optimizeDeps: { entries: [APP_IMPORTER] },
  },

  // Vue 설정(docs/.vitepress/config.mts themeConfig)과 같은 값: 목차 aside · 로컬 검색 (명세 11-3 1 · 6). 검색 문구는 Vue 사이트도 따로 주지 않는다 (기본 영어 "Search")
  themeConfig: {
    ...themeIn(ROOT_LOCALE),
    search: { provider: 'local', ...(Object.keys(searchLocales).length && { options: { locales: searchLocales } }) },
    ...(LOCALES.length > 1 && { langPages: langPages() }),
  },
})
