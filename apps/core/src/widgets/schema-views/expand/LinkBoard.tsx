import { LigandLayout, type FormData, type LigandNode, type RenderFieldMap } from '@madeleine/ligand'
import type { PageSchema } from '@schemas/page-schema'
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { useLocation } from 'react-router'
import { AppMark, attachedTo, byHost, findLinkRows, getKeywordLinks, linkRows, placeOf, type AttachedKeyword, type Keyword, type KeywordLink, type Link, type LinkRow } from '@/entities/keyword'
import { filterSummary, LabelChips, labelIdsOf, labelsOfRow, type Label, type LabelFilter } from '@/entities/label'
import { getRows, type Row } from '@/entities/page-data'
import { loremTitle, rngFor } from '@madeleine/foundry/lib'
import { Button, Cells, Head, ScrollArea, useLeaveGuard, type LeaveGuard } from '@madeleine/foundry/ui'
import { commonTo, usePersona } from '@madeleine/foundry/persona'
import { announceChange, mockRow, toForm, type ResolvedCell } from '../lib'
import { Pager, usePageSize } from '../Pager'
import { bandText, holdOnClick, move, pageAfterResize, pageHolding, pageOf, pickText, rotate, topOf, type Page } from '../paging'
import { RowEditor } from '../RowEditor'
import { EditBar, EditError, useRowEdit } from '../sameSpot'
import { CONVEYOR_KEYS, useConveyorBox } from './conveyor'
import { Detail, heldBelow } from './DetailBar'
import { FindBox } from './FindBox'
import { useLabelFilter } from './labelFilter'
import { LabelCellLine, LabelFilterRow } from './LabelFilterRow'
import { LinkKeywords } from './LinkKeywords'
import { toKeyword } from './toKeyword'
import './expand.css'

