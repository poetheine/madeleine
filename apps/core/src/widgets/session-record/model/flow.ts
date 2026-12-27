import type { SessionLine, SessionPart } from '@/entities/session'
import type { FlowMessage, FlowPart } from '@/widgets/message-flow'
import { maskSecrets } from '../lib/secrets'

// 세션 줄 → 메시지 흐름 (spec-conversation-viewers 정한 것 5 — ㉯).
// 1) 받자마자 글을 가린다(maskLine): 원래 글은 들고 있지 않는다. API가 이미 가린 곳(hidden)에 더한다 — 두 번째 겹
// 2) 흐름으로 묶는다(toFlow):
//    - 어시스턴트 줄이 이어지면 한 상자로 (Claude Code는 생각 · 글 · 도구 부름을 줄마다 따로 적는다)
//    - 사람 줄인데 조각이 도구 결과뿐인 것은 사람 말이 아니다 → 앞 어시스턴트 상자에 딸린다 (부름과 결과가 한 상자에 곁에 놓인다)
//    - 시스템 줄 가운데 조각 0개인 것(턴 걸린 시간 · 멈춤 훅 요약 …)은 그리지 않는다
//    - 도중에 들어온 글(queued, 18절): human만 사람 말. 동료 · 작업 알림 · 모르는 갈래는 시스템 쪽에 접은 한 줄
//    - isMeta · isCompactSummary · isSidechain · isApiErrorMessage는 흐리게 가르고 낱말 하나로

export interface ViewPart extends SessionPart {
  hidden: number // 가린 곳 수
}

export interface ViewLine extends Omit<SessionLine, 'parts'> {
  parts: ViewPart[]
}

export function maskLine(line: SessionLine): ViewLine {
  return {
    ...line,
    parts: line.parts.map((p) => {
      const before = p.hidden ?? 0
      if (p.text === undefined || p.kind === 'image' || p.kind === 'other') return { ...p, hidden: before }
      const m = maskSecrets(p.text)
      return { ...p, text: m.text, hidden: before + m.hidden }
    }),
  }
}

// 사람 줄로 왔지만 도구 결과뿐인 줄 (결과 안의 그림 · 기타 조각도 결과에 딸린 것)
export function isToolResultOnly(line: Pick<ViewLine, 'type' | 'parts'>) {
  return line.type === 'user' && line.parts.some((p) => p.kind === 'tool_result') && line.parts.every((p) => p.kind === 'tool_result' || p.kind === 'image' || p.kind === 'other')
}

const QUEUED_TAG = { human: '도중에 보냄', peer: '에이전트 보고', task: '작업 알림', other: '도중에 들어온 글' } as const

// 사람 말이 아닌 도중 글
const isQueuedNotice = (line: ViewLine) => line.queued !== undefined && line.queued !== 'human'

function tagOf(line: ViewLine): string | undefined {
  if (isQueuedNotice(line)) return QUEUED_TAG[line.queued!] ?? QUEUED_TAG.other
  if (line.isCompactSummary) return '요약'
  if (line.isMeta) return '메타'
  if (line.isApiErrorMessage) return 'API 오류'
  if (line.isSidechain) return '곁가지'
  if (line.queued === 'human') return QUEUED_TAG.human
  return undefined
}

// 접힌 한 줄이 그릴 때 쓰는 원래 조각 정보 (조각의 열쇠로 찾는다)
export interface PartInfo {
  part: ViewPart
  line: number // 파일 줄 번호
  ts: string | null
  mark?: string // 기록의 표지 (글에 적힌 그림이 있는 줄만)
  kind: SessionPart['kind'] | 'system' // system: 시스템 줄의 글
  subtype?: string
  toolName?: string // tool_result: 짝인 부름의 도구 이름 (이 창 안에서 찾았을 때)
  paired?: boolean // tool_use: 이 창 안에 결과가 있나 · tool_result: 부름이 있나
}

export interface Flow {
  messages: FlowMessage[]
  info: Map<string, PartInfo>
  hidden: number // 이 창에서 가린 곳 합
}

// 조각의 열쇠: 파일 줄 번호 + 그 줄 안의 차례. 앞을 버리거나 앞에 붙어도 바뀌지 않는다 (화면 요소가 그대로 남게)
export const partKey = (line: number, index: number) => `${line}:${index}`

export interface FlowCache {
  byId: Map<string, { sig: string; message: FlowMessage }>
  idOfLine: Map<number, string> // 줄 번호 → 그 줄이 들어 있던 메시지 id
}

// 네 줄 이상이나 800자 넘는 글을 Claude Code가 감싸는 꼬리표 (#59, docs/spec/spec-message-input.md 6-10절). 사람의 글에서 짝이 맞는 줄만 화면에서 뺀다 — 기록 파일은 그대로다.
// 글이 잘려 닫는 줄이 없으면(cut) 여는 줄만 뺀다
export function withoutPasteTags(text: string, cut = false): string {
  if (!text.includes('<pasted_content id="')) return text
  const lines = text.split('\n')
  const drop = new Set<number>()
  for (let i = 0; i < lines.length; i++) {
    const id = /^<pasted_content id="([0-9A-Za-z_-]+)">$/.exec(lines[i].trim())?.[1]
    if (id === undefined) continue
    const end = lines.findIndex((l, k) => k > i && l.trim() === `</pasted_content id="${id}">`)
    if (end < 0 && !cut) continue
    drop.add(i)
    if (end < 0) break
    drop.add(end)
    i = end
  }
  return drop.size === 0 ? text : lines.filter((_, k) => !drop.has(k)).join('\n').replace(/^\n+|\n+$/g, '')
}

