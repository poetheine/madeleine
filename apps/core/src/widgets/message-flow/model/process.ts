import type { FlowPart } from './types'

// 처리 과정을 탭으로 묶는다 (layout="tabs", ㉯ 세션 기록 보기만 — spec-conversation-viewers 15-4).
// 탭 이름은 세션 파일(JSONL)의 영어 그대로다: 생각 = `Thinking`, 도구 부름 = JSON의 `name` 그대로(`Bash` · `mcp__…`), 그림 = `Image`.
// "생각 · 도구 부름 · 도구 결과 · 그림" 같은 한국어 이름은 JSON에 없고, 화면이 붙였던 것이다.
// - 탭 차례: Thinking → 도구 이름들(이 메시지에 처음 나온 차례) → tool_result(짝도 이름도 모르는 결과) → Image
// - 도구 결과(tool_result)는 따로 탭을 두지 않고, 같은 메시지 안의 짝인 부름(toolId = tool_use_id) 아래에 딸린다
// - 짝을 이 메시지 안에서 못 찾은 결과: 도구 이름(label)을 알면 그 도구 탭에 홀로 한 줄, 이름도 모르면 `tool_result` 탭에
// - 펼쳐 그리는 글(답)과 접은 글(text + fold)은 탭에 넣지 않고 답 쪽(inline)에 원래 차례대로

export type Indexed = readonly [FlowPart, number] // 조각과 메시지 안의 원래 번호

export interface ProcessRow {
  head: Indexed // 탭 안의 한 줄 (부름 · 생각 · 그림 · 짝 없는 결과)
  results: Indexed[] // head가 부름일 때 짝인 결과들 (원래 차례)
}

export interface ProcessTab {
  key: string // 탭 값 (메시지 안에서 갈림)
  label: string // 탭 이름 (영어 그대로)
  rows: ProcessRow[] // 탭 옆 개수 = rows.length
}

export interface ProcessGroups {
  inline: Indexed[]
  tabs: ProcessTab[]
}

const UNKNOWN_RESULT = 'tool_result' // 짝도 이름도 모르는 결과의 탭 (JSON의 조각 종류 이름)
const NAMELESS_CALL = 'tool_use' // 이름이 빈 부름의 탭

export function groupProcess(parts: readonly Indexed[]): ProcessGroups {
  const inline: Indexed[] = []
  const thinking: ProcessRow[] = []
  const images: ProcessRow[] = []
  const unknown: ProcessRow[] = []
  const tools = new Map<string, ProcessRow[]>() // 도구 이름 → 줄들 (Map은 넣은 차례 = 처음 나온 차례)
  const callRow = new Map<string, ProcessRow>() // 부름 id → 그 줄

  const toolRows = (name: string) => {
    let rows = tools.get(name)
    if (!rows) tools.set(name, (rows = []))
    return rows
  }

  for (const item of parts) {
    const [part] = item
    if (part.kind === 'text') inline.push(item)
    else if (part.kind === 'thinking') thinking.push({ head: item, results: [] })
    else if (part.kind === 'image') images.push({ head: item, results: [] })
    else if (part.kind === 'tool_use') {
      const row: ProcessRow = { head: item, results: [] }
      toolRows(part.label || NAMELESS_CALL).push(row)
      if (part.toolId && !callRow.has(part.toolId)) callRow.set(part.toolId, row)
    } else {
      const row = part.toolId ? callRow.get(part.toolId) : undefined
      if (row) row.results.push(item)
      else if (part.label) toolRows(part.label).push({ head: item, results: [] })
      else unknown.push({ head: item, results: [] })
    }
  }

  const tabs: ProcessTab[] = []
  if (thinking.length) tabs.push({ key: 'thinking', label: 'Thinking', rows: thinking })
  for (const [name, rows] of tools) tabs.push({ key: `tool:${name}`, label: name, rows })
  if (unknown.length) tabs.push({ key: 'tool_result', label: UNKNOWN_RESULT, rows: unknown })
  if (images.length) tabs.push({ key: 'image', label: 'Image', rows: images })
  return { inline, tabs }
}
