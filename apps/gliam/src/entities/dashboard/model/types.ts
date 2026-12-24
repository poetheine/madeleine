// 책의 진척 파일이 API에서 온 꼴 (이슈 #162 걸음 2, docs/plan/plan-writing-environment.md 5-2절).
// API 쪽 apps/gliam/api/dashboard.ts와 같은 꼴이다 — 한쪽을 고치면 다른 쪽도
export type Step = { key: string; label: string }
export type PostStep = Step & { from: 'items' | null; provisional: boolean } // from 'items' = 걸린 거리에서 센다 · provisional = 손으로 넣은 임시 값
export type Values = (number | null)[] // 단계와 같은 차례. 0 ~ 100, 해당 없음은 null
export type GateTurn = 'author' | 'team' | 'done'
export type Gate = { id: string; title: string; state: string; issue: number | null; turn: GateTurn | null }
export type DashPost = { seq: number | null; order: string; series: string; title: string; post: number | null; key: string | null; issue: number | null; values: Values }
export type DashItem = { title: string; type: string; posts: number[]; issue: number | null; values: Values }
// 뒤에 더한 칸은 저마다 제 상태를 갖는다: 하나가 틀려도 나머지는 선다 (BD17)
export type Part<T> =
  | { state: 'none' } // 칸이 없다 — 이 책은 아직 쓰지 않는다. 빈 배열은 ok다
  | { state: 'bad'; why: 'shape' | 'many'; at: string } // at = 칸 자리 (choices[3].pick)
  | { state: 'ok'; rows: T[]; leftover: string[] } // leftover = 숨긴 것에 글이 남은 자리 (choices[4])
export type PostRef = { post: number | null; key: string | null } // 하나는 있다. key가 있으면 key로만 찾는다
export type ChoiceState = 'waiting' | 'held' | 'settled'
export type Choice =
  | { hidden: true; id: string; title: string; posts: PostRef[]; state: ChoiceState }
  | {
      hidden: false; id: string; title: string; posts: PostRef[]; state: ChoiceState
      why: string; options: { key: string; label: string }[]; pick: string | null; pickWhy: string; must: boolean
      answer: { key: string | null; label: string; date: string | null } | null
    }
export type Dashboard = {
  updated: string
  note: string
  issueBase: string | null // 끝에 /가 붙은 http(s) 주소 — API가 걸렀다
  facts: { label: string; value: string }[]
  gates: Gate[]
  postSteps: PostStep[]
  posts: DashPost[]
  steps: Step[]
  items: DashItem[]
  choices: Part<Choice>
}
export type DashboardAnswer =
  | { state: 'none' }
  | { state: 'missing' }
  | { state: 'blocked'; why: 'path' | 'outside' | 'open' }
  | { state: 'bad'; why: 'large' | 'json' | 'version' | 'shape' | 'many'; at?: string }
  | { state: 'ok'; dashboard: Dashboard }

const BLOCKED = { path: 'dashboard 칸에 적힌 자리를 쓸 수 없다', outside: 'dashboard 칸이 책 폴더 밖을 가리킨다', open: '파일을 열 수 없다' }
const BAD = { large: '파일이 너무 크다', json: 'JSON으로 읽히지 않는다', version: '새 꼴이라 읽지 않는다', shape: '값의 꼴이 다르다', many: '한도를 넘었다' }

/** 틀린 까닭의 낱말과 칸 자리. 갈무리 보기에서는 자리를 뺀다 */
export const badWords = ({ why, at }: { why: keyof typeof BAD; at?: string }, masked: boolean) => `${BAD[why]}${at && !masked ? ` (${at})` : ''}`

/** 진척 자료를 못 보이는 까닭 한 줄. 있거나(ok) 적지 않은 책(none)은 빈 글. 칸 자리에는 파일이 지은 단계 이름이 들 수 있어 갈무리 보기에서는 뺀다 */
export function troubleOf(answer: DashboardAnswer, masked: boolean): string {
  if (answer.state === 'missing') return 'dashboard 칸에 적힌 자리에 파일이 없다'
  if (answer.state === 'blocked') return BLOCKED[answer.why]
  if (answer.state === 'bad') return badWords(answer, masked)
  return ''
}
