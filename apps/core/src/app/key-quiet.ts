// 열쇠가 없을 때 덮는 판을 그리지 않는 길 (key-boot.ts): 떠 있는 앱(맥 오버레이)이 투명한 창에 여는 페이지.
// 그 앱의 화면은 주소의 #을 받지 않아 판의 안내(한 번 주소)를 따를 수 없고, 투명한 창이 판으로 덮이면 안 된다. 요청은 다른 화면과 같이 막힌다 — 판만 그리지 않는다.
// 길은 parts.ts의 '<앱>/overlay/voice' — 어느 앱 이름이든, 끝의 / 하나까지
const QUIET = /^\/[^/]+\/overlay\/voice\/?$/

export const quietPath = (pathname: string): boolean => QUIET.test(pathname)
