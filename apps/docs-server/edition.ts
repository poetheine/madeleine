// 이 판의 문서 쪽에 무엇을 내놓나 — 판마다 다른 값은 이 파일 하나에 모은다. 다른 판은 이 파일만 덮어 나간다 (설정 · 테마는 그대로).
// 설정(Node)과 테마(브라우저)가 함께 읽으므로 값만 둔다 (Node의 것을 부르지 않는다)
import type { IconName } from '@madeleine/icons'

// 활동 막대의 고리 하나. to: 위 목록이면 그 언어의 뿌리에서 본 자리('' = 그 언어의 첫 쪽, 'faq' = …/faq. '/'로 시작하면 주소 그대로), 아래 목록이면 문서 밖의 주소 그대로
export type DocsNavItem = { key: string; to: string; label: string; icon: IconName; end?: boolean }

// 언어마다 다른 화면 글
export type DocsWords = {
  docs: string // 제품 이름 뒤에 붙는 말: 창 제목 · 머리 · 숨은 제목 ('Madeleine 문서')
  description: string
  home: string // 맨 위 홈 고리의 풀이
  badge: string // 배지 한 글자
  index: string // 옆 패널 첫 묶음의 첫 고리 (그 언어의 첫 쪽)
  first: string // 옆 패널 첫 묶음의 이름
  side: string // 옆 패널의 이름
  outline: string // 목차 칸의 이름
  note: string // 활동 막대의 ⓘ 글
  help: { title: string; body: string[] } // 위젯 막대의 도움말
  noPage: string // 상태바 끝: 쪽이 없을 때 (만드는 사람의 말을 보일 때만 쓰인다)
  top: DocsNavItem[] // 활동 막대 위
  end: DocsNavItem[] // 활동 막대 아래 — 문서 밖으로 통째 이동
  search?: Record<string, unknown> // 검색 창의 글 (VitePress 로컬 검색의 translations). 없으면 기본(영어)
}

// dir: 글 폴더 안의 자리이자 주소 앞머리. '' = 맨 위(뿌리 언어), 'ko' = ko/. 첫 줄이 뿌리이고 dir이 ''이어야 한다
export type DocsLocale = { dir: string; lang: string; label: string; words: DocsWords }

export type DocsEdition = {
  locales: readonly DocsLocale[]
  // 옆 패널 첫 묶음의 차례: 글 이름(확장자 없이). 여기 없는 글은 뒤에 이름 차례로
  order: readonly string[]
  // 첫 묶음 뒤의 묶음: 글 폴더 안의 폴더와 이름. 폴더가 없거나 비면 빠진다. recent = 이름이 뒤인 것(최근 날짜)이 위
  groups: readonly { dir: string; text: string; collapsed?: boolean; recent?: boolean }[]
  terms: boolean // 만드는 사람의 말(상태바의 주소 주인 · 쪽 파일 자리 · 페르소나 id)을 보인다
  cover: boolean // 갈무리 보기를 켜 둔 동안 문서를 덮는다
  // 책의 원문: 지금 있는 글의 목록에 든 것만 싣고(scripts/site-books.mjs), 자리표를 문단의 id로 읽고(.vitepress-react/anchors.ts), 첫 묶음을 장의 수로 세우고, 쪽 위에 뽑은 때를 적는다(drawn.ts)
  draft?: true
}

// 책의 줄. 우리 문서의 표(sites.ts SITES)와 따로다 — 이름을 대고 부를 때만 짓는다. 사이트로 펴는 것은 books.ts
// dir: 원고 폴더 안에서 그 책의 자리 · src: 책 폴더 안에서 글의 자리. 맨 위의 글과 edition.groups에 적은 폴더만 싣는다 (적지 않은 폴더는 쪽 · 목차 · 색인 어디에도 없다)
export type DocsBook = { id: string; dir: string; sites: readonly { place: 'desk' | 'draft'; src: string; edition: DocsEdition }[] }

export const DOCS_EDITION: DocsEdition = {
  locales: [
    {
      dir: '',
      lang: 'en',
      label: 'English',
      words: {
        docs: 'docs',
        description: 'How to start and use {name}',
        home: 'Docs home',
        badge: 'D',
        index: 'Start here',
        first: 'Guide',
        side: 'Pages',
        outline: 'On this page',
        note: 'The guide in the docs/madeleine folder. Edit a file there and run pnpm build:docs',
        help: { title: 'This screen', body: ['The guide from the docs/madeleine folder, inside the same frame as the app. Search with ⌘K or Ctrl+K.', 'Switch language at the top right. Home at the bottom left goes back to the app.'] },
        noPage: '',
        top: [
          { key: 'index', to: '', end: true, label: 'Start here', icon: 'book' },
          { key: 'start', to: 'get-started', end: true, label: 'Get started', icon: 'play' },
          { key: 'faq', to: 'faq', end: true, label: 'FAQ', icon: 'help' },
        ],
        end: [{ key: 'app-home', to: '/', end: true, label: '{name} home', icon: 'desktop' }],
      },
    },
    {
      dir: 'ko',
      lang: 'ko-KR',
      label: '한국어',
      words: {
        docs: '안내',
        description: '{name}을 켜고 쓰는 법',
        home: '안내 첫 쪽',
        badge: '안',
        index: '처음 쪽',
        first: '안내',
        side: '안내 목록',
        outline: '이 쪽에서',
        note: 'docs/madeleine 폴더의 안내 글. 거기서 고치고 pnpm build:docs를 친다',
        help: { title: '이 화면', body: ['docs/madeleine 폴더의 안내 글을 앱과 같은 틀 안에 보인다. ⌘K나 Ctrl+K로 찾는다.', '오른쪽 위에서 언어를 바꾼다. 왼쪽 아래 홈은 앱으로 돌아간다.'] },
        noPage: '',
        top: [
          { key: 'index', to: '', end: true, label: '처음 쪽', icon: 'book' },
          { key: 'start', to: 'get-started', end: true, label: '시작하기', icon: 'play' },
          { key: 'faq', to: 'faq', end: true, label: '자주 묻는 것', icon: 'help' },
        ],
        end: [{ key: 'app-home', to: '/', end: true, label: '{name} 홈', icon: 'desktop' }],
        search: {
          button: { buttonText: '찾기', buttonAriaLabel: '찾기' },
          modal: {
            noResultsText: '찾은 것이 없다',
            resetButtonTitle: '지우기',
            backButtonTitle: '닫기',
            displayDetails: '자세히 보기',
            footer: { selectText: '고르기', navigateText: '옮기기', closeText: '닫기', selectKeyAriaLabel: 'Enter', navigateUpKeyAriaLabel: '위 화살표', navigateDownKeyAriaLabel: '아래 화살표', closeKeyAriaLabel: 'Esc' },
          },
        },
      },
    },
  ],
  order: ['get-started', 'start-with-an-agent', 'concepts', 'your-data', 'personas', 'situations', 'bookshelf', 'other-editors', 'sessions', 'home-cards', 'pages', 'gliam', 'mixing-ui-libraries', 'start-at-login', 'faq'],
  groups: [],
  terms: false,
  cover: false,
}

// 이 판에는 책의 줄이 없다
export const BOOKS: readonly DocsBook[] = []
