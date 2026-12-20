import { useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useKeptMemos, useMemoDraft, useMemoMove, WIDGET_MEMO_ID } from '@/entities/memo'
import { WHY } from '@/shared/draft'
import { LinkOffer } from '@/widgets/link-offer'
import { countChars, TextField, type TextFieldHandle } from '@/widgets/input-module'
import { Button } from '@madeleine/foundry/ui'
import { COMMAND_ENTER, copyText, when } from '../lib/text'
import { CopyButton } from './CopyButton'
import { MemoList } from './MemoList'
import './memo-pad.css'

// 메모 입력부 (docs/plan/plan-memo-pruning.md 11절 걸음 1, 이슈 #170): 글 칸 + 남기기 · 복사 · 비우기 + 남긴 메모 목록. 홈 · 메모 화면 · 공통 메모 서랍이 같이 쓴다. 처음 줄 수(rows · lowRows)와 목록의 자리(list)는 놓는 자리가 준다.
// 글 칸(TextField)은 메모를 모르고, 남기기 · 목록 · 저장은 여기가 갖는다. ⌘/Ctrl+Enter가 할 일도 놓인 자리가 준다 — 메모에서는 남기기 (정할 것 2). 글은 이 브라우저에 먼저 남고, 쓰는 사이트에서는 뒤에서 표로 옮긴다 (entities/memo move.ts). 또 주소가 하나 든 글은 링크로 어떻게 저장될지 보려고 이 PC의 서버를 지나간다 — 거기 남지 않고, 저장을 누를 때만 링크가 된다 (widgets/link-offer, docs/security/security-link-capture.md LC3).
// 조각에는 이름(data-piece: keep · copy · list)이 있고 사이는 감싸는 쪽이 준다. 폭은 창이 아니라 이 입력부로 잰다 (memo-pad.css)
// 갈무리 보기에서는 부르는 쪽이 이것을 통째로 그리지 않는다 — 글도 목록도 개수도 읽지 않는다
export type MemoLines = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12
type Props = {
  rows?: MemoLines // 처음 보이는 줄 수. 글이 길어지면 여기서 자란다
  lowRows?: MemoLines // 받은 높이가 16rem보다 낮을 때의 줄 수. 없으면 rows와 같다
  list?: 'below' | 'beside' // 목록의 자리. beside는 받은 너비가 56.25rem보다 넓을 때만 나란히
  undos?: 'last' | 'each' // 되돌리기 줄: 마지막에 지운 것 하나만, 또는 지운 자리마다
  open?: boolean // 여닫는 자리면 지금 열려 있나
  persona: string // 누구의 메모인가. 바뀌면 부르는 쪽이 key로 다시 그린다
  id: string // 글 칸의 id
  labelledBy: string
  placeholder?: string
  autoFocus?: boolean
  withCommon?: string // 공통 메모도 한 목록에 보이고 줄마다 누구의 것인지 적는다. 값은 이 사람의 이름
  all?: string // 모아 보는 화면의 주소
  recent?: { rows: number; all: string } // 최근 몇 줄만 보이고 나머지는 all 주소로
  greet?: boolean // 되살린 때를 알린다
  end?: ReactNode // 단추 줄의 끝
  starter?: string // 처음 온 사람이 눌러 볼 글. 칸이 비었을 때만 넣는다
  last?: ReactNode // 단추 줄의 맨 끝
  onLink?: (first: boolean) => void // 친 주소를 링크로 저장했다. first = 이 사람의 첫 링크
  linkLook?: ReactNode // 저장한 뒤 그 링크를 볼 곳
}

