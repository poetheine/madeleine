import { LigandLayout, type FormData, type LigandNode, type RenderFieldMap } from '@madeleine/ligand'
import type { PageSchema } from '@schemas/page-schema'
import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { AppMark, attachedTo, byHost, findLinkRows, getKeywordLinks, linkRows, placeOf, type AttachedKeyword, type Keyword, type KeywordLink, type Link, type LinkRow } from '@/entities/keyword'
import { filterSummary, LabelChips, labelIdsOf, labelsOfRow, type Label, type LabelFilter } from '@/entities/label'
import { getRows, type Row } from '@/entities/page-data'
import { HeldMarks, SituationChecks, useInto } from '@/entities/situation'
import { loremTitle, rngFor } from '@madeleine/foundry/lib'
import { failedRead, stamp, useReachAgain, type FailedRead } from '@madeleine/foundry/api'
import { Button, Cells, Head, ReadFailed, Reads, ScrollArea, type LeaveGuard } from '@madeleine/foundry/ui'
import { commonTo, useOwnPersona, usePersona } from '@madeleine/foundry/persona'
import { mockRow, toForm, type ResolvedCell } from '../lib'
import { Pager } from '../Pager'
import { bandText } from '../paging'
import { RowEditor } from '../RowEditor'
import { EditBar, EditError, useRowEdit } from '../sameSpot'
import { Detail } from './DetailBar'
import { HeldScopeButtons, useHeldScope } from './heldScope'
import { HeldIn, heldMarksOf, PickButton, PickPanel, PickSaid, usePicking } from './picking'
import { FindBox } from './FindBox'
import { useLabelFilter } from './labelFilter'
import { LabelCellLine, LabelFilterRow } from './LabelFilterRow'
import { LinkKeywords } from './LinkKeywords'
import { toKeyword } from './toKeyword'
import { useRowList } from './useRowList'
import './expand.css'

// 링크 화면: 왼쪽 목록 · 오른쪽 옆 칸(주소 전체). 폭 · 접힘은 키워드 게시판과 같다 (docs/plan/plan-keyword-link-ui.md 7절 · 교정 1).
// 바깥에 요청하는 것은 없다 — [열기]는 누를 때만 사용자의 브라우저가 간다.
// 레이블 (docs/plan/plan-labels.md 8절, 걸음 4): 호스트 + 경로 줄 맨 앞에 칩 · 머리 줄 아래 거르기 줄 · 옆 칸 고치기에 레이블 칸 — 키워드 게시판과 같은 부품.
// 링크의 이름 칸 label(화면 글 "이름")과 레이블 칸 labelIds(화면 글 "레이블")는 다른 것이다 (10절 · 정한 것 7)
// 고르기 · 옮기기 · 쪽 · 펼치기 · 글쇠는 useRowList가 한다 (컨베이어 — docs/plan/plan-conveyor-list.md 11-1절). 목록 칸은 머리 줄 아래부터 화면 바닥까지.
// 줄은 호스트 차례 그대로지만, 돌면 묶음이 쪼개지므로 묶음 머리를 빼고 줄마다 호스트를 적는다 (정한 것 10).
// 목록은 Tab으로 한 번 닿고(listbox, aria-activedescendant) 줄 머리는 Tab 차례에 넣지 않는다

type Props = { page: PageSchema; cells: ResolvedCell[]; mocked: boolean; seed: number | null; onMessage: (m: string) => void }

type Loaded = { links: Link[]; joins: KeywordLink[]; keywords: Keyword[]; rows: Row[]; joined: boolean }

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const toLink = (r: Row): Link => ({ id: r.id, url: str(r.url), label: str(r.label), origin: r.origin === 'fetched' ? 'fetched' : 'hand', fetchedAt: null })
const PATH_MAX = 64 // 글자 수 — 좁으면 칸 폭에서 한 번 더 줄인다 (CSS)

// 목업 표시 중: 이름은 다른 화면과 같은 가짜 글, 주소는 지어낸 호스트 (가짜 글은 주소가 아니라 묶을 수 없다)
const MOCK_HOSTS = ['docs.example.com', 'git.example.org', 'blog.example.net']
const mockLink = (r: Row, page: PageSchema, seed: number | null): Row =>
  seed === null ? r : { ...mockRow(r, page.cells, page.source.table, seed), url: `https://${MOCK_HOSTS[r.id % MOCK_HOSTS.length]}/mock/${r.id}` }

