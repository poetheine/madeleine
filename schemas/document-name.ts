// 문서의 이름 (docs/security/security-documents.md DC2). 카드 검사 · API의 길 · 화면 주소가 이 꼴 하나를 함께 쓴다. 경로를 받는 곳은 없다
const NAME = /^[a-z0-9][a-z0-9-]{0,63}$/
// Windows의 장치 이름 — 확장자가 붙어도 장치로 열린다. 책의 폴더 이름(apps/gliam/api/make/names.ts)도 함께 쓴다
export const DEVICE = /^(con|prn|aux|nul|com\d|lpt\d)$/
export const isDocName = (v: unknown): v is string => typeof v === 'string' && NAME.test(v) && !DEVICE.test(v)
export const DOC_NAME_HINT = '영문 소문자 · 숫자 · - 만, 64자까지 (경로나 확장자는 적지 않는다)'
