// 개발 사이트가 사용자의 진짜 자료 폴더를 가리키는지 보는 검사 — 홈 카드 · 이슈 사본 · 저장소 이름 · 중계 · n8n · 릴레이 기록 · 서비스가 함께 쓴다.
// 하는 일은 packages/db/src/places.ts에 있다 (내장 DB의 자리 검사와 함께 쓴다)
export { inUserFolder, within } from '@madeleine/db/places'