export function LinkBoard({ page, cells, mocked, seed, onMessage }: Props) {
  const base = useId().replace(/:/g, '')
  const table = page.source.table
  const personaBase = useOwnPersona().base // 설정으로 가는 고리에 쓴다 — 상황에는 설정이 없다
  // 레이블: 페이지 스키마에 labelIds 칸이 있으면 줄에 칩 · 머리 줄 아래 거르기 줄 (키워드 게시판과 같은 길 — labelFilter.ts)
  const wantsLabels = page.cells.some((c) => c.key === 'labelIds')
  const lf = useLabelFilter(wantsLabels, seed)
  const { shownLabels, filter, filtering, filterKey, fetchLabels, receive } = lf
  const [data, setData] = useState<Loaded | null>(null)
  const [loadError, setLoadError] = useState<FailedRead | null>(null)
  const turn = useRef(0) // 겹쳐 읽으면 마지막 것만 보인다 — 이어서 붙일 때 앞의 읽기가 늦게 와 방금 붙인 것을 지우지 않게
  const load = useCallback(async () => {
    const asked = stamp()
    const mine = ++turn.current
    try {
      const [rows, extra, lbs] = await Promise.all([
        getRows(table, { order: page.source.order }),
        Promise.all([getKeywordLinks(), getRows('portal.keywords', { order: ['-updatedAt'] })]).catch(() => null), // 붙은 키워드를 못 읽어도 링크는 보인다
        fetchLabels(),
      ])
      if (mine === turn.current)
        setData({
          rows,
          links: rows.map(toLink),
          joins: extra?.[0] ?? [],
          keywords: (extra?.[1] ?? []).map(toKeyword),
          joined: !!extra,
        })
      receive(lbs) // 거르기: 처음 받으면 주소 값으로, 그 뒤에는 휴지통으로 간 레이블만 조용히 뺀다
      setLoadError(null)
      return rows
    } catch (e) {
      setLoadError(failedRead(e, asked))
      return null
    }
  }, [table, fetchLabels]) // eslint-disable-line react-hooks/exhaustive-deps -- order는 표와 함께 정해져 있다 · receive는 늘 같다
  useEffect(() => {
    void load()
  }, [load])
  useReachAgain(!!loadError?.unreachable && !data, load)

  // 화면이 열려 있는 동안 줄은 제 호스트 안의 자리를 지킨다 (byHost)
  const placed = useRef<LinkRow[] | null>(null)
  const keywords = useMemo(() => {
    if (!data) return []
    return seed === null ? data.keywords : data.keywords.map((k) => ({ ...k, term: loremTitle(rngFor(seed, 'portal.keywords', k.id, 'term'), 1, 3) }))
  }, [data, seed])
  const all = useMemo(() => {
    if (!data) return []
    const links = data.rows.map((r) => toLink(mockLink(r, page, seed)))
    return byHost(linkRows(links, data.joins, keywords), placed.current)
  }, [data, keywords, seed, page])
  useEffect(() => {
    placed.current = all.length ? all : placed.current
  }, [all])
  // 줄마다 붙은 레이블 id (저장 차례 — 칩은 설정의 차례로 그린다)
  const labelIdsById = useMemo(() => new Map((data?.rows ?? []).map((r) => [r.id, labelIdsOf(r.labelIds)])), [data])
  const idsOfRow = (r: LinkRow) => labelIdsById.get(r.link.id) ?? []
  // 레이블 거르기: 거르는 곳은 화면 — 모든 줄을 이미 받아 온다 (8-3절). 쪽 · 차례 · 앞뒤는 걸러진 줄에서
  // 찾기 칸 (#64, 2026-12-21): 이름 → 주소 → 메모 (findLinkRows). 목업 표시 중에는 보이는 가짜 글로 찾는다. 찾는 말 그리고 레이블 (둘 다 맞는 줄)
  const [q, setQ] = useState('')
  const noteById = useMemo(() => new Map((data?.rows ?? []).map((r) => [r.id, str(mockLink(r, page, seed).note)])), [data, page, seed])
  const scope = useHeldScope(data?.rows ?? [])
  const pool = all.filter((r) => scope.keeps(r.link.id))
  const matches = q.trim() ? findLinkRows(q, pool, (r) => noteById.get(r.link.id) ?? '') : null
  const found = matches ? matches.map((m) => m.row) : pool
  const visible = filtering ? found.filter((r) => lf.keeps(idsOfRow(r))) : found

  const list = useRowList({
    base,
    table,
    rows: data?.rows ?? null,
    all,
    visible,
    idOf: (r) => r.link.id,
    nameOf: (r) => r.name,
    q,
    filterKey,
    only: scope.only,
    reveal: scope.show,
    mocked,
    load,
    clearFind: () => setQ(''),
    onAddress: lf.fromAddress, // 주소의 ?labels= (고리로 받은 거르기). 레이블을 아직 안 받았으면 받을 때 쓴다
    onMessage,
  })
  const { openId, setOpenId, open, active, ids, view, conv, setSaid, round, guard, toFirst } = list
  const { ask, mark } = guard
  const openRaw = data?.rows.find((r) => r.id === openId)
  const persona = usePersona()
  const into = useInto()
  const rowById = useMemo(() => new Map((data?.rows ?? []).map((r) => [r.id, r])), [data])
  const nameOf = (id: number) => all.find((r) => r.link.id === id)?.name ?? `${id}번`
  const picking = usePicking({ table, rows: data?.rows ?? [], nameOf, load, ids, opened: openId !== null, mocked, focusList: list.focusList })
  const clickRow = (id: number, shift: boolean) => list.clickRow(id, picking.on ? () => picking.click(id, shift) : undefined)
  const onKey = (e: KeyboardEvent<HTMLElement>, inField: boolean) => {
    if (e.nativeEvent.isComposing || picking.onKey(e, inField, active, inField && !!q)) return
    list.onKey(e, inField, (from, to) => picking.extends(e, inField) && picking.span(from, to))
  }

  // 붙은 키워드를 붙이고 뗀 뒤 (LinkKeywords): 잇는 줄을 바로 보이고 다시 읽는다 (키워드의 고친 때 · 다른 곳에서 바뀐 것). 줄의 자리는 그대로
  const attached = useMemo(() => (typeof openId === 'number' && data ? attachedTo(openId, data.joins, keywords) : []), [openId, data, keywords])
  const joinsChanged = (change: (joins: KeywordLink[]) => KeywordLink[]) => {
    setData((d) => d && { ...d, joins: change(d.joins) })
    void load()
  }
  // 보내는 사이 다른 줄로 옮겼거나 접었으면 그 줄의 알림으로 읽히지 않게 화면 머리에, 어느 링크인지 적어
  const openNow = useRef(openId)
  openNow.current = openId
  const sayOf = (r: LinkRow) => (m: string) => {
    if (openNow.current === r.link.id) setSaid(m)
    else if (m) onMessage(`${r.name}: ${m}`)
  }

  const setFilter = (f: LabelFilter) => {
    lf.setFilter(f)
    toFirst()
  }
  const setAll = (to: boolean) => {
    scope.setAll(to)
    toFirst()
  }
  // 새 링크 폼: 레이블이 0개면 빈 고르기 칸을 그리지 않는다 (만든 뒤 옆 칸에서 설정으로 가는 한 줄)
  const newCells = wantsLabels && !shownLabels.length ? cells.filter((c) => c.key !== 'labelIds') : cells

  if (loadError && !data)
    return (
      <Reads states={[loadError]}>
        <ReadFailed state={loadError} what="목록을" />
      </Reads>
    )
  if (!data) return <p className="muted">읽는 중…</p>

  return (
    <div className="kb-board">
      <HeldScopeButtons scope={scope} total={all.length} onPick={setAll} />
      {/* 목록 위 덩어리는 키워드 화면과 같은 부품 (#64, 2026-12-21) — 이름표 · 찾기 칸 · 거르기 줄 · 요약 줄. 찾기만 하고 더하지 않는다:
          새 링크는 요약 줄 오른쪽의 [+ 새로]로, 또는 메모 칸에 주소를 붙여 넣어 */}
      <FindBox
        id={`${base}-q`}
        label={`${page.title} — 찾기`}
        placeholder="이름 · 주소 · 메모 (예: docs)"
        value={q}
        onChange={(v) => {
          setQ(v)
          toFirst()
        }}
        onKeyDown={(e) => onKey(e, true)}
        listId={`${base}-list`}
        expanded={view.items.length > 0}
        activeId={active === undefined ? undefined : `${base}-row-${active}`}
        filter={wantsLabels && <LabelFilterRow labels={shownLabels} filter={filter} onChange={setFilter} manageTo={`${personaBase}/settings#labels`} />}
        summary={
          (filtering
            ? `${matches ? `「${q.trim()}」 맞는 줄 가운데 ` : ''}${filterSummary(filter, shownLabels, visible.length, found.length)}`
            : matches
              ? `「${q.trim()}」 — 맞는 줄 ${matches.length} · 이름 · 주소 · 메모에서`
              : `${pool.length}개 · 호스트 차례 · ${picking.on ? '↓ ↑ 줄 옮기기 · Space 고르기 · Esc 그만두기' : '↓ ↑ 고르기 · Enter 펼치기 · Esc 접기'}${view.pages > 1 ? ' · PageDown PageUp 쪽' : ''}`) +
          (matches && visible.length === 0 ? (mocked ? ' · 목업 표시 중에는 더하지 않는다' : ' · 여기서는 더하지 않는다 — [+ 새로] 또는 메모 칸에 주소 붙여 넣기') : '') +
          (data.joined ? '' : ' · 붙은 키워드를 읽지 못함')
        }
        end={
          !mocked && (
            <>
              <PickButton picking={picking} onBegin={() => ask(() => (setOpenId(null), setSaid(''), picking.begin()))} />
              <Button
                label="+ 새로"
                size="sm"
                onClick={() =>
                  ask(() => {
                    setSaid('')
                    into.set(null)
                    setOpenId('new')
                  })
                }
              />
            </>
          )
        }
        pick={list.pick}
      />
      <div className="kb-body" {...list.bodyProps}>
        <div className="kb-main">
          {all.length === 0 ? (
            <div className="kb-empty">
              <p>아직 없다.</p>
              <p>[+ 새로]로 주소를 더하거나, 키워드의 옆 칸에서 링크를 붙인다.</p>
            </div>
          ) : (
            <ScrollArea ref={list.boxRef} className="kb-box">
              <ul
                ref={list.listRef}
                id={`${base}-list`}
                className="kb-rows kb-rows--conveyor lb-rows"
                role="listbox"
                aria-label={`${page.title} ${view.page}쪽`}
                tabIndex={0}
                aria-multiselectable={picking.on || undefined}
                data-picking={picking.on || undefined}
                aria-activedescendant={active === undefined ? undefined : `${base}-row-${active}`}
                onKeyDown={(e) => onKey(e, false)}
              >
                {/* 보이는 차례 = 읽는 차례 (정한 것 7): [맨 위 줄 … 쪽 끝] · 띠 · [쪽 처음 … 맨 위 줄 앞] */}
                {[...conv.ahead, ...conv.passed].flatMap(({ item: r, inPage }, i) => {
                  const band =
                    i === conv.ahead.length ? (
                      <li key="band" className="kb-band" aria-hidden="true">
                        {bandText(view, conv.passed.length)}
                      </li>
                    ) : null
                  const id = r.link.id
                  const g = view.from - 1 + inPage // 걸러진 전체에서 몇째 (0부터)
                  const first = inPage === 0 // 쪽의 처음 (원래 맨 위 줄)
                  const isOpen = openId === id
                  const place = placeOf(r, PATH_MAX)
                  return [
                    band,
                    <li
                      key={id}
                      id={`${base}-row-${id}`}
                      role="option"
                      aria-selected={picking.on ? picking.has(id) : active === id}
                      aria-posinset={g + 1}
                      aria-setsize={visible.length}
                      className={`kb-row${isOpen ? ' kb-row--open' : ''}${active === id ? ' kb-row--active' : ''}${first ? ' kb-row--first' : ''}${picking.has(id) ? ' kb-row--picked' : ''}`}
                    >
                      <button
                        type="button"
                        tabIndex={-1}
                        className="kb-row__head lb-row"
                        aria-expanded={picking.on ? undefined : isOpen}
                        aria-controls={isOpen ? `${base}-detail` : undefined}
                        onClick={(e) => clickRow(id, e.shiftKey)}
                      >
                        <span className="kb-row__n" aria-hidden="true">
                          {g + 1}
                        </span>
                        <span className="lb-row__name">
                          <span className="kb-row__caret" aria-hidden="true">
                            {picking.on ? <span className="kb-check">✓</span> : isOpen ? '▸ ' : ''}
                          </span>
                          <span className="kb-row__term">{r.name}</span>
                          {!r.named && <span className="kb-tag">이름 없음</span>}
                          {r.twins.length > 0 && <span className="kb-tag">비슷한 주소 {r.twins.length}</span>}
                          {first && <span className="kb-tag kb-tag--first">쪽의 처음</span>}
                        </span>
                        <span className="lb-row__path">
                          {wantsLabels && <LabelChips labels={labelsOfRow(idsOfRow(r), shownLabels)} />}
                          <HeldMarks of={heldMarksOf(rowById.get(id), picking.situations, scope.only ? persona.id : null)} />
                          {r.verdict.kind === 'app' ? (
                            // 앱 링크: 앱 이름 딱지 + 갈 곳 (링크 이름과 따로, C4)
                            <>
                              <AppMark app={r.verdict} /> {place.path}
                            </>
                          ) : (
                            <>
                              <span className="lb-row__host">{place.host}</span>
                              {place.path}
                            </>
                          )}
                          {r.verdict.kind === 'blocked' && (
                            <>
                              {' '}
                              <span className="kb-tag">열 수 없음</span>
                            </>
                          )}
                        </span>
                        <span className="lb-row__kw">
                          {r.keywords.length
                            ? r.keywords
                                .slice(0, 2)
                                .map((k) => k.term)
                                .join(' · ') + (r.keywords.length > 2 ? ` · 외 ${r.keywords.length - 2}` : '')
                            : data.joined && '키워드 없음'}
                        </span>
                      </button>
                    </li>,
                  ]
                })}
                {view.items.length > 0 && conv.passed.length === 0 && (
                  <li key="band" className="kb-band" aria-hidden="true">
                    {bandText(view, 0)}
                  </li>
                )}
                {visible.length === 0 && <li className="kb-sec__note kb-rows__none">{scope.only && !matches && !filtering ? '아직 담긴 것이 없다' : matches ? '맞는 줄이 없다 — 찾는 말을 바꾸거나 거르기를 푼다' : '맞는 줄이 없다 — 거르기를 풀거나 레이블을 바꾼다'}</li>}
              </ul>
            </ScrollArea>
          )}
          {all.length > 0 && <Pager {...list.pagerProps} label={page.title} />}
        </div>

        <Detail floating label={page.title} {...list.detailProps}>
          {openId === 'new' ? (
            <RowEditor key={`new-${round}`} page={page} cells={newCells} row={null} mocked={mocked} title="새 링크" size="sm" onDone={(m) => (into.set(null), void list.added(into.ids.length ? `새로 적고 ${into.namesOf(into.ids)}에 담음` : m))} onDirty={(d) => mark('new', d)} more={into.ids.length ? { situationIds: into.ids } : undefined} foot={!mocked && <SituationChecks legend="담을 상황" of={into.situations} has={(id) => into.ids.includes(id)} noteOf={(id) => (id === into.here ? '지금 여기' : '')} onFlip={(s) => into.flip(s.id)} />} onFailed={() => into.ids.length && into.reload()} />
          ) : open && openRaw ? (
            <LinkDetail
              key={`${open.link.id}-${round}`}
              id={`${base}-detail`}
              row={open}
              raw={openRaw}
              shown={mockLink(openRaw, page, seed)}
              page={page}
              cells={cells}
              mocked={mocked}
              guard={guard}
              joined={data.joined}
              attached={attached}
              keywords={keywords}
              onJoins={joinsChanged}
              onStale={() => void load()}
              onSayJoins={sayOf(open)}
              held={<HeldIn table={table} row={openRaw} mocked={mocked} nameOf={nameOf} load={load} onSay={sayOf(open)} />}
              labels={wantsLabels ? shownLabels : undefined}
              settingsTo={`${personaBase}/settings#labels`}
              onSay={setSaid}
              onChanged={list.changed}
            />
          ) : picking.on ? (
            <PickPanel picking={picking} />
          ) : (
            <>
            <PickSaid picking={picking} />
            <p className="kb-sec__note">줄을 고르면 (↓ ↑ 다음 Enter, 또는 누르기) 여기에 주소 전체가 펼쳐진다</p>
            </>
          )}
        </Detail>
      </div>
    </div>
  )
}