export function toFlow(lines: ViewLine[], cache?: FlowCache): Flow & { cache: FlowCache } {
  const sig = new Map<FlowMessage, string>() // 메시지 → 들어간 줄 번호들
  const own = new Map<FlowMessage, number[]>() // 메시지 → 들어간 줄 번호
  // 짝: 부름 id → 도구 이름, 결과가 가리키는 부름 id 모음
  const useName = new Map<string, string>()
  const resultFor = new Set<string>()
  for (const l of lines)
    for (const p of l.parts) {
      if (p.kind === 'tool_use' && p.id) useName.set(p.id, p.name ?? '')
      if (p.kind === 'tool_result' && p.toolUseId) resultFor.add(p.toolUseId)
    }

  const messages: FlowMessage[] = []
  const info = new Map<string, PartInfo>()
  let hidden = 0
  let open: { message: FlowMessage; tag: string | undefined } | null = null // 이어 붙일 수 있는 어시스턴트 상자

  for (const l of lines) {
    if (l.type === 'system' && l.parts.length === 0) continue
    const tag = tagOf(l)
    const toolOnly = isToolResultOnly(l)
    const joins = (l.type === 'assistant' || toolOnly) && open !== null && open.tag === tag
    let message: FlowMessage
    if (joins && open) message = open.message
    else {
      message = {
        id: String(l.line),
        // 도구 결과뿐인 줄이 홀로 오면(창의 맨 앞 등) 어시스턴트 쪽에 둔다 — "사람"으로 그리지 않는다.
        // isMeta · isCompactSummary는 사람 줄로 오지만 Claude Code가 넣은 글이라 시스템 쪽에 둔다
        sender: l.type === 'system' || l.isMeta || l.isCompactSummary || isQueuedNotice(l) ? 'system' : l.type === 'user' && !toolOnly ? 'human' : 'assistant',
        parts: [],
        at: l.ts ?? undefined,
        tag: l.type === 'system' ? (tag ?? l.subtype) : tag,
        dim: l.type === 'system' || (tag !== undefined && tag !== QUEUED_TAG.human),
      }
      messages.push(message)
    }
    open = l.type === 'assistant' || toolOnly ? { message, tag } : null

    const mine = own.get(message)
    if (mine) mine.push(l.line)
    else own.set(message, [l.line])

    for (const [j, p] of l.parts.entries()) {
      hidden += p.hidden
      const key = partKey(l.line, j)
      const foldText = p.kind === 'text' && (l.type === 'system' || !!l.isMeta || !!l.isCompactSummary || isQueuedNotice(l))
      let flow: FlowPart
      if (p.kind === 'other') flow = { kind: 'text', text: p.text ?? '', fold: true }
      else if (p.kind === 'image') flow = { kind: 'image', text: '' }
      else
        flow = {
          kind: p.kind,
          text: p.kind === 'text' && message.sender === 'human' ? withoutPasteTags(p.text ?? '', !!p.truncated) : (p.text ?? ''),
          label: p.kind === 'tool_use' ? p.name : p.kind === 'tool_result' && p.toolUseId ? useName.get(p.toolUseId) || undefined : undefined,
          toolId: p.kind === 'tool_use' ? p.id : p.kind === 'tool_result' ? p.toolUseId : undefined,
          truncated: p.truncated,
          length: p.length,
          hidden: p.hidden,
          fold: foldText || undefined,
        }
      flow.key = key
      message.parts.push(flow)
      const pi: PartInfo = {
        part: p,
        line: l.line,
        ts: l.ts,
        mark: l.mark,
        kind: p.kind === 'text' && l.type === 'system' ? 'system' : p.kind,
        subtype: l.subtype,
        toolName: p.kind === 'tool_result' && p.toolUseId ? useName.get(p.toolUseId) : undefined,
        paired: p.kind === 'tool_use' ? !!p.id && resultFor.has(p.id) : p.kind === 'tool_result' ? !!p.toolUseId && useName.has(p.toolUseId) : undefined,
      }
      info.set(key, pi)
      // 같은 메시지인지 가르는 서명: 들어간 줄 번호 + 짝 상태 (짝이 바뀌면 다시 그린다) + 그림이 있는 글의 표지와 상태 (바뀐 기록을 다시 읽으면 다시 그린다)
      sig.set(message, `${sig.get(message) ?? ''}${l.line}${pi.paired === undefined ? '' : `:${pi.paired ? 1 : 0}${pi.toolName ?? ''}`}${p.media ? `:${l.mark}${p.media.map((m) => m.state)}` : ''}.`)
    }
  }
  // 앞 창에서 같은 줄들로 만든 메시지는 같은 객체를 돌려준다 — 쪽을 이어 붙일 때 이미 그린 메시지를 다시 그리지 않게 (MessageItem은 memo)
  // id도 이어받는다: 상자가 자라거나(뒤에 붙음) 앞 줄을 버리거나 앞 줄과 합쳐져도 같은 요소로 남는다 (펼친 탭 · 고른 글 · 초점)
  const nextCache: FlowCache = { byId: new Map(), idOfLine: new Map() }
  const reused = messages.map((m) => {
    const held = own.get(m) ?? []
    for (const line of held) {
      const id = cache?.idOfLine.get(line)
      if (id !== undefined && !nextCache.byId.has(id)) {
        m.id = id
        break
      }
    }
    for (const line of held) nextCache.idOfLine.set(line, m.id)
    const s = `${m.sender}|${m.tag ?? ''}|${sig.get(m) ?? ''}`
    const old = cache?.byId.get(m.id)
    const keep = old && old.sig === s ? old.message : m
    nextCache.byId.set(m.id, { sig: s, message: keep })
    return keep
  })
  return { messages: reused, info, hidden, cache: nextCache }
}
