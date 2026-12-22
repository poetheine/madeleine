// 메시지 흐름이 받는 형 (spec-conversation-viewers 3절 — ㉮ 지난 대화 보기와 ㉯ 세션 기록 보기가 같이 쓴다).
// 재료(Claude 내보내기 · Claude Code 세션 기록)마다 이 형으로 바꿔서 넘긴다. 재료의 원래 칸 이름은 여기 들어오지 않는다

// 보낸 쪽. system = 사람도 어시스턴트도 아닌 줄 (세션 기록의 시스템 줄, 내보내기의 모르는 보낸 쪽)
export type FlowSender = 'human' | 'assistant' | 'system'

// 조각의 종류. 지금 그리는 것은 text뿐이고, 나머지는 ㉯가 "접힌 한 줄"로 그릴 자리 (MessageFlow의 renderPart)
export type FlowPartKind = 'text' | 'thinking' | 'tool_use' | 'tool_result' | 'image'

export interface FlowPart {
  kind: FlowPartKind
  // 조각의 열쇠 (메시지 안에서 갈림). 조각이 앞뒤로 더 붙거나 빠져도 같은 요소로 남게 할 때 준다. 없으면 차례 번호. 화면에는 data-flow-part로 실린다 (data-part는 라이브러리 Tabs가 쓴다)
  key?: string
  // 조각의 글 (image는 빈 글 — 그림은 싣지 않는다)
  text: string
  // 접힌 한 줄의 머리에 쓸 짧은 이름 (예: 도구 이름 — tool_result면 짝인 부름의 도구 이름). 없어도 된다
  label?: string
  // tool_use: 부름 id · tool_result: 짝인 부름 id (tool_use_id). layout="tabs"에서 결과를 부름 아래에 붙일 때 쓴다. 없어도 된다
  toolId?: string
  // 재료 쪽에서 정해 둔 길이까지 잘렸으면 true
  truncated?: boolean
  // 잘렸을 때 원래 길이 (자). 있으면 "(여기까지 — 원래 n자)"
  length?: number
  // 비밀처럼 보여 가린 곳 수 (글은 이미 가려져 들어온다). 1 이상이면 "가린 곳 n"
  hidden?: number
  // true면 글 조각도 펼치지 않고 renderPart가 그린다 (㉯의 시스템 줄 · 요약처럼 접어 둘 글)
  fold?: boolean
}

export interface FlowMessage {
  // 흐름 안에서 갈리는 열쇠 (React key)
  id: string
  sender: FlowSender
  parts: FlowPart[]
  // 때 (ISO 글). 없으면 머리에 때를 적지 않는다
  at?: string
  // 첨부 · 파일의 이름만 (내용은 싣지 않는다)
  files?: string[]
  // 보낸 쪽 곁에 붙이는 낱말 하나 (예: 요약 · 곁가지). 없어도 된다
  tag?: string
  // true면 흐리게 (기계가 넣은 줄 · 시스템 줄)
  dim?: boolean
}