// 링크 화면: 왼쪽 목록 · 오른쪽 옆 칸(주소 전체). 폭 · 접힘은 키워드 게시판과 같다 (docs/plan/plan-keyword-link-ui.md 7절 · 교정 1).
// 바깥에 요청하는 것은 없다 — [열기]는 누를 때만 사용자의 브라우저가 간다.
// 레이블 (docs/plan/plan-labels.md 8절, 걸음 4): 호스트 + 경로 줄 맨 앞에 칩 · 머리 줄 아래 거르기 줄 · 옆 칸 고치기에 레이블 칸 — 키워드 게시판과 같은 부품.
// 링크의 이름 칸 label(화면 글 "이름")과 레이블 칸 labelIds(화면 글 "레이블")는 다른 것이다 (10절 · 정한 것 7)
// 컨베이어 (docs/plan/plan-conveyor-list.md 11-1절 정한 것, 걸음 2): 키워드 화면과 같다 — 고른 줄이 늘 목록 칸 맨 위, 쪽 안에서 목록이 돈다.
// 쪽 끝에서 ↓ = 다음 쪽, 쪽 처음에서 ↑ = 앞 쪽 끝. 누르면 그 자리에서 고르고 다음 키에 굴린다. 움직임 없음. 목록 칸은 머리 줄 아래부터 화면 바닥까지.
// 줄은 호스트 차례 그대로지만, 돌면 묶음이 쪼개지므로 묶음 머리를 빼고 줄마다 호스트를 적는다 (정한 것 10).
// 키: 목록에서 ↓ ↑ Home End = 줄 (옆 칸이 열려 있으면 따라온다 — 고치던 것이 있으면 묻는다) · PageDown PageUp = 쪽 · Enter = 펼치기 / 접기 · Esc = 접기.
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
  const personaBase = usePersona().base
  // 레이블: 페이지 스키마에 labelIds 칸이 있으면 줄에 칩 · 머리 줄 아래 거르기 줄 (키워드 게시판과 같은 길 — labelFilter.ts)
  const wantsLabels = page.cells.some((c) => c.key === 'labelIds')
  const lf = useLabelFilter(wantsLabels, seed)
  const { shownLabels, filter, filtering, filterKey, fetchLabels, receive } = lf
  const [data, setData] = useState<Loaded | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const turn = useRef(0) // 겹쳐 읽으면 마지막 것만 보인다 — 이어서 붙일 때 앞의 읽기가 늦게 와 방금 붙인 것을 지우지 않게
  const load = useCallback(async () => {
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
      setLoadError(e instanceof Error ? e.message : String(e))
      return null
    }
  }, [table, fetchLabels]) // eslint-disable-line react-hooks/exhaustive-deps -- order는 표와 함께 정해져 있다 · receive는 늘 같다
  useEffect(() => {
    void load()
  }, [load])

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
  const matches = q.trim() ? findLinkRows(q, all, (r) => noteById.get(r.link.id) ?? '') : null
  const found = matches ? matches.map((m) => m.row) : all
  const visible = filtering ? found.filter((r) => lf.keeps(idsOfRow(r))) : found

  const [openId, setOpenId] = useState<number | 'new' | null>(null)
  const [activeId, setActiveId] = useState<number | null>(null)
  const [said, setSaid] = useState('')
  const [size, setSize] = usePageSize(table)
  const [pageNo, setPageNo] = useState(1)
  const listRef = useRef<HTMLUListElement>(null)
  const detailRef = useRef<HTMLElement>(null)
  const [round, setRound] = useState(0)
  const guard = useLeaveGuard(() => setRound((n) => n + 1))
  const { ask, mark } = guard

  const ids = visible.map((r) => r.link.id)
  const view = pageOf(visible, pageNo, size)
  const shownIds = view.items.map((r) => r.link.id)
  const keys = shownIds.map(String)
  const activeIndex = Math.max(0, activeId === null ? 0 : shownIds.indexOf(activeId))
  const active: number | undefined = shownIds[activeIndex]
  const open = openId === 'new' ? undefined : all.find((r) => r.link.id === openId)
  const openRaw = data?.rows.find((r) => r.id === openId)
  const at = typeof openId === 'number' ? ids.indexOf(openId) : -1

  // 컨베이어: 맨 위에 둘 줄. 누른 줄은 그 자리에서 고르므로 맨 위 줄이 남는다 — anchor. 다음 키 · 쪽 · 크기가 바뀌면 다시 고른 줄
  const [anchor, setAnchor] = useState<string | null>(null)
  const topIndex = topOf(keys, activeIndex, anchor)
  const topKey = keys[topIndex]
  const conv = rotate(view.items, topIndex)
  useEffect(() => setAnchor(null), [view.page, size, q, filterKey])
  const [pick, setPick] = useState('') // 고를 때마다 읽어 줄 글 (화면에는 안 보임)
  const announce = (id: number, p: Page<LinkRow>, turned: boolean) => {
    const i = p.items.findIndex((r) => r.link.id === id)
    if (i >= 0) setPick(pickText(p.items[i].name, i, p.items.length, p.page, turned, p.from - 1 + i, p.total))
  }

  // 목록 칸의 높이: 머리 줄(개수 · 새로)을 포함한 몸의 위부터 화면 바닥까지 (정한 것 8)
  const { boxRef, bodyH, boxed, rollTop, bodyProps } = useConveyorBox()
  const focusList = () => listRef.current?.focus({ preventScroll: true })
  // 맨 위 줄이 바뀌면 칸을 처음으로 (휠로 내렸어도 고른 줄이 맨 위). 그 자리에서 누른 때는 맨 위 줄이 그대로라 굴린 자리를 지킨다
  useLayoutEffect(() => {
    if (boxed()) rollTop()
  }, [topKey, view.page, size, q, filterKey, bodyH]) // eslint-disable-line react-hooks/exhaustive-deps -- 맨 위 줄 · 쪽 · 찾기 · 거르기가 바뀐 때만
  // 쌓인 좁은 화면: 활성 줄이 보이게 (상세의 앞뒤 단추를 누르는 중이면 그대로 — 단추가 달아나지 않게)
  useEffect(() => {
    if (active === undefined || boxed() || heldBelow(detailRef.current)) return
    document.getElementById(`${base}-row-${active}`)?.scrollIntoView({ block: 'nearest' })
  }, [active, base, size]) // eslint-disable-line react-hooks/exhaustive-deps -- boxed는 그때 잰다

  // 그 줄을 펼치고 그 쪽 · 맨 위로 (앞뒤 단추 · ?open= · 고쳐서 다른 자리로 간 줄 · 새 줄)
  const goTo = (id: number) => {
    setOpenId(id)
    setSaid('')
    const holding = pageHolding(ids, id, size)
    setPageNo((n) => holding ?? n)
    setAnchor(null)
    setActiveId(id)
    if (holding !== null) announce(id, pageOf(visible, holding, size), holding !== view.page)
  }
  const shut = () => {
    setOpenId(null)
    setSaid('')
    focusList()
  }
  const close = () => ask(shut)
  const toggle = (id: number) =>
    ask(() => {
      setActiveId(id)
      setSaid('')
      setOpenId(openId === id ? null : id)
    })
  // 줄을 누르면 그 자리에서 고른다 — 맨 위 줄은 그대로, 다음 키에 굴린다 (정한 것 5)
  const clickRow = (id: number) => {
    setAnchor(holdOnClick(anchor, topKey))
    if (id !== active) announce(id, view, false)
    toggle(id)
  }

  // 새 링크: 첫 칸으로 (쌓인 좁은 화면에서는 폼이 목록 아래라 초점이 데려간다). 칸을 처음 읽는 동안은 잠깐 기다린다
  useEffect(() => {
    if (openId !== 'new') return
    let tries = 0
    const timer = window.setInterval(() => {
      const input = detailRef.current?.querySelector<HTMLElement>('.row-editor input')
      input?.focus()
      if (input || tries++ > 20) window.clearInterval(timer)
    }, 50)
    return () => window.clearInterval(timer)
  }, [openId])

  // 주소의 ?open=<id>: 그 줄이 있는 쪽을 펴고 펼친다 — 그 줄이 맨 위에 (기획안 6절 ?open=). 주소가 바뀔 때 한 번. 없는 id면 아무 일 없음
  const { key: placeKey, search } = useLocation()
  const [wanted, setWanted] = useState<number | null>(null)
  useEffect(() => {
    lf.fromAddress(search) // 주소의 ?labels= (고리로 받은 거르기). 레이블을 아직 안 받았으면 받을 때 쓴다
    const id = /^\d+$/.exec(new URLSearchParams(search).get('open') ?? '')
    if (id) setQ('') // 찾는 말이 그 줄을 가리지 않게 (키워드 화면과 같음)
    setWanted(id ? Number(id[0]) : null)
  }, [placeKey]) // eslint-disable-line react-hooks/exhaustive-deps -- 주소가 바뀔 때 한 번
  const asked = useRef<number | null>(null) // 목록에 없어 한 번 다시 읽은 id (다른 탭에서 막 더한 줄)
  useEffect(() => {
    if (wanted === null || !data) return
    if (ids.includes(wanted)) {
      goTo(wanted)
      setWanted(null)
      window.setTimeout(() => {
        if (!boxed()) document.getElementById(`${base}-row-${wanted}`)?.scrollIntoView({ block: 'center' })
        if (document.activeElement === document.body) focusList()
      })
    } else if (asked.current !== wanted) {
      asked.current = wanted
      void load()
    } else setWanted(null)
  }, [wanted, data]) // eslint-disable-line react-hooks/exhaustive-deps -- 읽은 때와 주소가 가리킨 때만

  // 쪽을 넘긴다: 펼친 것은 그대로, 고른 줄은 그 쪽의 첫 줄
  const toPage = (n: number) => {
    const next = pageOf(visible, n, size)
    setPageNo(next.page)
    setAnchor(null)
    const first = next.items[0]?.link.id
    if (first === undefined) return
    setActiveId(first)
    announce(first, next, next.page !== view.page)
  }
  // 화살표: 옆 칸이 열려 있으면 상세가 따라온다. to = 쪽을 넘을 때 (쪽 끝에서 ↓ · 쪽 처음에서 ↑) 그 쪽
  const moveTo = (id: number, to?: Page<LinkRow>) => {
    const apply = (follow: boolean) => {
      if (to) setPageNo(to.page)
      setActiveId(id)
      if (follow) {
        setOpenId(id)
        setSaid('')
      }
      announce(id, to ?? view, !!to && to.page !== view.page)
    }
    if (id !== active && openId !== null && id !== openId) ask(() => apply(true))
    else apply(false)
  }

  // 칸 · 목록이 같은 키를 받는다. inField = 찾기 칸 (Home · End는 글자 사이를 옮기게 둔다). 칸에서도 Enter는 펼치기뿐 — 더하지 않는다
  const onKey = (e: KeyboardEvent<HTMLElement>, inField: boolean) => {
    if (e.nativeEvent.isComposing) return
    const k = CONVEYOR_KEYS[e.key]
    if (k && !(inField && (k === 'home' || k === 'end'))) {
      e.preventDefault()
      setAnchor(null) // 다음 키에 굴린다 — 고른 줄이 맨 위로
      rollTop()
      if (shownIds.length === 0) return
      const s = move(k, activeIndex, shownIds.length, view.page, view.pages)
      if (s.page === view.page) moveTo(shownIds[s.index === 'last' ? shownIds.length - 1 : s.index])
      else if (k === 'pageDown' || k === 'pageUp') toPage(s.page) // 쪽 단추와 같이 — 펼친 것은 그대로
      else {
        const to = pageOf(visible, s.page, size)
        const r = s.index === 'last' ? to.items[to.items.length - 1] : to.items[s.index]
        if (r) moveTo(r.link.id, to)
      }
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (e.repeat) return
      setAnchor(null)
      rollTop()
      if (active !== undefined) toggle(active)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setAnchor(null)
      if (openId !== null) close()
      else if (inField) {
        setQ('')
        setPageNo(1)
        setActiveId(null)
      }
    }
  }

  const changed = async (m: string) => {
    onMessage('')
    announceChange(table)
    const now = await load()
    if (!now) return
    if (typeof openId === 'number' && !now.some((r) => r.id === openId)) {
      setOpenId(null) // 휴지통으로 간 줄 — 상세가 없으니 알림은 화면 머리에
      onMessage(m)
      const near = ids[at + 1] ?? ids[at - 1]
      if (near !== undefined) {
        setActiveId(near)
        setPageNo((n) => pageHolding(ids, near, size) ?? n)
      }
      focusList()
      return
    }
    setSaid(m)
    // 주소를 고쳐 다른 자리로 갔으면 그 쪽을 따라간다 (맨 위 줄은 그대로 — 저장은 다음 키가 아니다)
    if (typeof openId === 'number') setFollow({ id: openId, top: false })
  }
  const [follow, setFollow] = useState<{ id: number; top: boolean } | null>(null)
  useEffect(() => {
    if (follow === null || !ids.includes(follow.id)) return
    setFollow(null)
    setPageNo((n) => pageHolding(ids, follow.id, size) ?? n)
    setActiveId(follow.id)
    if (follow.top) setAnchor(null)
  }, [follow, all]) // eslint-disable-line react-hooks/exhaustive-deps -- 다시 읽은 때만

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

  const added = async (m: string) => {
    onMessage('')
    const known = new Set((data?.rows ?? []).map((r) => r.id)) // 걸러진 줄만이 아니라 모든 줄 — 찾기 · 거르기에 가린 옛 줄을 새 줄로 알지 않게
    const now = await load()
    const row = now?.find((r) => !known.has(r.id))
    if (row) setQ('') // 새 줄이 찾는 말에 가리지 않게
    setOpenId(row?.id ?? null)
    setSaid(m)
    if (row) setFollow({ id: row.id, top: true }) // 새 줄이 맨 위에
  }

  // 거르기를 바꾸면 결과 첫 줄이 맨 위 · 1쪽 (#78 정한 것 9 — 키워드와 같음). 펼친 것은 그대로
  const setFilter = (f: LabelFilter) => {
    lf.setFilter(f)
    setPageNo(1)
    setActiveId(null)
    setAnchor(null)
  }
  // 새 링크 폼: 레이블이 0개면 빈 고르기 칸을 그리지 않는다 (만든 뒤 옆 칸에서 설정으로 가는 한 줄)
  const newCells = wantsLabels && !shownLabels.length ? cells.filter((c) => c.key !== 'labelIds') : cells

  if (loadError && !data) return <p className="error">읽지 못함: {loadError}</p>
  if (!data) return <p className="muted">읽는 중…</p>

  return (
    <div className="kb-board">
      {/* 목록 위 덩어리는 키워드 화면과 같은 부품 (#64, 2026-12-21) — 이름표 · 찾기 칸 · 거르기 줄 · 요약 줄. 찾기만 하고 더하지 않는다:
          새 링크는 요약 줄 오른쪽의 [+ 새로]로, 또는 메모 칸에 주소를 붙여 넣어 */}
      <FindBox
        id={`${base}-q`}
        label={`${page.title} — 찾기`}
        placeholder="이름 · 주소 · 메모 (예: docs)"
        value={q}
        onChange={(v) => {
          setQ(v)
          setPageNo(1)
          setActiveId(null)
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
              : `${all.length}개 · 호스트 차례 · ↓ ↑ 고르기 · Enter 펼치기 · Esc 접기${view.pages > 1 ? ' · PageDown PageUp 쪽' : ''}`) +
          (matches && visible.length === 0 ? (mocked ? ' · 목업 표시 중에는 더하지 않는다' : ' · 여기서는 더하지 않는다 — [+ 새로] 또는 메모 칸에 주소 붙여 넣기') : '') +
          (data.joined ? '' : ' · 붙은 키워드를 읽지 못함')
        }
        end={
          !mocked && (
            <Button
              label="+ 새로"
              size="sm"
              onClick={() =>
                ask(() => {
                  setSaid('')
                  setOpenId('new')
                })
              }
            />
          )
        }
        pick={pick}
      />
      <div className="kb-body" {...bodyProps}>
        <div className="kb-main">
          {all.length === 0 ? (
            <div className="kb-empty">
              <p>아직 없다.</p>
              <p>[+ 새로]로 주소를 더하거나, 키워드의 옆 칸에서 링크를 붙인다.</p>
            </div>
          ) : (
            <ScrollArea ref={boxRef} className="kb-box">
              <ul
                ref={listRef}
                id={`${base}-list`}
                className="kb-rows kb-rows--conveyor lb-rows"
                role="listbox"
                aria-label={`${page.title} ${view.page}쪽`}
                tabIndex={0}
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
                      aria-selected={active === id}
                      aria-posinset={g + 1}
                      aria-setsize={visible.length}
                      className={`kb-row${isOpen ? ' kb-row--open' : ''}${active === id ? ' kb-row--active' : ''}${first ? ' kb-row--first' : ''}`}
                    >
                      <button
                        type="button"
                        tabIndex={-1}
                        className="kb-row__head lb-row"
                        aria-expanded={isOpen}
                        aria-controls={isOpen ? `${base}-detail` : undefined}
                        onClick={() => clickRow(id)}
                      >
                        <span className="kb-row__n" aria-hidden="true">
                          {g + 1}
                        </span>
                        <span className="lb-row__name">
                          <span className="kb-row__caret" aria-hidden="true">
                            {isOpen ? '▸ ' : ''}
                          </span>
                          <span className="kb-row__term">{r.name}</span>
                          {!r.named && <span className="kb-tag">이름 없음</span>}
                          {r.twins.length > 0 && <span className="kb-tag">비슷한 주소 {r.twins.length}</span>}
                          {first && <span className="kb-tag kb-tag--first">쪽의 처음</span>}
                        </span>
                        <span className="lb-row__path">
                          {wantsLabels && <LabelChips labels={labelsOfRow(idsOfRow(r), shownLabels)} />}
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
                {visible.length === 0 && <li className="kb-sec__note kb-rows__none">{matches ? '맞는 줄이 없다 — 찾는 말을 바꾸거나 거르기를 푼다' : '맞는 줄이 없다 — 거르기를 풀거나 레이블을 바꾼다'}</li>}
              </ul>
            </ScrollArea>
          )}
          {all.length > 0 && (
            <Pager
              page={view}
              size={size}
              label={page.title}
              onPage={(n) => {
                window.scrollTo({ top: 0 })
                toPage(n)
              }}
              onSize={(n) => {
                const kept = typeof openId === 'number' && shownIds.includes(openId) ? openId : shownIds[0]
                setPageNo(pageAfterResize(ids, view, typeof openId === 'number' ? openId : null, n))
                setSize(n)
                setActiveId(kept ?? null)
              }}
            />
          )}
        </div>

        <Detail
          floating
          asideRef={detailRef}
          rowKey={openId}
          label={page.title}
          at={at}
          total={ids.length}
          open={!!open || openId === 'new'}
          stepping={!!open}
          said={said}
          asked={guard.asked}
          onStep={(by) => ask(() => goTo(ids[at < 0 ? 0 : at + by]))}
          onClose={close}
          onEscape={focusList}
        >
          {openId === 'new' ? (
            <RowEditor key={`new-${round}`} page={page} cells={newCells} row={null} mocked={mocked} title="새 링크" size="sm" onDone={(m) => void added(m)} onDirty={(d) => mark('new', d)} />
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
              labels={wantsLabels ? shownLabels : undefined}
              settingsTo={`${personaBase}/settings#labels`}
              onSay={setSaid}
              onChanged={changed}
            />
          ) : (
            <p className="kb-sec__note">줄을 고르면 (↓ ↑ 다음 Enter, 또는 누르기) 여기에 주소 전체가 펼쳐진다</p>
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
  labels?: Label[] // 살아 있는 레이블, 설정의 차례 (페이지 스키마에 labelIds 칸이 있을 때만)
  settingsTo: string // 설정 › 레이블 주소
  onSay: (m: string) => void
  onChanged: (m: string) => Promise<void>
}

function LinkDetail({ id, row, raw, shown, page, cells: given, mocked, guard, joined, attached, keywords, onJoins, onStale, onSayJoins, labels, settingsTo, onSay, onChanged }: DetailProps) {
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
