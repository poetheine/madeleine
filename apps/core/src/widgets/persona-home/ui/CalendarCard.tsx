import type { WeekStart } from '@schemas/page-schema'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Button } from '@madeleine/foundry/ui'
import { addMonths, dayNo, daysApart, DOW, dow, keyMove, longDate, monthNo, monthOf, monthWeeks, useDay } from '../model/calendar'
import { HOLIDAYS, knows, upcoming, yearOf } from '../model/holidays'
import { CardFace } from './CardFace'
import type { HomeCardProps } from './pieces'
import './calendar-card.css'

// 달력 카드 (이슈 #63, docs/plan/plan-home-calendar.md 14절): 큰 오늘 · 그 달의 격자 · 다가오는 공휴일 셋.
// 아무것도 읽지도 저장하지도 않는다. 크기마다 무엇이 남는지는 calendar-card.css가 몸의 폭 · 높이로 정한다
export function CalendarCard({ c, h, screenName, goes, still, head }: HomeCardProps) {
  const today = useDay()
  // null = 오늘을 따라간다 (자정에 함께 넘어간다)
  const [moved, setMoved] = useState<string | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const at = moved ?? today
  const start = c.source.week ?? 'sunday'
  const holidays = c.source.holidays === false ? null : HOLIDAYS
  const nameOn = (d: string) => holidays?.on.get(d)
  const step = (n: number) => {
    setMoved(addMonths(at, n))
    setPicked(null)
  }
  // 큰 오늘 옆의 글: 고른 날 (이름이 먼저 — 좁아서 줄어도 남게) → 보는 해의 공휴일이 없음 → 오늘의 공휴일
  const missing = holidays && !knows(holidays, at) ? `${yearOf(at)}년의 공휴일은 아직 없다` : ''
  const line = picked ? [nameOn(picked), longDate(picked), missing].filter(Boolean).join(' · ') : missing || nameOn(today) || ''

  const body = (
    <div className="cal-in" inert={still}>
      <div className="cal" data-plain={!holidays || undefined}>
        <div className="cal__main">
          <div className="cal__today" data-today={today}>
            <span className="cal__num">{dayNo(today)}</span>
            <span className="cal__side">
              <strong>{DOW[dow(today)]}요일</strong>
              <span>{monthNo(today)}월 · 오늘</span>
              <span className="cal__line" role="status" title={line || undefined}>{line}</span>
            </span>
          </div>
          <div className="cal__month">
            <div className="cal__nav">
              <span aria-live="polite">{yearOf(at)}년 {monthNo(at)}월</span>
              <Button label="이전 달" size="sm" kind="ghost" icon="chevron-right" iconOnly data-cal-back onClick={() => step(-1)} />
              <Button label="오늘" size="sm" onClick={() => { setMoved(null); setPicked(null) }} />
              <Button label="다음 달" size="sm" kind="ghost" icon="chevron-right" iconOnly onClick={() => step(1)} />
            </div>
            <Month today={today} at={at} start={start} picked={picked} nameOn={nameOn} onMove={setMoved} onPick={(d) => { setMoved(d); setPicked(d) }} />
          </div>
        </div>
        {holidays && <Coming today={today} />}
      </div>
    </div>
  )
  return <CardFace c={c} h={h} screenName={screenName} goes={goes} still={still} head={head} own={{ count: null, from: null, body }} />
}

type MonthProps = { today: string; at: string; start: WeekStart; picked: string | null; nameOn: (d: string) => string | undefined; onMove: (d: string) => void; onPick: (d: string) => void }
// Tab으로는 한 칸(at)에만 선다. 나머지는 화살표로
function Month({ today, at, start, picked, nameOn, onMove, onPick }: MonthProps) {
  const weeks = monthWeeks(at, start)
  const root = useRef<HTMLTableElement>(null)
  const follow = useRef(false) // 글쇠나 누름으로 옮긴 때만 초점이 따라간다
  useEffect(() => {
    if (!follow.current) return
    follow.current = false
    root.current?.querySelector<HTMLElement>(`[data-day='${at}']`)?.focus()
  }, [at])
  const go = (d: string, act: (d: string) => void) => {
    follow.current = d !== at
    act(d)
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    const to = keyMove(e.key, at, start)
    if (to === undefined && e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault()
    if (to === undefined) onPick(at)
    else go(to, onMove)
  }
  return (
    <table ref={root} role="grid" aria-label={`${yearOf(at)}년 ${monthNo(at)}월`} className="cal__grid" onKeyDown={onKey}>
      <thead>
        <tr>
          {weeks[0].map((d) => (
            <th key={dow(d)} scope="col" abbr={`${DOW[dow(d)]}요일`}>{DOW[dow(d)]}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {weeks.map((week) => (
          <tr key={week[0]}>
            {week.map((d) => {
              const holiday = nameOn(d)
              return (
                <td
                  key={d}
                  data-day={d}
                  tabIndex={d === at ? 0 : -1}
                  title={holiday}
                  aria-label={[longDate(d), d === today && '오늘', holiday && `공휴일 ${holiday}`].filter(Boolean).join(', ')}
                  aria-selected={d === picked}
                  aria-current={d === today ? 'date' : undefined}
                  data-out={monthOf(d) !== monthOf(at) || undefined}
                  data-holiday={holiday ? '' : undefined}
                  data-red={!!holiday || dow(d) === 0 || undefined}
                  onClick={() => go(d, onPick)}
                >
                  <span>{dayNo(d)}</span>
                </td>
              )
            })}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Coming({ today }: { today: string }) {
  const { days, until } = upcoming(HOLIDAYS, today)
  return (
    <div className="cal__coming">
      <h5>다가오는 공휴일</h5>
      {days.length > 0 && (
        <ul>
          {days.map(({ date, name }) => (
            <li key={date} title={name}>
              <time dateTime={date}>{monthNo(date)}월 {dayNo(date)}일 {DOW[dow(date)]}</time>
              <span>{name}</span>
              <small>{daysApart(today, date) === 1 ? '내일' : `${daysApart(today, date)}일 뒤`}</small>
            </li>
          ))}
        </ul>
      )}
      {until && <p data-until={until}>{until}년의 공휴일은 아직 없다</p>}
    </div>
  )
}
