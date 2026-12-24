import { Button } from '@madeleine/foundry/ui'
import { memo, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { step } from '../model/lanes'
import type { Lane, StoryItem } from '../model/types'
import './story-cards.css'

// 카드 판과 곁 칸 (이슈 #177, docs/plan/plan-storyline.md 10절). 글과 장면이 함께 쓴다. 시안 apps/dev/plan/storyline에서 다시 썼다.
// Tab은 카드 하나에만 서고(다음 Tab은 곁 칸), 카드 사이는 화살표 · Home · End로 다닌다. Enter = 곁 칸 열기, 한 번 더 = 곁 칸 안으로, Esc = 닫고 그 카드로
type Props = {
  label: string
  lanes: Lane[]
  lineOf: (item: StoryItem) => string[] // 카드 맨 아래 한 줄 (없는 값은 싣지 않는다)
  unit: string // '편' · '개'
  open: string | null // 곁 칸에 뜬 카드
  onOpen: (id: string | null) => void // 주소를 바꾼다. 적던 것이 있으면 라우터가 막고 묻는다
  sub?: string // 곁 칸 제목 아래 한 줄
  children?: ReactNode // 곁 칸의 몸
}

export function CardDeck({ label, lanes, lineOf, unit, open, onOpen, sub, children }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const sideId = useId()
  const items = lanes.flatMap((l) => l.items)
  const [last, setLast] = useState<string | null>(null)
  const chosen = items.find((i) => i.id === open)
  const pick = chosen?.id ?? items.find((i) => i.id === last)?.id ?? items[0]?.id
  const cards = () => [...(root.current?.querySelectorAll<HTMLButtonElement>('.sc-card') ?? [])]
  const picked = () => cards().find((c) => c.tabIndex === 0)

  const opened = chosen !== undefined
  // 곁 칸이 서면 카드의 줄이 다시 흐른다 → 고른 카드를 보이는 데 둔다
  useLayoutEffect(() => {
    if (opened) picked()?.scrollIntoView({ block: 'nearest' })
  }, [opened])
  // 초점이 사라진 자리(버리고 옮긴 뒤 · 글 화면에서 뒤로 왔을 때)는 고른 카드가 받는다. 딴 데 있는 초점은 건드리지 않는다
  const before = useRef<string | undefined>(undefined)
  useLayoutEffect(() => {
    if (before.current !== chosen?.id && (!document.activeElement || document.activeElement === document.body)) picked()?.focus()
    before.current = chosen?.id
  }, [chosen?.id])

  // 글쇠를 누르고 있는 동안에는 초점만 옮기고, 뗄 때 연다 — 카드마다 주소를 바꾸면 브라우저가 막는다 (Safari 30초에 100번)
  const racing = useRef(false)
  const reach = (id: string) => {
    setLast(id)
    if (opened && id !== open && !racing.current) onOpen(id)
  }
  const land = () => {
    if (!racing.current) return
    racing.current = false
    if (opened && last !== null && last !== open) onOpen(last)
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !/^(Arrow|Home$|End$)/.test(e.key)) return
    const all = cards()
    const at = all.indexOf(e.target as HTMLButtonElement)
    if (at < 0) return
    e.preventDefault()
    racing.current = e.repeat
    all[step(e.key, at, all.map((c) => c.getBoundingClientRect()))].focus()
  }
  const close = () => {
    picked()?.focus()
    onOpen(null)
  }

  return (
    <div
      ref={root}
      className="sc"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.nativeEvent.isComposing || !opened) return
        e.preventDefault()
        close()
      }}
    >
      <div className="sc-body" data-open={opened || undefined}>
        <div className="sc-board" role="group" aria-label={label} onKeyDown={onKeyDown} onKeyUp={land} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && land()}>
          {lanes.map((lane) => (
            <section key={lane.id} className="sc-lane" aria-label={lane.label || label}>
              {lane.label && (
                <h3 className="sc-lane__head">
                  {lane.label} <span className="muted">{`${lane.items.length}${unit}`}</span>
                </h3>
              )}
              <ul className="sc-cards">
                {lane.items.map((item) => (
                  <li key={item.id}>
                    <CardButton
                      title={item.title}
                      summary={item.summary}
                      line={lineOf(item).join(' · ')}
                      tab={item.id === pick}
                      open={item.id === chosen?.id}
                      sideId={sideId}
                      onPress={(byKey) => {
                        if (item.id !== open) onOpen(item.id)
                        else if (byKey) heading.current?.focus()
                      }}
                      onReach={() => reach(item.id)}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        {chosen && (
          <aside id={sideId} className="sc-side" aria-label="고른 카드">
            <header className="sc-side__head">
              <h3 ref={heading} tabIndex={-1}>
                {chosen.title || '제목 없음'}
              </h3>
              <Button label="곁 칸 닫기" size="sm" onClick={close}>
                닫기
              </Button>
            </header>
            {sub && <p className="muted">{sub}</p>}
            {children}
          </aside>
        )}
      </div>
    </div>
  )
}

// 곁 칸의 이름 · 값 한 줄
export const SidePart = ({ name, children }: { name: string; children: ReactNode }) => (
  <div>
    <dt>{name}</dt>
    <dd>{children}</dd>
  </div>
)

type CardProps = { title: string; summary: string; line: string; tab: boolean; open: boolean; sideId: string; onPress: (byKey: boolean) => void; onReach: () => void }
type Act = Pick<CardProps, 'onPress' | 'onReach'>

// 화살표 한 번에 바뀐 카드 둘만 다시 그린다 (카드가 백 장을 넘어도 밀리지 않게). 하는 일은 ref로 늘 새것을 부른다
const Drawn = memo(function Drawn({ title, summary, line, tab, open, sideId, act }: Omit<CardProps, keyof Act> & { act: { current: Act } }) {
  return (
    <button type="button" className="sc-card" tabIndex={tab ? 0 : -1} aria-expanded={open} aria-controls={open ? sideId : undefined} onClick={(e) => act.current.onPress(e.detail === 0)} onFocus={() => act.current.onReach()}>
      <span className="sc-card__title">{title || <span className="muted">제목 없음</span>}</span>
      {summary && <span className="sc-card__summary">{summary}</span>}
      {line && <span className="sc-card__line">{line}</span>}
    </button>
  )
})

function CardButton({ onPress, onReach, ...rest }: CardProps) {
  const act = useRef<Act>({ onPress, onReach })
  useLayoutEffect(() => {
    act.current = { onPress, onReach }
  })
  return <Drawn {...rest} act={act} />
}
