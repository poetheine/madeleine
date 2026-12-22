import type { PageSchema } from '@schemas/page-schema'
import { useState } from 'react'
import { getTrash, restoreTrashed, trashOfApp, type TrashItem, type TrashKind } from '@/entities/page-data'
import { MockToggle } from '@madeleine/foundry/mock-toggle'
import { useFetch } from '@madeleine/foundry/api'
import { formatKst, useMock, useTerms } from '@madeleine/foundry/lib'
import { usePersona, usePersonas } from '@madeleine/foundry/persona'
import { Loadable } from '@madeleine/foundry/ui'
import { announceChange, display, mockRow, useResolvedCells } from '@/widgets/schema-views'

// 휴지통 (앱마다, spec-parent-data.md 14절 · plan-route-rule.md 5-6절).
// 데이터는 각 표에 그대로 있고 지운 때(deleted_at)만 적혀 있다. 이 화면이 모든 표의 지운 줄을 모아 보여 준다.
// 먼저 지금 주소의 앱으로 거른다 — 그 앱의 표와 공통 표(app '*')만. 그 안에서 처음에는 지금 페르소나의 것만, "전체"를 켜면 그 앱의 모두
// 아직 없는 것: 완전히 비우기 (지우기 API를 따로 열어야 해서 다음 단계)

function TrashGroup({ page, items, kinds, app, onRestored, mocked }: { page: PageSchema; items: TrashItem[]; kinds: readonly TrashKind[]; app: string; onRestored: (m: string) => void; mocked: boolean }) {
  const { seed } = useMock()
  const cells = useResolvedCells(page, seed)
  const [busy, setBusy] = useState<number | string | null>(null)
  const [error, setError] = useState<string | null>(null)
  if (!cells) return <p className="muted">읽는 중…</p>
  const shown = page.summary ?? cells.filter((c) => c.type !== 'textarea').slice(0, 3).map((c) => c.key)
  const restore = async (item: TrashItem) => {
    setBusy(item.row.id)
    setError(null)
    try {
      await restoreTrashed(item.table, item.row.id, kinds, app) // 받은 것은 전용 길 (entities/page-data restorePathOf). 다른 앱의 줄이면 API가 거절
      announceChange(item.table)
      onRestored(`되살림: ${page.title}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }
  return (
    <section className="manifest-group">
      <h3 className="section-title">
        {page.title}
        <span className="manifest-group__meta">{items.length}줄</span>
      </h3>
      <ul className="schema-list__rows trash-list">
        {items.map((item) => {
          const r = mockRow(item.row, page.cells, item.table, seed)
          return (
            <li key={`${item.table}-${item.row.id}`}>
              <div className="schema-list__row">
                {shown.map((k, i) => {
                  const text = display(
                    cells.find((c) => c.key === k),
                    r[k],
                  )
                  return (
                    <span key={k} className={i === 0 ? 'schema-list__main' : 'schema-list__sub'}>
                      {text || (i === 0 ? '(비어 있음)' : '')}
                    </span>
                  )
                })}
                <span className="trash-tag">지운 때 {formatKst(item.row.deletedAt)}</span>
                <span className="schema-list__tools trash-list__actions">
                  {!mocked && (
                    <button type="button" disabled={busy === item.row.id} onClick={() => restore(item)}>
                      {busy === item.row.id ? '되살리는 중…' : '되살리기'}
                    </button>
                  )}
                </span>
              </div>
            </li>
          )
        })}
      </ul>
      {error && <p className="error">되살리지 못함: {error}</p>}
    </section>
  )
}

// kinds = 데이터 길 밖의 표를 되살리는 길 (받은 것 — 그 묶음이 준다, app/parts)
export function TrashPage({ kinds = [] }: { kinds?: readonly TrashKind[] }) {
  const persona = usePersona()
  const personas = usePersonas()
  const trash = useFetch(getTrash, [])
  const terms = useTerms()
  const { seed } = useMock()
  const mine = persona.pages?.persona ?? null // 페이지 스키마가 있는 페르소나만 자기 것이 있다
  const [all, setAll] = useState(mine === null)
  const [message, setMessage] = useState<string | null>(null)
  const nameOf = (id: string) => personas.find((p) => p.pages?.persona === id || p.id === id)?.label ?? id
  return (
    <div className="page">
      <header className="page__head">
        <h2>
          휴지통
          <span className="page__sub">이 앱과 공통 자료 · 지운 줄은 각 표에 그대로 있다</span>
        </h2>
        <div className="page__actions">
          {mine !== null && (
            <label className="checkbox">
              <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> 전체 페르소나
            </label>
          )}
          <MockToggle />
          <button type="button" onClick={trash.reload}>
            새로 보기
          </button>
        </div>
      </header>
      <p className="muted">되살리면 원래 화면에 그대로 돌아간다. 완전히 비우기는 아직 없다 (다음 단계).</p>
      {message && <p className="save-note">{message}</p>}
      <Loadable state={trash.state} retry={trash.reload}>
        {(fetched) => {
          const items = trashOfApp(fetched, persona.app)
          const visible = all || mine === null ? items : items.filter((i) => i.personas.includes(mine))
          if (visible.length === 0) return <p className="muted">비어 있음{!all && mine !== null && items.length > 0 ? ` (다른 페르소나에 ${items.length}줄 — "전체 페르소나")` : ''}</p>
          // 그 줄을 그리는 페이지 스키마별로 묶는다
          const groups = new Map<string, { page: PageSchema; items: TrashItem[] }>()
          for (const item of visible) {
            if (!item.page) continue
            const g = groups.get(item.page.id) ?? { page: item.page, items: [] }
            g.items.push(item)
            groups.set(item.page.id, g)
          }
          return (
            <>
              {[...groups.values()].map((g) => (
                <div key={g.page.id}>
                  {all && <p className="muted">{g.page.persona && `${nameOf(g.page.persona)} · `}{terms ? g.page.source.table : g.page.title}</p>}
                  <TrashGroup
                    page={g.page}
                    items={g.items}
                    kinds={kinds}
                    app={persona.app}
                    mocked={seed !== null}
                    onRestored={(m) => {
                      setMessage(m)
                      trash.reload()
                    }}
                  />
                </div>
              ))}
            </>
          )
        }}
      </Loadable>
    </div>
  )
}
