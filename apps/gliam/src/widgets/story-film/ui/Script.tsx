import { Button } from '@madeleine/foundry/ui'
import { RichText } from '@madeleine/foundry/ui/rich-text'
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { fits, nextStart, partsOf, rowsAt, type Timed } from '../model/script'

// 글 칸 (docs/plan/plan-studio-story.md 4-1절): 표에서 초를 읽어 지금 나오는 줄을 짚는다. 표가 아닌 글은 읽기만 한다.
// 남이 쓴 글이다: RichText를 links 없이 쓴다 (docs/security/security-gliam-works.md GW11)
type Props = {
  text: string
  seconds: number | null // 영상의 길이. null = 따라갈 영상이 없다
  why: string // 그때 보일 까닭. 빈 글이면 줄을 그리지 않는다
  time: number
  onSeek: (t: number) => void
}
const SCROLLS = /^(Arrow(Up|Down)|Page(Up|Down)|Home|End)$/

export function Script({ text, seconds, why, time, onSeek }: Props) {
  const parts = useMemo(() => partsOf(text), [text])
  const tables = parts.flatMap((p) => (p.kind === 'table' ? [p.table] : []))
  const [chosen, setChosen] = useState<number | null>(null)
  const table = seconds === null ? null : (tables[chosen ?? -1] ?? tables.find((t) => fits(t, seconds)) ?? null)
  const now = table ? rowsAt(table, time) : []
  const [follow, setFollow] = useState(true)
  const box = useRef<HTMLDivElement>(null)
  // 말과 말 사이에는 방금 지난 줄 곁에 머문다
  const near = table ? (now[0] ?? table.rows.reduce((last, r, i) => ((r.spans[0]?.[0] ?? Infinity) <= time ? i : last), -1)) : -1

  // 지금 줄을 칸의 위쪽 1/4에. 칸 안만 구르고 화면은 밀리지 않는다
  useLayoutEffect(() => {
    const b = box.current
    const el = follow && near >= 0 ? b?.querySelector(`[data-on] > :nth-child(${near + 1})`) : null
    if (b && el) b.scrollTop += el.getBoundingClientRect().top - b.getBoundingClientRect().top - b.clientHeight / 4
  }, [follow, near, table])

  const free = () => follow && table && setFollow(false)
  const next = table && !now.length ? nextStart(table, time) : null
  const said =
    seconds === null ? why
    : tables.length ? `이 글의 초는 ${Math.max(...tables.map((t) => t.end)).toFixed(1)}초까지다. 이 영상은 ${seconds.toFixed(1)}초라 맞추지 않았다`
    : '초가 적힌 표가 없다. 글만 읽는다'
  return (
    <>
      {(table || said) && (
        <div className="sf-follow">
          {table ? (
            <>
              <Button label="따라가기" size="sm" pressed={follow} onClick={() => setFollow(!follow)} />
              {tables.length > 1 && (
                <select aria-label="따라갈 표" value={tables.indexOf(table)} onChange={(e) => setChosen(Number(e.currentTarget.value))}>
                  {tables.map((t, i) => <option key={i} value={i} disabled={!fits(t, seconds!)}>{t.title || `표 ${i + 1}`}</option>)}
                </select>
              )}
              <span className="sf-num">{now.length ? `${now.map((i) => i + 1).join(' · ')}번째 줄` : next === null ? '대본이 끝났다' : `다음 줄 ${next.toFixed(2)}초`}</span>
            </>
          ) : (
            <span>{said}</span>
          )}
        </div>
      )}
      <div
        className="sf-text"
        ref={box}
        tabIndex={0}
        role="region"
        aria-label="글"
        onWheel={free}
        onTouchMove={free}
        onPointerDown={(e) => e.target === e.currentTarget && free()}
        onKeyDown={(e: KeyboardEvent) => SCROLLS.test(e.key) && free()}
      >
        {parts.map((p, i) =>
          p.kind === 'text' ? <RichText key={i} text={p.text} /> : <Lines key={i} table={p.table} now={p.table === table ? now : []} on={p.table === table} onSeek={(t) => (setFollow(true), onSeek(t))} />,
        )}
      </div>
    </>
  )
}

// 표의 줄 하나를 덩이 하나로: 좁은 칸에서 다섯 칸짜리 표는 읽히지 않는다. 맨 앞 글은 크게, 나머지는 칸 이름과 함께
type LinesProps = { table: Timed; now: number[]; on: boolean; onSeek: (t: number) => void }
function Lines({ table, now, on, onSeek }: LinesProps) {
  return (
    <ol className="sf-lines" data-on={on || undefined}>
      {table.rows.map((r, i) => {
        const from = r.spans[0]?.[0]
        const current = now.includes(i)
        const [main, ...rest] = r.cells.filter((c) => c.name)
        return (
          <li key={i} data-now={current || undefined} aria-current={current ? 'time' : undefined}>
            <p className="sf-lines__head">
              {on && from !== undefined ? <button type="button" className="link sf-num" onClick={() => onSeek(from)} aria-label={`${r.when}초로 가기`}>{r.when}</button> : <span className="sf-num">{r.when}</span>}
              {r.cells.filter((c) => !c.name).map((c, k) => <strong key={k}>{c.text}</strong>)}
              {current && <span className="sf-lines__now">지금</span>}
            </p>
            {main && <RichText text={main.text} />}
            {rest.length > 0 && (
              <dl>
                {rest.map((c, k) => <div key={k}><dt>{c.name}</dt><dd><RichText text={c.text} /></dd></div>)}
              </dl>
            )}
          </li>
        )
      })}
    </ol>
  )
}
