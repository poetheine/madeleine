import type { ListMode, PageSchema } from '@schemas/page-schema'
import { useState } from 'react'
import { getRows, getSingle, type Row } from '@/entities/page-data'
import { useFetch } from '@madeleine/foundry/api'
import { useMock } from '@madeleine/foundry/lib'
import { Loadable, ReadFailed, Reads } from '@madeleine/foundry/ui'
import { KeywordBoard } from './expand/KeywordBoard'
import { LibraryBoard } from './expand/LibraryBoard'
import { LinkBoard } from './expand/LinkBoard'
import { display, mockRow, useCellsRead, type ResolvedCell } from './lib'
import { NutritionLine, sumAmounts, useNutrition } from './nutrition'
import { RowEditor } from './RowEditor'

// 뷰 셋 (spec-parent-data.md 10절, 첫 뷰 = form · list · week-grid). 뷰는 데이터가 무엇인지 모른다:
// 받는 것은 페이지 스키마(source · cells · group · summary)뿐

type ViewProps = { page: PageSchema; cells: ResolvedCell[]; mocked: boolean; seed: number | null; mode?: ListMode; onMessage: (m: string) => void }

// ── form: 줄 하나를 칸으로 (source.single = 설정) ──
function FormView({ page, cells, mocked, onMessage }: ViewProps) {
  const row = useFetch(() => getSingle(page.source.table), [page.source.table])
  return (
    <Reads states={[row.state]}>
      <Loadable state={row.state}>
        {(data) => (
          <RowEditor
            key={JSON.stringify(data)}
            page={page}
            cells={cells}
            row={data}
            mocked={mocked}
            canDelete={false}
            title={page.title}
            onDone={(m) => {
              onMessage(m)
              row.reload()
            }}
          />
        )}
      </Loadable>
    </Reads>
  )
}

// ── list: 한 줄씩. 누르면 그 줄을 고치는 칸이 열린다. 지운 줄은 여기 없고 휴지통에 ──
function ListView({ page, cells, mocked, seed, onMessage }: ViewProps) {
  const rows = useFetch(() => getRows(page.source.table, { order: page.source.order }), [page.source.table])
  const [open, setOpen] = useState<Row | 'new' | null>(null)
  const shown = page.summary ?? cells.slice(0, 3).map((c) => c.key)
  const cellOf = (key: string) => cells.find((c) => c.key === key)
  // nutrition "recipe": 줄(레시피)마다 1인분 영양
  const loaded = rows.state.status === 'ready' ? rows.state.data : []
  const nutrition = useNutrition(page.nutrition === 'recipe' ? loaded.map((r) => r.id) : [])
  const done = (m: string) => {
    onMessage(m)
    setOpen(null)
    rows.reload()
  }
  return (
    <Reads states={[rows.state]}>
      <Loadable state={rows.state}>
        {(data) => {
          return (
          <div className="schema-list">
            <div className="schema-list__bar">
              <span className="muted">{data.length}줄</span>
              <span className="schema-list__tools">
                {!mocked && (
                  <button type="button" onClick={() => setOpen('new')}>
                    + 새로
                  </button>
                )}
              </span>
            </div>
            {open === 'new' && <RowEditor page={page} cells={cells} row={null} mocked={mocked} onDone={done} onCancel={() => setOpen(null)} />}
            {data.length === 0 && open !== 'new' && <p className="muted">아직 없음</p>}
            <ul className="schema-list__rows">
              {data.map((raw) => {
                const r = mockRow(raw, page.cells, page.source.table, seed)
                const isOpen = open !== 'new' && open?.id === r.id
                return (
                  <li key={r.id} className={isOpen ? 'is-open' : undefined}>
                    <button type="button" className="schema-list__row" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : raw)}>
                      {shown.map((k, i) => {
                        const text = display(cellOf(k), r[k])
                        return (
                          <span key={k} className={i === 0 ? 'schema-list__main' : 'schema-list__sub'}>
                            {text || (i === 0 ? '(비어 있음)' : '')}
                          </span>
                        )
                      })}
                      {page.nutrition === 'recipe' && (() => {
                        const nu = nutrition.get(raw.id)
                        return nu ? <NutritionLine a={nu.perServing} counted={nu.counted} total={nu.total} /> : null
                      })()}
                    </button>
                    {isOpen && <RowEditor page={page} cells={cells} row={raw} mocked={mocked} onDone={done} onCancel={() => setOpen(null)} />}
                  </li>
                )
              })}
            </ul>
          </div>
          )
        }}
      </Loadable>
    </Reads>
  )
}

