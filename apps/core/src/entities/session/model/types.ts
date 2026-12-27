// 세션 기록 끝점의 응답 모양 (apps/core-api/src/sessions.ts — spec-conversation-viewers 8절). 읽기만

export interface SessionInfo {
  root: string
  id: string
  first: string // 처음 때 (ISO)
  last: string // 마지막 때
  size: number // 바이트
  mtime: string // 파일을 고친 때
  name: string | null // 사람이 붙인 이름 → 역할 이름 → null (#138). 갈무리 보기에서는 가린다
}

export interface SessionRoot {
  root: string
  sessions: SessionInfo[]
  missing?: true // 설정에 적었는데 그 폴더가 없다 (받은 사람의 판)
}

// 목록의 답. 받은 사람의 판만 칸이 더 붙는다 — off: 꺼져 있음 · bad: 설정을 틀리게 적은 까닭 · noClaude: 기록 폴더가 없음 · from: 설정에서 고른 폴더
export interface SessionListAnswer {
  roots: SessionRoot[]
  off?: true
  bad?: string
  noClaude?: true
  from?: 'config'
}

export interface SessionPart {
  kind: 'text' | 'thinking' | 'tool_use' | 'tool_result' | 'image' | 'other'
  text?: string
  truncated?: true
  length?: number // 잘렸을 때 원래 길이 (자)
  name?: string // tool_use: 도구 이름
  id?: string // tool_use: 부름 id
  toolUseId?: string // tool_result: 짝인 부름 id
  isError?: true
  hidden?: number // API가 보내기 전에 가린 곳 수
  media?: ThreadPicture[] // text: 글에 적힌 그림 (#227). 닫힌 사이트에는 칸이 없다
}

export interface PictureFacts {
  w: number
  h: number
  size: number // 바이트
  at: number // 파일을 고친 때 (ms)
  v: string // 파일의 판
}
// 글에 적힌 그림 하나. 경로는 받지 않는다 — 자리(줄 · 조각 · n)와 줄의 표지로 달라고 한다
export interface ThreadPicture extends Partial<PictureFacts> {
  n: number // 그 글에 적힌 경로 가운데 몇째
  name: string
  state: 'ok' | 'none' | 'broken' | 'big' | 'ask' // ask = 서버가 아직 보지 않았다 (한 답에 너무 많다)
}

export interface SessionLine {
  line: number // 파일의 몇째 줄 (0부터)
  type: 'user' | 'assistant' | 'system'
  ts: string | null
  subtype?: string
  parts: SessionPart[]
  queued?: 'human' | 'peer' | 'task' | 'other' // 에이전트가 일하는 도중에 들어온 글 (18절). human만 사람 말
  isSidechain?: true
  isMeta?: true
  isCompactSummary?: true
  isVisibleInTranscriptOnly?: true
  isApiErrorMessage?: true
  mark?: string // 기록의 표지 (media가 있는 줄만)
}

export interface SessionPage {
  root: string
  id: string
  from: number
  limit: number
  lines: SessionLine[]
  next: number | null // 다음 쪽을 읽을 줄 번호 (끝이면 null)
  done: boolean
  end: number | null // 끝까지 읽었을 때 다 쓰인 줄 수 (도는 세션을 그 자리부터 이어 읽는다)
}