export function MemoPad({ rows = 4, lowRows = rows, list = 'below', undos = 'last', open = true, persona, id, labelledBy, placeholder, autoFocus, withCommon, all, recent, greet, end, starter, last, onLink, linkLook }: Props) {
  const draft = useMemoDraft(persona)
  const people = withCommon ? [persona, WIDGET_MEMO_ID] : [persona]
  const memos = useKeptMemos(...people)
  const move = useMemoMove(...people)
  const field = useRef<TextFieldHandle>(null)
  const [note, setNote] = useState(greet && draft.restoredAt ? `되살렸다 — ${when(draft.restoredAt)}` : '')
  const listBox = useRef<HTMLElement>(null)
  const [composing, setComposing] = useState(false)
  const [lost, setLost] = useState('') // 남기지 못한 까닭

  const say = (text: string) => {
    setLost('')
    setNote(text)
  }
  const copy = async (text: string, what = '') => say(await copyText(text, what))

  function keep(text: string) {
    if (text.trim() === '') return say('비어 있어 남기지 않았다')
    const saved = draft.keep(text)
    if (!saved.ok) {
      setNote('')
      return setLost(WHY[saved.why])
    }
    say(`남겼다 — ${countChars(text).toLocaleString()}자`)
    field.current?.focus()
  }

  const trouble = lost
    ? `남기지 못했다 — ${lost}. 글은 칸에 그대로 있으니 복사해 둔다.`
    : draft.failed
      ? `쓰는 글이 저장되지 않는다 — ${WHY[draft.failed]}. 새로 고치면 사라지니 복사해 둔다.`
      : ''

  const reserved = recent?.rows === 0 // 목록을 보이지 않는 집중 모드: 친 주소의 안내가 설 자리를 늘 비워 둔다. 그 밖에는 목록의 자리를 빌린다
  const lines = draft.text === '' ? 0 : draft.text.split('\n').length

  return (
    <div className="memo-pad" data-home={recent ? true : undefined} data-no-list={reserved || undefined} data-first={starter ? true : undefined} style={{ '--memo-rows': rows, '--memo-low-rows': lowRows } as CSSProperties}>
      <div className="memo-pad__in" data-list={list}>
        <div className="memo-pad__write">
          <div className="memo-pad__text">
            <TextField
              ref={field}
              id={id}
              name="memo"
              labelledBy={labelledBy}
              placeholder={placeholder}
              autoFocus={autoFocus}
              text={draft.text}
              onText={draft.onText}
              onComposing={(on) => {
                setComposing(on)
                draft.onComposing(on)
              }}
              onCommand={keep}
            />
          </div>
          <div className="memo-pad__line">
            <span>
              {countChars(draft.text).toLocaleString()}자 · {lines}줄
            </span>
            <span role="status">{trouble ? '' : note}</span>
          </div>
          <div role="status" className="memo-pad__apart">
            {draft.apart && '다른 탭에서 먼저 고쳤다. 이 글은 목록에 따로 남겼다'}
          </div>
          <div role="status" className="memo-pad__apart">
            {move.note}
          </div>
          <div role="alert" className="memo-pad__trouble">
            {trouble}
          </div>
          <LinkOffer text={draft.text} composing={composing} over={reserved ? undefined : { field: id, list: listBox }} onEmpty={draft.clear} onBack={draft.onText} onSaved={onLink} toField={() => field.current?.focus()} look={linkLook} />
          <div className="memo-pad__bar">
            <span data-piece="keep">
              <Button label="남기기" kind="primary" onClick={() => field.current?.settled(keep)} />
            </span>
            <small className="memo-pad__key">{COMMAND_ENTER}</small>
            <CopyButton onClick={() => field.current?.settled((text) => void copy(text))} />
            <Button
              label="비우기"
              kind="ghost"
              onClick={() =>
                field.current?.settled(() => {
                  draft.clear()
                  say('')
                  field.current?.focus()
                })
              }
            />
            {end}
            {starter && (
              <Button
                label="연습용 주소 넣기"
                disabled={draft.text !== ''}
                data-starter
                onClick={() => {
                  draft.onText(starter)
                  field.current?.focus()
                }}
              />
            )}
            {last}
          </div>
        </div>
        <MemoList ref={listBox} id={id} people={people} withCommon={withCommon} memos={memos} move={move} recent={recent} all={recent?.all ?? all} undos={undos} open={open} say={say} copy={(text, what) => void copy(text, what)} />
      </div>
    </div>
  )
}