// ── week-grid: 가로 = 요일, 세로 = group.rows 칸의 옵션 순서 ──
const pad = (n: number) => String(n).padStart(2, '0')
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` // 이 PC의 날짜 (한국 시간)
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const mondayOf = (d: Date) => addDays(d, -((d.getDay() + 6) % 7))
const DAY = ['월', '화', '수', '목', '금', '토', '일']

function WeekGridView({ page, cells, mocked, seed, onMessage }: ViewProps) {
  const [start, setStart] = useState(() => mondayOf(new Date()))
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i))
  const field = page.source.week!
  const from = ymd(days[0])
  const to = ymd(days[6])
  const rows = useFetch(() => getRows(page.source.table, { field, from, to, order: page.source.order }), [page.source.table, from])
  const [open, setOpen] = useState<{ row: Row | null; defaults: Record<string, unknown> } | null>(null)
  const rowKey = page.group!.rows
  const colKey = page.group!.columns
  const rowCell = cells.find((c) => c.key === rowKey) as ResolvedCell & { options: { value: string; label: string }[] }
  const shownKeys = cells.filter((c) => c.key !== rowKey && c.key !== colKey && c.type !== 'textarea').map((c) => c.key)
  const today = ymd(new Date())
  // nutrition "meal": 끼니마다 이은 레시피의 1인분 합 · 아래 줄에 하루 합
  const loaded = rows.state.status === 'ready' ? rows.state.data : []
  const recipeIdsOf = (r: Row) => (Array.isArray(r.recipes) ? (r.recipes as unknown[]).map(Number).filter(Number.isInteger) : [])
  const nutrition = useNutrition(page.nutrition === 'meal' ? loaded.flatMap(recipeIdsOf) : [])
  const mealSum = (r: Row) => sumAmounts(recipeIdsOf(r).map((id) => nutrition.get(id)))
  const done = (m: string) => {
    onMessage(m)
    setOpen(null)
    rows.reload()
  }
  return (
    // 못 닿아 안내가 서는 동안에도 열어 둔 고침 칸은 감추기만 한다
    <Reads states={[rows.state]}>
      <div className="week-grid">
        <div className="week-grid__bar">
          <button type="button" onClick={() => setStart(addDays(start, -7))}>
            ← 지난주
          </button>
          <button type="button" onClick={() => setStart(mondayOf(new Date()))}>
            이번 주
          </button>
          <button type="button" onClick={() => setStart(addDays(start, 7))}>
            다음 주 →
          </button>
          <span className="muted">
            {from} ~ {to}
          </span>
        </div>
        <Loadable state={rows.state}>
          {(data) => {
            return (
            <>
            <table className="week-grid__table">
              <thead>
                <tr>
                  <th scope="col" />
                  {days.map((d, i) => (
                    <th key={i} scope="col" className={ymd(d) === today ? 'is-today' : undefined}>
                      {DAY[i]} <span className="muted">{d.getMonth() + 1}/{d.getDate()}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rowCell.options.map((opt) => (
                  <tr key={String(opt.value)}>
                    <th scope="row">{opt.label}</th>
                    {days.map((d) => {
                      const date = ymd(d)
                      const here = data.filter((r) => r[colKey] === date && String(r[rowKey]) === String(opt.value))
                      return (
                        <td key={date} className={date === today ? 'is-today' : undefined}>
                          {here.map((raw) => {
                            const r = mockRow(raw, page.cells, page.source.table, seed)
                            return (
                              <button key={r.id} type="button" className="week-grid__item" onClick={() => setOpen({ row: raw, defaults: {} })}>
                                {shownKeys.map((k) => {
                                  const text = display(cells.find((c) => c.key === k), r[k])
                                  return text ? (
                                    <span key={k} className={k === shownKeys[0] ? 'week-grid__main' : 'week-grid__sub'}>
                                      {text}
                                    </span>
                                  ) : null
                                })}
                                {page.nutrition === 'meal' && recipeIdsOf(raw).length > 0 && (() => {
                                  const s = mealSum(raw)
                                  return <NutritionLine a={s} counted={s.counted} total={s.total} compact />
                                })()}
                              </button>
                            )
                          })}
                          {!mocked && (
                            <button
                              type="button"
                              className="week-grid__add"
                              aria-label={`${DAY[(d.getDay() + 6) % 7]} ${opt.label} 새로`}
                              onClick={() => setOpen({ row: null, defaults: { [colKey]: date, [rowKey]: opt.value } })}
                            >
                              +
                            </button>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
              {page.nutrition === 'meal' && (
                <tfoot>
                  <tr>
                    <th scope="row">하루 합</th>
                    {days.map((d) => {
                      const date = ymd(d)
                      const s = sumAmounts(data.filter((r) => r[colKey] === date).flatMap(recipeIdsOf).map((id) => nutrition.get(id)))
                      return (
                        <td key={date} className={date === today ? 'is-today' : undefined}>
                          {s.total > 0 ? <NutritionLine a={s} counted={s.counted} total={s.total} label="" /> : <span className="muted">-</span>}
                        </td>
                      )
                    })}
                  </tr>
                </tfoot>
              )}
            </table>
            {page.nutrition === 'meal' && <p className="muted">끼니 · 하루 열량은 이은 레시피의 1인분 합 (추정). * = 계산 못 한 재료가 있음</p>}
            </>
            )
          }}
        </Loadable>
        {open && (
          <RowEditor
            key={open.row ? open.row.id : JSON.stringify(open.defaults)}
            page={page}
            cells={cells}
            row={open.row}
            defaults={open.defaults}
            mocked={mocked}
            title={open.row ? '끼니 고치기' : `새로: ${open.defaults[colKey]} · ${display(rowCell, open.defaults[rowKey])}`}
            onDone={done}
            onCancel={() => setOpen(null)}
          />
        )}
      </div>
    </Reads>
  )
}

const VIEW_PARTS = { form: FormView, list: ListView, 'week-grid': WeekGridView } as const

// 페이지 스키마 하나 → 화면. 뷰 이름으로 부품을 고른다
// mode = 고른 보기 (modes.ts). 보기를 적지 않은 페이지는 없다
export function SchemaView({ page, mode, onMessage }: { page: PageSchema; mode?: ListMode; onMessage: (m: string) => void }) {
  const { seed } = useMock()
  const read = useCellsRead(page, seed)
  // list + expand(펼침 덩이): 찾기 겸 더하기 칸 · 목록 · 옆 칸 (expand/KeywordBoard.tsx). 같은 list 뷰의 한 모양 — 새 뷰가 아니다
  // 링크 표의 list: 호스트로 묶은 목록 · 옆 칸 (expand/LinkBoard.tsx). 책 표의 list: 제목 차례의 목록 · 옆 칸 (expand/LibraryBoard.tsx). 판은 표 이름으로 고르고, 그 판이 가진 보기 가운데 무엇으로 볼지는 페이지 스키마의 modes와 고른 mode가 말한다 (docs/plan/plan-view-switch.md 3절)
  const View = page.view !== 'list' ? VIEW_PARTS[page.view] : page.expand?.length ? KeywordBoard : page.source.table === 'portal.links' ? LinkBoard : page.source.table === 'portal.library' ? LibraryBoard : ListView
  if (!View) return <p className="error">없는 뷰: {page.view}</p>
  if (!read) return <p className="muted">읽는 중…</p>
  return (
    <Reads states={[read.state]}>
      <ReadFailed state={read.state} what="고를 것을" />
      <View page={page} cells={read.cells} mocked={seed !== null} seed={seed} mode={mode} onMessage={onMessage} />
    </Reads>
  )
}
