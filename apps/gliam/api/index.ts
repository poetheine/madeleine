// Gliam API 쪽의 맨 앞 이름: 작가 API의 선언과 세트 응답의 꼴. core-api는 이 이름이 아니라 선언 파일의 자리(apps/core-api/src/parts.ts PART_FILES)로 싣는다 (docs/plan/plan-gliam-app.md 12절 정할 것 1)
export { default as part } from './part.ts'
export type * from './sets/types.ts'
export type * from './dashboard.ts'
