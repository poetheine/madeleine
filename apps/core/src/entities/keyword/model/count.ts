// 글자 세기 (docs/plan/plan-input-assist.md 6절, 정할 것 4 · 5). 순수 함수 — 헤더의 글로벌 검색이 먼저 쓰고, 게시판과 입력 도움(#55)이 같은 것을 부른다

export const MIN_TYPED = 2 // 이만큼부터 찾는다 (영문 · 한글 같은 문턱)

// 낱자모: 첫가끝 · 호환 · 반각. 완성 음절은 들지 않는다
const JAMO = '\\u1100-\\u11ff\\u3130-\\u318f\\ua960-\\ua97f\\ud7b0-\\ud7ff\\uffa0-\\uffdc'
const NOT_COUNTED = new RegExp(`[\\s${JAMO}]`, 'gu')
const TAIL = new RegExp(`[${JAMO}]$`, 'u')

// 빈칸 0 · 낱자모는 어디에 있든 0 · 완성 음절 1 · 그 밖 1 (그림 글자도 한 자). 풀어 쓴 한글(NFD)은 먼저 합친다 —
// NFKC는 쓰지 않는다: 「ㄱㅏ」(따로 친 낱자모)까지 「가」로 합친다
export const countTyped = (s: string) => [...s.normalize('NFC').replace(NOT_COUNTED, '')].length

// 조합 중인 끝 글자는 낱자모일 때만 뺀다 — 이미 음절이 된 글자는 조합 중이라도 남겨 제안이 한 음절씩 늦지 않게 (정할 것 5)
export const settled = (s: string, composing: boolean) => (composing ? s.replace(TAIL, '') : s)
