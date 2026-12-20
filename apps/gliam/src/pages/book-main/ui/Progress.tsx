import { useId, useMemo, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useCaptureLink } from '@madeleine/foundry/capture-view'
import { Card, DataTable, type Column } from '@madeleine/foundry/ui'
import { postRows, summarize, type Cell, type Dashboard, type DashItem, type Gate, type GateTurn, type PostProgress } from '../../../entities/dashboard'
import { Bar, Bars, Ring } from './Charts'

// 진척 파일이 있는 책의 칸들 (docs/plan/plan-writing-environment.md 5-1절). 자료가 없는 칸은 그리지 않는다

const TURN_LABELS: Record<GateTurn, string> = { author: '작가 차례', team: '팀 차례', done: '끝' }

const hostOf = (base: string) => new URL(base).host
// 이슈 번호: 파일이 앞 주소를 준 때만 고리. 파일이 정한 주소라 어디로 가는지(호스트 · 포트)를 이름에 적는다 (BD8)
function Issue({ no, base }: { no: number; base: string | null }) {
  if (!base) return <span className="bm-issue">#{no}</span>
  return (
    <a className="bm-issue" href={`${base}${no}`} target="_blank" rel="noopener noreferrer" aria-label={`이슈 ${no} — ${hostOf(base)}, 새 창`} title={hostOf(base)}>
      #{no}
    </a>
  )
}
const Issues = ({ list, base }: { list: number[]; base: string | null }) => <span className="bm-issues">{list.map((no) => <Issue key={no} no={no} base={base} />)}</span>

// 제목 있는 칸. tall = 줄이 많은 표: 칸 안에서 밀리고 표의 머리가 남는다
export function Section({ title, more, tall = false, children }: { title: string; more?: ReactNode; tall?: boolean; children: ReactNode }) {
  const id = useId()
  return (
    <section className="bm-section" aria-labelledby={id}>
      <h3 className="section-title" id={id}>
        {title}
        {more && <span className="bm-section__more">{more}</span>}
      </h3>
      {tall ? (
        <div className="bm-tall" role="region" aria-labelledby={id} tabIndex={0}>
          {children}
        </div>
      ) : (
        children
      )}
    </section>
  )
}

/** 작가를 기다리는 관문. turn이 없는 관문은 고르지 않는다 — 자유로운 state 글을 짐작해 풀지 않는다 */
export function AuthorTurn({ gates, base }: { gates: Gate[]; base: string | null }) {
  const mine = gates.filter((g) => g.turn === 'author')
  if (!mine.length) return null
  return (
    <Section title={`작가 차례 (${mine.length})`}>
      <ul className="bm-turns">
        {mine.map((g, i) => (
          <li key={i}>
            <span className="bm-turns__id">{g.id}</span>
            <strong>{g.title}</strong>
            <span className="muted">{g.state}</span>
            {g.issue !== null && <Issue no={g.issue} base={base} />}
          </li>
        ))}
      </ul>
    </Section>
  )
}

