// 통계 끄기 둘째 장치 (VA4): 통계 코드가 스스로 묻는 값을 미리 "아님"으로. alias(statistics-alias.ts)가 풀려도 이 줄이 막는다.
// Vaadin을 부르는 import보다 앞선 import여야 한다 — 이 패키지에서 @vaadin/*을 부르는 파일은 모두 첫 줄에서 이 파일을 부른다
// 깃발 하나: 막힌 버튼도 초점을 받는다 (VA23). 있던 깃발은 남긴다
const w = window as unknown as { Vaadin?: { featureFlags?: Record<string, unknown> } & Record<string, unknown> }
w.Vaadin = { ...w.Vaadin, developmentMode: false }
w.Vaadin.featureFlags = Object.assign(w.Vaadin.featureFlags ?? {}, { accessibleDisabledButtons: true })

export {}
