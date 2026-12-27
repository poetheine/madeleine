import { OpenTabs, openTabId } from '@madeleine/shell'
import { memo, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { formatKst } from '@madeleine/foundry/lib'
import { RichText } from '@madeleine/foundry/ui/rich-text'
import { groupProcess, type Indexed, type ProcessTab } from '../model/process'
import type { FlowMessage, FlowPart, FlowSender } from '../model/types'
import './message-flow.css'

// 메시지 흐름 (spec-conversation-viewers 3절): 보낸 쪽마다 갈리는 상자에 조각들을 차례로 그린다.
// ㉮ 지난 대화 보기와 ㉯ 세션 기록 보기가 같이 쓴다. 보기만 (고치기 없음)
// - 글 조각은 RichText(새 패키지 없이 React 요소로)로 그린다
// - 글이 아닌 조각(생각 · 도구 부름 · 도구 결과 · 그림)은 renderPart가 그린다. ㉯가 "접힌 한 줄"을 여기에 넘길 자리.
//   넘기지 않으면 종류 이름만 한 줄로
// - 메시지가 많으면(수백 개) 한꺼번에 다 그리지 않는다: 처음 pageSize개, 끝에 닿으면 다음 pageSize개 (누르는 단추도 같이)

export const SENDER_LABEL: Record<FlowSender, string> = { human: '사람', assistant: '어시스턴트', system: '시스템' }

// 한 줄 쌓기(stack)에서 쓰는 종류 이름. 이 한국어 이름은 세션 파일 · 내보내기 JSON에 없고 화면이 붙인 것이다 (탭 이름은 model/process.ts — 영어 그대로)
const PART_LABEL: Record<FlowPart['kind'], string> = { text: '글', thinking: '생각', tool_use: '도구 부름', tool_result: '도구 결과', image: '그림' }

// results: layout="tabs"에서 이 조각(부름)에 딸린 결과 조각들의 번호 — 펼쳤을 때 입력 아래에 그린다. stack에서는 늘 없음
export type RenderPart = (part: FlowPart, message: FlowMessage, index: number, results?: readonly number[]) => ReactNode
// 펼친 글 조각이 끝난 바로 아래에 그릴 것 (㉯의 글에 적힌 그림 — #227). 없으면 null
export type RenderBelow = (part: FlowPart, message: FlowMessage, index: number) => ReactNode

// stack = 조각을 원래 차례대로 위에서 아래로 (㉮ 지난 대화 보기 · 기본)
// tabs = 답(펼친 글 · 접은 글)은 위에, 처리 과정(생각 · 도구 부름 · 도구 결과 · 그림)은 답 아래 같은 상자 안의 탭으로 (㉯ 세션 기록 보기 — spec-conversation-viewers 15-4)
export type FlowLayout = 'stack' | 'tabs'

// 펼쳐 그리는 글 조각 = 답. 나머지는 renderPart가 그린다
const isAnswer = (part: FlowPart) => part.kind === 'text' && !part.fold

const isEmptyThinking = (part: FlowPart) => part.kind === 'thinking' && part.text.trim() === '' && !part.length

function DefaultPart({ part }: { part: FlowPart }) {
  return (
    <p className="message-flow__part-note">
      [{PART_LABEL[part.kind]}
      {part.label ? ` · ${part.label}` : ''}]
    </p>
  )
}

// 처리 과정 탭 (layout="tabs"): 처음엔 탭 줄만, 패널은 닫힘. 탭을 누르면 그 패널이 열리고 같은 탭을 다시 누르면 닫힌다 (위 탭 줄과 같은 부품).
// 닫힌 패널은 그리지 않는다
function ProcessTabs({ tabs, drawRow }: { tabs: ProcessTab[]; drawRow: (head: Indexed, results: Indexed[]) => ReactNode }) {
  const id = useId()
  const [open, setOpen] = useState<string | null>(null)
  const tab = tabs.find((t) => t.key === open)
  const faces = useMemo(
    () =>
      tabs.map((t) => ({
        key: t.key,
        face: (
          <>
            <span className="message-flow__tab-name">{t.label}</span> <span className="message-flow__tab-count">{t.rows.length}</span>
          </>
        ),
      })),
    [tabs],
  )
  return (
    <div className="message-flow__tabs">
      <OpenTabs id={id} label="처리 과정" small tabs={faces} open={open} onOpen={setOpen} controls={`${id}-panel`} />
      {tab && (
        <div id={`${id}-panel`} role="group" aria-labelledby={openTabId(id, tab.key)} className="message-flow__panel">
          {tab.rows.map((r) => (
            <div key={r.head[0].key ?? r.head[1]} data-flow-part={r.head[0].key}>{drawRow(r.head, r.results)}</div>
          ))}
        </div>
      )}
    </div>
  )
}

const MessageItem = memo(function MessageItem({
  message,
  highlight,
  renderPart,
  renderBelow,
  senderLabel,
  layout,
  links,
}: {
  message: FlowMessage
  highlight?: string
  renderPart?: RenderPart
  renderBelow?: RenderBelow
  senderLabel: Record<FlowSender, string>
  layout: FlowLayout
  links: boolean
}) {
  const drawPart = (part: FlowPart, i: number) =>
    isAnswer(part) ? (
      <div key={part.key ?? i} data-flow-part={part.key}>
        <RichText text={part.text} highlight={highlight} links={links} />
        {part.truncated && (
          <p className="message-flow__part-note">{part.length ? `(여기까지 — 원래 ${part.length.toLocaleString('ko-KR')}자)` : '(여기까지 — 글이 길어 잘림)'}</p>
        )}
        {!!part.hidden && <p className="message-flow__part-note message-flow__hidden">가린 곳 {part.hidden}</p>}
        {renderBelow?.(part, message, i)}
      </div>
    ) : (
      <div key={part.key ?? i} data-flow-part={part.key}>{renderPart?.(part, message, i) ?? <DefaultPart part={part} />}</div>
    )
  // 탭 안의 한 줄: 부름이면 짝인 결과 번호도 넘긴다 (renderPart가 펼쳤을 때 입력 아래에 그림). renderPart가 없으면 이름 한 줄 + 결과 이름 줄
  const drawRow = (head: Indexed, results: Indexed[]) => {
    const [part, i] = head
    const drawn = renderPart?.(part, message, i, results.map(([, j]) => j))
    if (drawn != null) return drawn
    return (
      <>
        <DefaultPart part={part} />
        {results.map(([r, j]) => (
          <DefaultPart key={j} part={r} />
        ))}
      </>
    )
  }
  // 글이 없는(빈칸뿐인) 생각 조각은 그리지 않는다 (이슈 #52 · spec-conversation-viewers 14-4 — 세션 파일에 서명만 남은 생각 조각). 조각 번호는 원래 차례 그대로
  const indexed = message.parts.map((part, i) => [part, i] as const).filter(([part]) => !isEmptyThinking(part))
  // 탭 (layout="tabs", spec-conversation-viewers 15-4): 답과 접은 글은 위에 원래 차례대로, 처리 과정은 그 아래 탭으로. 처리 과정이 없으면 탭 줄을 그리지 않는다. 시스템 줄은 늘 한 줄 쌓기
  const groups = layout === 'tabs' && message.sender !== 'system' ? groupProcess(indexed) : null
  return (
    <li className={`message-flow__item message-flow__item--${message.sender}${message.dim ? ' message-flow__item--dim' : ''}`} data-message-id={message.id}>
      <article className="message-flow__box" aria-label={message.tag ? `${senderLabel[message.sender]} · ${message.tag}` : senderLabel[message.sender]}>
        <header className="message-flow__head">
          <span className="message-flow__sender">{senderLabel[message.sender]}</span>
          {message.tag && <span className="message-flow__tag">{message.tag}</span>}
          {message.at && <time dateTime={message.at}>{formatKst(message.at)}</time>}
        </header>
        {message.parts.length === 0 && <p className="message-flow__part-note">(글 없음)</p>}
        {groups ? (
          <>
            {groups.inline.map(([part, i]) => drawPart(part, i))}
            {groups.tabs.length > 0 && <ProcessTabs tabs={groups.tabs} drawRow={drawRow} />}
          </>
        ) : (
          indexed.map(([part, i]) => drawPart(part, i))
        )}
        {message.files && message.files.length > 0 && (
          <p className="message-flow__files">
            첨부 {message.files.length}개: {message.files.join(' · ')}
          </p>
        )}
      </article>
    </li>
  )
})

export function MessageFlow({
  messages,
  highlight,
  renderPart,
  renderBelow,
  senderLabel = SENDER_LABEL,
  pageSize = 30,
  layout = 'stack',
  links = false,
}: {
  messages: FlowMessage[]
  highlight?: string
  renderPart?: RenderPart
  renderBelow?: RenderBelow
  senderLabel?: Record<FlowSender, string>
  pageSize?: number
  layout?: FlowLayout
  links?: boolean // 글 속 [글](주소)를 그린다 (㉯ 세션 기록 보기만 — 18절 5)
}) {
  const [shown, setShown] = useState(pageSize)
  const sentinel = useRef<HTMLDivElement>(null)
  // 다른 흐름이 오면 처음부터
  useEffect(() => setShown(pageSize), [messages, pageSize])
  const rest = messages.length - shown
  // 끝 표시가 화면에 다가오면 다음 묶음
  useEffect(() => {
    const el = sentinel.current
    if (!el || rest <= 0) return
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setShown((n) => n + pageSize)
    }, { rootMargin: '600px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [rest, pageSize])
  if (messages.length === 0) return <p className="muted">메시지가 없다.</p>
  return (
    <div className={layout === 'tabs' ? 'message-flow message-flow--tabs' : 'message-flow'}>
      <ol className="message-flow__list">
        {messages.slice(0, shown).map((m) => (
          <MessageItem key={m.id} message={m} highlight={highlight} renderPart={renderPart} renderBelow={renderBelow} senderLabel={senderLabel} layout={layout} links={links} />
        ))}
      </ol>
      {rest > 0 && (
        <div ref={sentinel} className="message-flow__more">
          <button type="button" onClick={() => setShown((n) => n + pageSize)}>
            더 보기 (남은 메시지 {rest}개)
          </button>
        </div>
      )}
    </div>
  )
}
