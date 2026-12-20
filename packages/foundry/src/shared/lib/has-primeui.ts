// PrimeUI를 모아 둔 폴더가 이 저장소에 있나 (docs/plan/plan-primeui-out.md 5절). 파일 자리로만 보고 이름 한 낱말만 읽는다 — 화면 지도가 쓴다
export const HAS_PRIMEUI = Object.keys(import.meta.glob('../../../../ui-primeui/package.json', { eager: true, import: 'name' })).length > 0
