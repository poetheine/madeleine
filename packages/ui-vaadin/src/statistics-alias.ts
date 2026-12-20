// 통계를 보내는 파일 대신 같은 꾸러미의 공식 빈 파일로 잇는 줄 (docs/security/security-ui-vaadin.md VA3).
// apps/core/vite.config.ts와 시험(test/statistics-check.mjs)이 같은 이 줄을 쓴다. 이 파일은 아무것도 부르지 않는다 (Vite 설정이 읽으므로)
// 다음 판에서 부르는 이름이 바뀌면 조용히 풀린다 → 판을 올릴 때마다 시험을 돌린다
export const STATISTICS_ALIAS = {
  find: /^@vaadin\/vaadin-usage-statistics(\/vaadin-usage-statistics\.js)?$/,
  replacement: '@vaadin/vaadin-usage-statistics/vaadin-usage-statistics-optout.js',
}
