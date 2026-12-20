// 번호 다섯: 화면 · API · 문서(비워 둠) · 개발 화면 · 개발 API. 브라우저 묶음에도 들어가므로 값과 순수 함수만 둔다.
// 바꾸려면 여기가 아니라 자료 폴더의 config.json에 { "port": 첫 번호 }를 적는다 — 나머지 넷이 따라온다
export type Ports = { author: { web: number; api: number }; team: { web: number; api: number }; docs: number }

export const movePorts: ((first: number) => Ports) | null = (first) => ({ author: { web: first, api: first + 1 }, docs: first + 2, team: { web: first + 3, api: first + 4 } })
export const PORTS: Ports = movePorts(19130)