export function Facts({ facts }: { facts: { label: string; value: string }[] }) {
  if (!facts.length) return null
  return (
    <dl className="bm-facts" aria-label="책 정보">
      {facts.map((f, i) => (
        <div key={i}>
          <dt>{f.label}</dt>
          <dd>{f.value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function Checks({ d, name }: { d: Dashboard; name: string }) {
  const s = useMemo(() => summarize(d.items, d.steps), [d])
  if (s.overall === null) return null // 거리가 없거나 모두 해당 없음 — 빈 차트를 그리지 않는다
  return (
    <div className="bm-checks">
      <Card title={name}>
        <div className="bm-checks__main">
          <Ring percent={s.overall} />
          <ul aria-label={`${name} 거리`}>
            <li>끝남 {s.done} / {s.total}</li>
            <li>진행 중 {s.doing}</li>
            <li>시작 전 {s.waiting}</li>
            {s.none > 0 && <li className="muted">해당 없음 {s.none} (셈에서 뺌)</li>}
          </ul>
        </div>
      </Card>
      <Card title="단계별">
        <Bars groups={s.bySteps} label={`${name} — 단계별`} />
      </Card>
      <Card title="갈래별">
        <Bars groups={s.byTypes} label={`${name} — 갈래별`} />
      </Card>
    </div>
  )
}

export function Gates({ gates, base }: { gates: Gate[]; base: string | null }) {
  if (!gates.length) return null
  const columns: Column<{ g: Gate; i: number }>[] = [
    { key: 'id', header: '관문', render: ({ g }) => g.id },
    { key: 'title', header: '이름', render: ({ g }) => <span className="sentence">{g.title}</span> },
    { key: 'state', header: '상태', render: ({ g }) => <span className="sentence">{g.state}</span> },
    { key: 'turn', header: '차례', render: ({ g }) => (g.turn ? <span className="bm-chip" data-turn={g.turn}>{TURN_LABELS[g.turn]}</span> : <span className="muted">적지 않음</span>) },
    { key: 'issue', header: '이슈', render: ({ g }) => g.issue !== null && <Issue no={g.issue} base={base} /> },
  ]
  return (
    <Section title={`출간 전 관문 (${gates.length})`} tall={gates.length > 12}>
      <DataTable columns={columns} rows={gates.map((g, i) => ({ g, i }))} rowKey={({ i }) => String(i)} />
    </Section>
  )
}

// 단계 값 하나: 막대 + 글자. 거리에서 센 값은 "끝난 거리 / 걸린 거리", 임시 값은 흐린 막대와 "임시"
function StepCell({ cell, provisional }: { cell: Cell; provisional: boolean }) {
  if (!cell) return <span className="muted">해당 없음</span>
  return (
    <span className="bm-step" data-soft={provisional || undefined}>
      <Bar percent={cell.percent} soft={provisional} />
      {cell.counted ? `${cell.counted.done} / ${cell.counted.total}` : `${cell.percent}%`}
      {provisional && ' 임시'}
    </span>
  )
}

/** 글마다 진척. hrefOf = 매니페스트에서 찾은 글의 주소 (없으면 제목만) */
export function Posts({ d, count, hrefOf }: { d: Dashboard; count: ReactNode; hrefOf: (p: PostProgress) => string | null }) {
  const link = useCaptureLink()
  const rows = useMemo(() => postRows(d.posts, d.postSteps, d.items, d.steps).map((p, i) => ({ p, i })), [d])
  if (!rows.length) return null
  const columns: Column<{ p: PostProgress; i: number }>[] = [
    { key: 'order', header: '순서', render: ({ p }) => p.order || p.seq },
    {
      key: 'title',
      header: '제목',
      render: ({ p }) => {
        const href = hrefOf(p)
        return href ? <Link className="sentence" {...link(href)}>{p.title}</Link> : <span className="sentence">{p.title}</span>
      },
    },
    { key: 'series', header: '묶음', render: ({ p }) => <span className="sentence">{p.series}</span> },
    ...d.postSteps.map((s, n): Column<{ p: PostProgress; i: number }> => ({ key: `s${n}`, header: s.provisional ? `${s.label} (임시)` : s.label, render: ({ p }) => <StepCell cell={p.cells[n]} provisional={s.provisional} /> })),
    { key: 'open', header: '남은 거리', render: ({ p }) => p.open || '', align: 'right' },
    { key: 'issues', header: '이슈', render: ({ p }) => <Issues list={p.issues} base={d.issueBase} /> },
  ]
  return (
    <Section title={`글마다 진척 (${rows.length})`} more={count} tall>
      <DataTable columns={columns} rows={rows} rowKey={({ i }) => String(i)} />
    </Section>
  )
}

/** 점검 거리 하나하나. 접어 둔다 — 위의 셈이 무엇을 센 것인지 볼 때 편다 */
export function Items({ d, name }: { d: Dashboard; name: string }) {
  if (!d.items.length) return null
  const columns: Column<{ it: DashItem; i: number }>[] = [
    { key: 'title', header: '거리', render: ({ it }) => <span className="sentence">{it.title}</span> },
    { key: 'type', header: '갈래', render: ({ it }) => it.type },
    ...d.steps.map((s, n): Column<{ it: DashItem; i: number }> => ({ key: `s${n}`, header: s.label, render: ({ it }) => (it.values[n] === null ? <span className="muted">해당 없음</span> : `${it.values[n]}%`) })),
    { key: 'posts', header: '걸린 글', render: ({ it }) => it.posts.length, align: 'right' },
    { key: 'issue', header: '이슈', render: ({ it }) => it.issue !== null && <Issue no={it.issue} base={d.issueBase} /> },
  ]
  return (
    <details className="bm-items">
      <summary>
        {name} 거리 {d.items.length}개 모두 보기
      </summary>
      <div className="bm-tall" role="region" aria-label={`${name} 거리`} tabIndex={0}>
        <DataTable columns={columns} rows={d.items.map((it, i) => ({ it, i }))} rowKey={({ i }) => String(i)} />
      </div>
    </details>
  )
}

/** 이슈 고리가 어디로 가나 한 줄 */
export const IssueHost = ({ base }: { base: string | null }) => base && <span>이슈 번호는 {hostOf(base)}에서 열린다</span>