// 주소 칸은 한 줄 칸이지만 길어서, 보기 · 고치기 모두 전체가 보이게 여러 줄로. 줄바꿈은 주소가 아니므로 걷는다
const oneLine = (f: FormData): FormData => ({ ...f, url: str(f.url).replace(/[\r\n]+/g, '') })

const longAddress = (cells: ResolvedCell[]) => cells.map((c) => (c.key === 'url' ? ({ ...c, type: 'textarea', rows: 2 } as ResolvedCell) : c))

function nodesOf(cells: ResolvedCell[]): LigandNode[] {
  const fields = cells.map((c) => ({ ...c, span: 2 }))
  fields.sort((a, b) => Number(b.key === 'label') - Number(a.key === 'label')) // 이름 먼저
  return [{ type: 'block', columns: 2, variant: 'table', labelWidth: '4.5em', fields }]
}

// 보기 모드의 주소 칸: 글 대신 링크 — 값을 눌러 바로 열게 (#64). 글은 적어 둔 주소 그대로, href는 다시 본 판정(#75) —
// 웹은 새 탭, 앱은 새 탭 없이. 막힌 주소는 이 칸을 쓰지 않는다(기본 글 그대로). 높이 판은 ligand의 보기 칸과 같은 모양이라 고치기로 바꿔도 자리가 같다
function AddressView({ text, verdict }: { text: string; verdict: Exclude<LinkRow['verdict'], { kind: 'blocked' }> }) {
  return (
    <div className="lig-field lig-field--textarea">
      <div className="lig-field-size" aria-hidden="true" data-text={`${text}\u200b`} style={{ '--lig-rows': 2 } as CSSProperties} />
      <div className="lig-field-view">
        {verdict.kind === 'web' ? (
          <a className="lb-addr" href={verdict.href} target="_blank" rel="noopener noreferrer">
            {text}
          </a>
        ) : (
          <a className="lb-addr" href={verdict.href} rel="noopener noreferrer" data-app-link={verdict.app}>
            {text}
          </a>
        )}
      </div>
    </div>
  )
}

