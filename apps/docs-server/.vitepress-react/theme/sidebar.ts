// 옆 패널 자료의 모양 (config.ts가 docs/를 읽어 themeConfig.sidebar로 만들고, Layout.tsx가 useData().theme로 읽는다).
// 고리는 base 없는 주소(`/spec/…`) — 화면이 withBase로 `/docs/`를 붙인다
export type DocLink = { text: string; link: string }
export type DocGroup = { text: string; collapsed?: boolean; items: DocLink[] }
