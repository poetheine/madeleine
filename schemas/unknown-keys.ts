// 모르는 칸 잡기 (docs/plan/plan-persona-home-next.md 새 2 "검사의 빈틈" · 새 5 "왜 틀렸나"). 의존 없는 순수 TS
// 까닭 글의 꼴: 자리 + 무엇이 틀렸나 + 쓸 수 있는 것 — 사람과 에이전트가 같은 글을 읽는다

// 글자 하나를 넣기 · 빼기 · 바꾸기, 이웃한 두 글자 자리 바꾸기(fliter → filter)를 하나로 셈
function distance(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)])
  for (let j = 0; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  return d[a.length][b.length]
}

// 가장 비슷한 이름. 다섯 글자까지는 하나, 그보다 길면 둘까지만 다른 것 (name을 note로 넘겨짚지 않게)
// 40자를 넘는 글은 어느 쪽이든 재지 않는다
export function nearest(word: string, list: readonly string[]): string | undefined {
  if (word.length > 40) return undefined
  const [best] = list.filter((x) => x.length <= 40).map((x) => ({ x, d: distance(x, word) })).sort((a, b) => a.d - b.d)
  return best && best.d <= (word.length <= 5 ? 1 : 2) ? best.x : undefined
}

// 보이지 않는 글자 · 제어 글자 · 방향 바꿈을 드러낸다 (까닭 글이 화면 · 터미널에서 다르게 보이지 않게)
export const visible = (s: string) => s.replace(/[\p{C}\u115f\u1160\u3164\uffa0]/gu, '\ufffd')

// 까닭 글에 옮겨 적는 값은 짧게 — 파일의 글이 통째로 실리지 않게
export function quote(v: unknown): string {
  const s = typeof v === 'string' ? v : v === undefined ? '없음' : typeof v === 'object' && v !== null ? (Array.isArray(v) ? '[…]' : '{…}') : String(v)
  return `"${visible(s.length > 40 ? `${s.slice(0, 40)}…` : s)}"`
}

const HINT_MAX = 12 // 까닭 글 하나에 늘어놓는 이름
const UNKNOWN_MAX = 5 // 한 자리에서 하나하나 말하는 모르는 칸

// 목록의 한도. 넘으면 까닭 한 줄 (넘은 것을 하나하나 보지 않게)
export const tooMany = (n: number, max: number) => (n > max ? `${n}개는 너무 많다 — ${max}개까지` : null)

// "무엇을 쓰려 했나" 또는 쓸 수 있는 것의 목록
export function hint(word: unknown, list: readonly string[]): string {
  const guess = typeof word === 'string' ? nearest(word, list) : undefined
  const all = list.length ? `쓸 수 있는 것: ${list.slice(0, HINT_MAX).join(' · ')}${list.length > HINT_MAX ? ` 외 ${list.length - HINT_MAX}개` : ''}` : '쓸 수 있는 것이 없다'
  return guess ? `\`${guess}\`를 쓰려 했나? (${all})` : all
}

export function unknownKeys(at: string, o: Record<string, unknown>, allowed: readonly string[]): string[] {
  const unknown = Object.keys(o).filter((k) => !allowed.includes(k))
  const head = at ? `${at}: ` : ''
  return [
    ...unknown.slice(0, UNKNOWN_MAX).map((k) => `${head}모르는 칸 ${quote(k)} — ${hint(k, allowed)}`),
    ...(unknown.length > UNKNOWN_MAX ? [`${head}그 밖에 모르는 칸 ${unknown.length - UNKNOWN_MAX}개`] : []),
  ]
}