type DetailProps = {
  id: string
  row: LinkRow
  raw: Row
  shown: Row
  page: PageSchema
  cells: ResolvedCell[]
  mocked: boolean
  guard: LeaveGuard
  joined: boolean
  attached: AttachedKeyword[] // 이 링크에 붙은 키워드 (잇는 줄 id · 역할과 함께)
  keywords: Keyword[]
  onJoins: (change: (joins: KeywordLink[]) => KeywordLink[]) => void
  onStale: () => void
  onSayJoins: (m: string) => void
  held: ReactNode // 담긴 상황 (HeldIn)
  labels?: Label[] // 살아 있는 레이블, 설정의 차례 (페이지 스키마에 labelIds 칸이 있을 때만)
  settingsTo: string // 설정 › 레이블 주소
  onSay: (m: string) => void
  onChanged: (m: string) => Promise<void>
}

function LinkDetail({ id, row, raw, shown, page, cells: given, mocked, guard, joined, attached, keywords, onJoins, onStale, onSayJoins, held, labels, settingsTo, onSay, onChanged }: DetailProps) {
  const root = useRef<HTMLDivElement>(null)
  const { base } = usePersona()
  const cells = useMemo(() => longAddress(given), [given])
  const edit = useRowEdit({ root, table: page.source.table, row: raw, cells, clean: oneLine, onDone: onChanged })
  const editing = edit.editing && !mocked
  const { mark } = guard
  const dirty = edit.editing && edit.dirty
  useEffect(() => {
    mark('row', dirty)
    return () => mark('row', false)
  }, [dirty, mark])
  // 레이블 칸 (8-2절, 키워드 옆 칸과 같음): 고치기는 ligand checkbox-group 그대로, 보기는 칩으로 (칸 줄 아래 한 줄). 레이블이 0개면 고르기 칸 대신 설정으로 가는 한 줄
  const hasLabelCell = !!labels && cells.some((c) => c.key === 'labelIds')
  const pickLabels = hasLabelCell && editing && labels.length > 0
  const nodes = useMemo(() => nodesOf(cells.filter((c) => c.key !== 'labelIds' || !hasLabelCell || pickLabels)), [cells, hasLabelCell, pickLabels])
  const rowLabels = labels ? labelsOfRow(labelIdsOf(shown.labelIds), labels) : []
  // 그릴 때 다시 본 판정 (#75 E1 · E2): 열기 · 복사 모두 다시 짠 href. 막힌 옛 줄은 링크 없이 까닭 글
  const { verdict } = row
  const href = verdict.kind === 'blocked' ? null : verdict.href
  const shownUrl = str(shown.url)
  const renderField = useMemo<RenderFieldMap | undefined>(
    () => (editing || verdict.kind === 'blocked' || !shownUrl ? undefined : { url: () => <AddressView text={shownUrl} verdict={verdict} /> }),
    [editing, verdict, shownUrl],
  )
  const copy = async () => {
    if (!href) return
    try {
      await navigator.clipboard.writeText(href)
      onSay('주소를 복사함')
    } catch {
      onSay('복사하지 못함 — 아래 주소를 골라 복사한다')
    }
  }
  return (
    <div className="kb-exp" id={id} ref={root} data-link={row.link.id}>
      <div className="kb-exp__head">
        <Head
          size="sm"
          actions={
            mocked ? (
              <span className="kb-sec__note">목업 표시 중에는 고칠 수 없다</span>
            ) : (
              <EditBar edit={edit} root={root} onTrash={() => guard.ask(() => void edit.trash(), '버리고 지우기')} />
            )
          }
        >
          <p className="kb-exp__title">
            <strong>{row.name}</strong> {!row.named && <span className="kb-tag">이름 없음</span>}
          </p>
        </Head>
        <div className="lb-go">
          {href && <Button label="주소 복사" size="sm" onClick={() => void copy()} />}
          {verdict.kind === 'web' ? (
            <a className="btn" data-size="sm" href={verdict.href} target="_blank" rel="noopener noreferrer">
              열기 ↗
            </a>
          ) : verdict.kind === 'app' ? (
            // 앱 링크: 새 탭 없이, 누를 때만 (C1 · C3)
            <>
              <a className="btn" data-size="sm" href={verdict.href} rel="noopener noreferrer" data-app-link={verdict.app}>
                {verdict.appName}에서 열기
              </a>
              <AppMark app={verdict} place />
            </>
          ) : (
            <span className="kb-sec__note">열 수 없는 주소 — {verdict.reason}</span>
          )}
        </div>
        <EditError edit={edit} />
        <Cells cells={edit.adapter}>
          <LigandLayout nodes={nodes} value={editing ? edit.value : toForm(shown, cells)} mode={editing ? 'edit' : 'view'} renderField={renderField} onChange={edit.change} />
        </Cells>
        {hasLabelCell && !pickLabels && <LabelCellLine editing={editing} labels={rowLabels} settingsTo={settingsTo} className="kb-labels--link" />}
        {held}
      </div>

      <LinkKeywords
        id={id}
        link={toLink(raw)}
        attached={attached}
        keywords={keywords}
        joined={joined}
        mocked={mocked}
        boardTo={commonTo(base, 'keywords')}
        onSay={onSayJoins}
        onJoins={onJoins}
        onStale={onStale}
      />

      {row.twins.length > 0 && (
        <section className="kb-sec" aria-labelledby={`${id}-tw`}>
          <h4 id={`${id}-tw`} className="kb-sec__h">
            비슷한 주소 <span className="kb-sec__n">{row.twins.length}</span>
          </h4>
          <p className="kb-sec__note">http · www · 끝 빗금 · 조각(#) · 퍼가기 꼬리표 · 물음의 차례만 다르다. 합치지 않고 알리기만 — 다른 곳일 수 있다</p>
          <ul className="kb-list">
            {row.twins.map((t) => (
              <li key={t.id} className="kb-url lb-twin">
                {t.label && <strong>{t.label} </strong>}
                {t.url}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
