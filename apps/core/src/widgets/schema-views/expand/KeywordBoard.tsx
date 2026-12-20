import { EXPAND_PARTS, type PageSchema } from '@schemas/page-schema'
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useLocation } from 'react-router'
import { getKeywordLinks, getLinks, match, renameHints, sameTerm, SEARCH_TEMPLATES, takeForBoard, type Keyword, type Match } from '@/entities/keyword'
import { filterSummary, LabelChips, labelsOfRow, type LabelFilter } from '@/entities/label'
import { createRow, getRows, type Row } from '@/entities/page-data'
import { formatKst } from '@madeleine/foundry/lib'
import { usePersona } from '@madeleine/foundry/persona'
import { useLeaveGuard } from '@madeleine/foundry/ui'
import { announceChange, display, mockRow, type ResolvedCell } from '../lib'
import { Pager, usePageSize } from '../Pager'
import { bandText, holdOnClick, keepOrder, move, pageAfterResize, pageHolding, pageOf, pickText, rotate, topOf, type Page } from '../paging'
import { CONVEYOR_KEYS, useConveyorBox } from './conveyor'
import { Detail, heldBelow } from './DetailBar'
import { countsOf, DocPreview, Expansion, SearchList, useHasDocs, type LinkData } from './Expansion'
import { useLabelFilter } from './labelFilter'
import { LabelFilterRow } from './LabelFilterRow'
import { toKeyword } from './toKeyword'
import './expand.css'

// list 뷰 + 펼침 덩이 (페이지 스키마 expand, docs/plan/plan-ceo-keyword-board.md 16-4 정한 것 6 · 7):
// 위 칸 하나가 찾기 겸 더하기 · 목록 · 옆 칸에 고른 줄을 펼침.
// 키: 칸에서 ↓ · ↑ = 줄 옮기기 (옆 칸이 열려 있으면 상세가 따라온다 — 고치던 것이 있으면 묻는다) · PageDown · PageUp = 쪽 · Enter = 펼치기 / 접기 (새 줄이면 더하기) · Esc = 접기, 접혀 있으면 칸 비우기.
// 옆 칸에서 Esc = 칸으로 돌아감 (줄은 펼친 채). 줄 머리는 Tab 차례에 넣지 않는다 — 목록은 Tab으로 한 번 닿고 칸과 같은 키를 받는다 (Home · End는 목록에서만 — 칸에서는 글자 사이를 옮긴다)
// 컨베이어 (docs/plan/plan-conveyor-list.md 11-1절 정한 것): 고른 줄이 늘 목록 칸 맨 위 — 쪽 안에서 목록이 돈다. 쪽 끝에서 ↓ = 다음 쪽, 쪽 처음에서 ↑ = 앞 쪽 끝.
// 줄을 누르면 그 자리에서 고르고 다음 키에 굴린다 (정한 것 5). 움직임 없이 늘 바로 (정한 것 6). 목록 칸은 찾기 칸 아래부터 화면 바닥까지 (정한 것 8)

const KEYS = CONVEYOR_KEYS

type Props = { page: PageSchema; cells: ResolvedCell[]; mocked: boolean; seed: number | null; onMessage: (m: string) => void }

const NEW = 'new'
const EMPTY_LINKS: LinkData = { links: [], keywordLinks: [] }

// 어떻게 맞았나 (5-3): 줄 머리에 글로
function viaText(q: string, m: Match): string {
  const shown = q.trim()
  if (m.via === 'link') return `「${shown}」 → 링크 「${m.matched}」`
  if (m.via === 'term') {
    if (m.rank === 0) return shown === m.keyword.term ? `「${shown}」 = ${m.keyword.term}` : `「${shown}」 = ${m.keyword.term} (대소문자 · 빈칸 같게)`
    return `「${shown}」 → 키워드${m.rank === 1 ? '의 앞이 같음' : '에 들어 있음'}`
  }
  const what = m.via === 'alias' ? '변형' : '풀어 쓴 말'
  const how = m.rank === 0 ? '과 같음' : m.rank === 1 ? '의 앞이 같음' : '에 들어 있음'
  return `「${shown}」 → ${what}${how} (${m.matched})`
}

export function KeywordBoard({ page, cells, mocked, seed, onMessage }: Props) {
  const base = useId().replace(/:/g, '')
  const personaBase = usePersona().base
  const table = page.source.table
  const hasDocs = useHasDocs() // 검색 묶음이 없는 판에서는 문서 덩이를 그리지 않는다
  const parts = useMemo(() => EXPAND_PARTS.filter((p) => page.expand?.includes(p)), [page.expand])
  const wantsLinks = parts.includes('links') || parts.includes('nav')
  const orderKey = (page.source.order ?? []).join(',')
  // 레이블 (docs/plan/plan-labels.md 8절): 페이지 스키마에 labelIds 칸이 있으면 줄에 칩 · 위에 거르기 줄
  const wantsLabels = page.cells.some((c) => c.key === 'labelIds')

  // 자료: 줄 · 링크 표 둘 · 레이블. 다시 읽는 동안에도 전의 것을 보인다 (칸 · 펼침이 흔들리지 않게)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [linkData, setLinkData] = useState<LinkData>(EMPTY_LINKS)
  // 레이블 · 거르기 · 주소 ?labels= (링크 화면과 함께 쓰는 길 — labelFilter.ts)
  const lf = useLabelFilter(wantsLabels, seed)
  const { shownLabels, filter, filtering, filterKey, fetchLabels, receive } = lf
  const [loadError, setLoadError] = useState<string | null>(null)
  const loaded = useRef<Row[] | null>(null)
  const load = useCallback(async () => {
    try {
      const [now, links, keywordLinks, lbs] = await Promise.all([
        getRows(table, { order: page.source.order }),
        wantsLinks ? getLinks() : Promise.resolve([]),
        wantsLinks ? getKeywordLinks() : Promise.resolve([]),
        fetchLabels(),
      ])
      // 화면이 열려 있는 동안은 줄이 자리를 옮기지 않는다 — 차례는 다음에 열 때 (plan-keyword-link-ui.md 6절)
      const r = loaded.current ? keepOrder(loaded.current, now) : now
      loaded.current = r
      setRows(r)
      setLinkData({ links, keywordLinks })
      receive(lbs) // 거르기: 처음 받으면 주소 값으로, 그 뒤에는 휴지통으로 간 레이블만 조용히 뺀다
      setLoadError(null)
      return r
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e))
      return null
    }
  }, [table, orderKey, wantsLinks, fetchLabels]) // eslint-disable-line react-hooks/exhaustive-deps -- order는 orderKey로 · receive는 늘 같다
  useEffect(() => {
    void load()
  }, [load])

  const [q, setQ] = useState('')
  const [openId, setOpenId] = useState<number | null>(null)
  const [activeKey, setActiveKey] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const detailRef = useRef<HTMLElement>(null)

  const shownRows = useMemo(() => (rows ?? []).map((r) => mockRow(r, page.cells, table, seed)), [rows, page.cells, table, seed])
  const keywords = useMemo(() => shownRows.map(toKeyword), [shownRows])
  // 줄마다 붙은 링크의 이름 (역할 가리지 않음, 지운 링크 · 이름이 빈 링크 빼고) — 찾기 칸이 링크 이름으로도 맞춘다 (#44)
  const labelsById = useMemo(() => {
    const byId = new Map(linkData.links.map((l) => [l.id, l.label]))
    const out = new Map<number, string[]>()
    for (const kl of linkData.keywordLinks) {
      const label = byId.get(kl.linkId)
      if (!label?.trim()) continue
      out.set(kl.keywordId, [...(out.get(kl.keywordId) ?? []), label])
    }
    return out
  }, [linkData])
  const matches = q.trim() ? match(q, keywords, (k) => labelsById.get(k.id) ?? []) : null
  // 레이블 거르기: 찾는 말 그리고 레이블 (둘 다 맞는 줄). 거르는 곳은 화면 — 모든 줄을 이미 받아 온다 (8-3절)
  const found = matches ? matches.map((m) => m.keyword) : keywords
  const visible = filtering ? found.filter((k) => lf.keeps(k.labelIds ?? [])) : found
  const setFilter = (f: LabelFilter) => {
    lf.setFilter(f)
    // 컨베이어 (#78 정한 것 9): 거르기를 바꾸면 결과 첫 줄이 맨 위 · 1쪽
    setPageNo(1)
    setActiveKey(null)
    setAnchor(null)
  }
  const exists = q.trim() ? sameTerm(q, keywords) : undefined
  // 링크 이름과 같음은 키워드와 같음이 아니므로 더하기를 가리지 않는다
  const showNew = !!q.trim() && !exists && !(matches && matches[0]?.rank === 0 && matches[0].via !== 'link')
  // 쪽: 찾기는 늘 전체에서, 자르는 것은 맨 끝. 새 줄은 1쪽에만
  const [size, setSize] = usePageSize(table)
  const [pageNo, setPageNo] = useState(1)
  const ids = visible.map((k) => k.id)
  const view = pageOf(visible, pageNo, size)
  const newHere = showNew && view.page === 1
  const items = (newHere ? [NEW] : []).concat(view.items.map((k) => String(k.id)))
  const activeIndex = Math.max(0, activeKey === null ? 0 : items.indexOf(activeKey))
  const active = items[activeIndex]
  const openKw = keywords.find((k) => k.id === openId)
  const openRaw = rows?.find((r) => r.id === openId)
  const openShown = shownRows.find((r) => r.id === openId)
  const lensCell = cells.find((c) => c.key === 'lens')

  // 컨베이어: 맨 위에 둘 줄. 누른 줄은 그 자리에서 고르므로 (정한 것 5) 맨 위 줄이 남는다 — anchor. 다음 키 · 쪽 · 찾기가 바뀌면 다시 고른 줄
  const [anchor, setAnchor] = useState<string | null>(null)
  const topIndex = topOf(items, activeIndex, anchor)
  const topKey = items[topIndex]
  const conv = rotate(items, topIndex)
  const lead = newHere ? 1 : 0 // 1쪽의 새 줄은 번호가 없다
  useEffect(() => setAnchor(null), [view.page, size, q, filterKey])
  const [pick, setPick] = useState('') // 고를 때마다 읽어 줄 글 (화면에는 안 보임)
  const announce = (key: string, p: Page<Keyword>, turned: boolean) => {
    if (key === NEW) return setPick(`「${q.trim()}」 새 키워드로 더하기`)
    const i = p.items.findIndex((k) => String(k.id) === key)
    if (i >= 0) setPick(pickText(p.items[i].term || '(비어 있음)', i, p.items.length, p.page, turned, p.from - 1 + i, p.total))
  }

  // 목록 칸의 높이: 찾기 칸 아래부터 화면 바닥까지 (정한 것 8) — 문서는 스크롤하지 않는다. 줄 수는 칸 높이에서 나온다
  const { boxRef, bodyH, boxed, rollTop, bodyProps } = useConveyorBox()

  // 맨 위 줄이 바뀌면 칸을 처음으로 (휠로 내렸어도 고른 줄이 맨 위). 그 자리에서 누른 때는 맨 위 줄이 그대로라 굴린 자리를 지킨다
  useLayoutEffect(() => {
    if (boxed()) rollTop()
  }, [topKey, view.page, size, q, filterKey, bodyH]) // eslint-disable-line react-hooks/exhaustive-deps -- 맨 위 줄 · 쪽 · 찾기 · 거르기가 바뀐 때만
  // 쌓인 좁은 화면: 활성 줄이 보이게 (상세의 앞뒤 단추를 누르는 중이면 그대로 — 단추가 달아나지 않게)
  useEffect(() => {
    if (!active || boxed() || heldBelow(detailRef.current)) return
    document.getElementById(`${base}-row-${active}`)?.scrollIntoView({ block: 'nearest' })
  }, [active, base, size]) // eslint-disable-line react-hooks/exhaustive-deps -- boxed는 그때 잰다

  // 다시 읽어 줄이 밀리면 (새 줄이 앞에 생김) 보이던 펼친 줄의 쪽을 따라간다
  const wasShown = useRef<number[]>([])
  useLayoutEffect(() => {
    if (openId === null || !wasShown.current.includes(openId) || view.items.some((k) => k.id === openId)) return
    setPageNo((n) => pageHolding(ids, openId, size) ?? n)
  }, [rows]) // eslint-disable-line react-hooks/exhaustive-deps -- 다시 읽은 때만
  useLayoutEffect(() => {
    wasShown.current = view.items.map((k) => k.id)
  })
  // 쪽을 넘긴다: 펼친 것은 그대로, 고른 줄은 그 쪽의 첫 줄 (시안과 같음)
  const toPage = (n: number) => {
    const next = pageOf(visible, n, size)
    setPageNo(next.page)
    setAnchor(null)
    setActiveKey(next.items[0] ? String(next.items[0].id) : null)
    if (next.items[0]) announce(String(next.items[0].id), next, next.page !== view.page)
  }
  const resize = (n: number) => {
    const to = pageAfterResize(ids, view, openId, n)
    const kept = openId !== null && ids.includes(openId) ? openId : view.items[0]?.id
    setSize(n)
    setPageNo(to)
    setActiveKey(kept === undefined ? null : String(kept))
  }
  // 고치던 것이 있으면 줄 · 앞뒤 · 접기 · 더하기 · 따라 열림 · 주소가 바뀌는 길 어디서나 먼저 묻는다 (leave.ts). 쪽 · 찾기는 펼친 것을 그대로 두므로 묻지 않는다
  const [round, setRound] = useState(0) // 버리면 하나 올려 상세를 새로 그린다
  const guard = useLeaveGuard(() => setRound((n) => n + 1))
  const { ask } = guard
  const [said, setSaid] = useState('') // 저장 · 붙이기 알림 (상세의 머리에)
  const open = (id: number | null) => {
    setOpenId(id)
    setSaid('')
  }
  const goTo = (id: number) => {
    open(id)
    const holding = pageHolding(ids, id, size)
    setPageNo((n) => holding ?? n) // 찾은 목록 밖이면 쪽은 그대로
    setAnchor(null)
    setActiveKey(String(id))
    if (holding !== null) announce(String(id), pageOf(visible, holding, size), holding !== view.page)
  }
  // 화살표: 옆 칸이 열려 있으면 상세가 따라온다. to = 쪽을 넘을 때 (쪽 끝에서 ↓ · 쪽 처음에서 ↑) 그 쪽
  const moveTo = (key: string | undefined, to?: Page<Keyword>) => {
    const apply = (follow: boolean) => {
      if (to) setPageNo(to.page)
      setActiveKey(key ?? null)
      if (follow) open(Number(key))
      if (key) announce(key, to ?? view, !!to && to.page !== view.page)
    }
    if (key && key !== NEW && key !== active && openId !== null && key !== String(openId)) ask(() => apply(true))
    else apply(false)
  }
  const close = () =>
    ask(() => {
      open(null)
      inputRef.current?.focus()
    })
  const at = openId === null ? -1 : ids.indexOf(openId)

  // 주소의 ?open=<id> (글로벌 검색에서 고른 줄, docs/plan/plan-top-header.md 나-3): 그 줄을 펼치고 보이는 데로. 없는 id면 아무 일 없음.
  // 주소가 바뀔 때 한 번만 — 그 뒤에 손으로 접고 펴는 것은 그대로. 게시판 안에서 뒤로 가면 그 자리에서 펼쳐 두었던 줄로
  const location = useLocation()
  const place = useRef({ key: '', opened: new Map<string, number | null>() })
  const [wanted, setWanted] = useState<number | null>(null)
  const [arrived, setArrived] = useState(false) // 글로벌 검색이 넘긴 말이 막 들어왔다 — 초점은 칸이 받는다
  const asked = useRef<number | null>(null) // 목록에 없어 한 번 다시 읽은 id (다른 탭에서 막 더한 줄)
  useEffect(() => {
    const p = place.current
    if (p.key === location.key) return
    if (p.key) p.opened.set(p.key, openId)
    p.key = location.key
    asked.current = null
    // 주소의 ?labels= (고리로 받은 거르기). 레이블을 아직 안 받았으면 받을 때 쓴다
    lf.fromAddress(location.search)
    const before = p.opened.get(location.key)
    if (before !== undefined) {
      setWanted(null)
      setQ('') // 넘겨받은 말이 앞뒤로 다니는 동안 남지 않게
      setOpenId(before)
      setAnchor(null)
      if (before !== null) {
        setPageNo(pageHolding(keywords.map((k) => k.id), before, size) ?? 1)
        setActiveKey(String(before))
      }
      return
    }
    const sent = takeForBoard(location.state)
    if (sent !== null) {
      setWanted(null)
      setOpenId(null)
      setActiveKey(null)
      setNotice('')
      setQ(sent)
      setPageNo(1)
      setArrived(true)
      return
    }
    const id = /^\d+$/.exec(new URLSearchParams(location.search).get('open') ?? '')
    setWanted(id ? Number(id[0]) : null)
  }, [location.key]) // eslint-disable-line react-hooks/exhaustive-deps -- 주소가 바뀐 그때의 펼친 줄을 적는다
  useEffect(() => {
    if (wanted === null || !rows) return
    if (!rows.some((r) => r.id === wanted)) {
      if (asked.current === wanted) return
      asked.current = wanted
      void load().then((r) => !r?.some((x) => x.id === wanted) && setWanted((w) => (w === wanted ? null : w)))
      return
    }
    const at = pageHolding(keywords.map((k) => k.id), wanted, size) ?? 1
    if (openId !== wanted || q || view.page !== at) {
      setPageNo(at)
      setQ('')
      setNotice('')
      open(wanted)
      setAnchor(null) // 그 줄이 맨 위에 (기획안 6절 ?open=)
      setActiveKey(String(wanted))
      return
    }
    document.getElementById(`${base}-row-${wanted}`)?.scrollIntoView({ block: 'center' })
    if (document.activeElement === document.body) inputRef.current?.focus({ preventScroll: true })
    setActiveKey(String(wanted))
    setWanted(null)
  }, [wanted, rows, openId, q, base, load, keywords, size, view.page])

  useEffect(() => {
    if (!arrived || !rows) return
    if (document.activeElement === document.body) inputRef.current?.focus({ preventScroll: true })
    setArrived(false)
  }, [arrived, rows])

  const toggle = (id: number) =>
    ask(() => {
      setActiveKey(String(id))
      open(openId === id ? null : id)
    })
  // 줄을 누르면 그 자리에서 고른다 — 맨 위 줄은 그대로, 다음 키에 굴린다 (정한 것 5)
  const clickRow = (id: number) => {
    setAnchor(holdOnClick(anchor, topKey))
    if (String(id) !== active) announce(String(id), view, false)
    toggle(id)
  }

  // 더하기: 찾기 칸에 친 말 (fromCandidate 없음) 또는 연관 묶음의 후보 (18절 — 같은 길, 펼친 줄은 그대로 두어 후보가 연관으로 옮는 것이 보이게)
  const add = (fromCandidate?: string) => {
    if (fromCandidate !== undefined) void create(fromCandidate, true)
    else ask(() => void create(q, false))
  }
  const create = async (raw: string, fromCandidate: boolean) => {
    const term = raw.trim()
    if (!term || mocked || busy) return
    setBusy(true)
    try {
      const row = await createRow(table, { term })
      announceChange(table)
      await load()
      if (fromCandidate) {
        setNotice(`「${term}」 더함 — 후보에서 언급한 키워드로 옮았다`)
        return
      }
      open(row.id)
      setPageNo(1) // 새 줄은 맨 앞
      setAnchor(null)
      setActiveKey(String(row.id))
      setNotice(`「${term}」 더함 — 옆 칸의 고치기에서 풀어 쓴 말 · 변형을, 아래 칸에서 링크를 붙인다`)
    } catch (e) {
      setNotice(`더하지 못함: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy(false)
    }
  }

  // 칸 · 목록이 같은 키를 받는다. inField = 찾기 칸 (Home · End는 글자 사이를 옮기게 둔다)
  const onKey = (e: KeyboardEvent<HTMLElement>, inField: boolean) => {
    if (e.nativeEvent.isComposing) return // 한글 조합 중의 Enter · 화살표는 입력기 몫
    const k = KEYS[e.key]
    if (k && !(inField && (k === 'home' || k === 'end'))) {
      e.preventDefault()
      setAnchor(null) // 다음 키에 굴린다 — 고른 줄이 맨 위로
      rollTop()
      if (items.length === 0) return
      const s = move(k, activeIndex, items.length, view.page, view.pages)
      if (s.page === view.page) moveTo(items[s.index === 'last' ? items.length - 1 : s.index])
      else if (k === 'pageDown' || k === 'pageUp') toPage(s.page) // 쪽 단추와 같이 — 펼친 것은 그대로
      else {
        const to = pageOf(visible, s.page, size) // 다른 쪽에는 새 줄이 없다 (1쪽의 맨 앞뿐 — 1쪽으로 갈 때는 ↑라 마지막 줄)
        const kw = s.index === 'last' ? to.items[to.items.length - 1] : to.items[s.index]
        if (kw) moveTo(String(kw.id), to)
      }
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (e.repeat) return // 글로벌 검색에서 누르고 있던 Enter가 새 줄을 더하지 않게
      setAnchor(null)
      rollTop()
      if (active === NEW) add()
      else if (active) toggle(Number(active))
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setAnchor(null)
      if (openId !== null) close()
      else {
        setQ('')
        setPageNo(1)
        setActiveKey(null)
        setNotice('')
      }
    }
  }

  const changed = async (m: string) => {
    onMessage('')
    setSaid(m)
    announceChange(table)
    const before = keywords
    const r = await load()
    if (r && openId !== null && !r.some((x) => x.id === openId)) {
      open(null) // 휴지통으로 간 줄 — 상세가 없으니 알림은 화면 머리에
      onMessage(m)
      inputRef.current?.focus()
    }
    // 이름이 바뀌어 [[옛 이름]]이 후보로 되돌아갔으면 권하는 글만 (18-14 정한 것 6 — 글은 고치지 않는다)
    if (r && !mocked) {
      const hint = renameHints(before, r.map(toKeyword))[0]
      if (hint) {
        const n = hint.referrers.length
        setNotice(`「${hint.oldTerm}」을(를) [[ ]]로 가리키던 줄 ${n}개가 후보로 돌아갔다 — 옛 이름 「${hint.oldTerm}」을(를) 「${hint.keyword.term}」의 변형으로 넣으면 다시 이어진다 (고치기에서)`)
      }
    }
  }

  if (loadError && !rows) return <p className="error">읽지 못함: {loadError}</p>
  if (!rows) return <p className="muted">읽는 중…</p>

  return (
    <div className="kb-board">
      <div className="kb-find">
        <label htmlFor={`${base}-q`} className="kb-find__label">
          {page.title} — 찾거나 더하기
        </label>
        <input
          ref={inputRef}
          id={`${base}-q`}
          className="kb-find__input"
          type="text"
          autoComplete="off"
          spellCheck={false}
          placeholder="낱말이나 문장 (예: dmn)"
          value={q}
          maxLength={200}
          onChange={(e) => {
            setQ(e.target.value)
            setPageNo(1)
            setActiveKey(null)
            setNotice('')
          }}
          onKeyDown={(e) => onKey(e, true)}
          role="combobox"
          aria-expanded={items.length > 0}
          aria-controls={`${base}-list`}
          aria-activedescendant={active ? `${base}-row-${active}` : undefined}
        />
        {wantsLabels && <LabelFilterRow labels={shownLabels} filter={filter} onChange={setFilter} manageTo={`${personaBase}/settings#labels`} />}
        <p className="kb-find__sum" aria-live="polite">
          {filtering
            ? `${matches ? `「${q.trim()}」 맞는 줄 가운데 ` : ''}${filterSummary(filter, shownLabels, visible.length, found.length)}${showNew ? (mocked ? ' · 목업 표시 중에는 더하지 않는다' : ' · Enter로 새로 더할 수 있음') : ''}`
            : matches
              ? `「${q.trim()}」 — 맞는 줄 ${matches.length}${showNew ? (mocked ? ' · 목업 표시 중에는 더하지 않는다' : ' · Enter로 새로 더할 수 있음') : ''}`
              : `${keywords.length}개 · 고친 때 최근 것부터 · ↓ ↑ 고르기 · Enter 펼치기 · Esc 접기${view.pages > 1 ? ' · PageDown PageUp 쪽' : ''}`}
        </p>
        {notice && (
          <p className="kb-notice" role="status">
            {notice}
          </p>
        )}
        <p className="sr-only" role="status">
          {pick}
        </p>
      </div>

      <div className="kb-body" {...bodyProps}>
        <div className="kb-main">
          {keywords.length === 0 && !q.trim() ? (
            <div className="kb-empty">
              <p>아직 없다.</p>
              <p>위 칸에 낱말이나 문장을 치고 Enter — 줄이 생기면 옆 칸에서 대표 홈페이지 · GitHub 저장소 · 저장한 링크를 붙인다. 검색 주소는 저절로 붙는다.</p>
            </div>
          ) : (
            <div ref={boxRef} className="kb-box">
            <ul
              id={`${base}-list`}
              className="kb-rows kb-rows--conveyor"
              role="listbox"
              aria-label={`${page.title} ${view.page}쪽`}
              tabIndex={0}
              aria-activedescendant={active ? `${base}-row-${active}` : undefined}
              onKeyDown={(e) => onKey(e, false)}
            >
              {/* 보이는 차례 = 읽는 차례 (정한 것 7): [맨 위 줄 … 쪽 끝] · 띠 · [쪽 처음 … 맨 위 줄 앞] */}
              {[...conv.ahead, ...conv.passed].flatMap(({ item: key, inPage }, i) => {
                const band =
                  i === conv.ahead.length ? (
                    <li key="band" className="kb-band" aria-hidden="true">
                      {bandText(view, conv.passed.length)}
                    </li>
                  ) : null
                const first = inPage === 0 // 쪽의 처음 (원래 맨 위 줄)
                const firstTag = first && <span className="kb-tag kb-tag--first">쪽의 처음</span>
                if (key === NEW)
                  return [
                    band,
                <li key={NEW} id={`${base}-row-${NEW}`} role="option" aria-selected={active === NEW} className={`kb-row kb-row--new${active === NEW ? ' kb-row--active' : ''}${first ? ' kb-row--first' : ''}`}>
                  <button type="button" tabIndex={-1} className="kb-row__head" disabled={mocked || busy} onClick={() => add()}>
                    <span className="kb-row__n" aria-hidden="true" />
                    <span className="kb-row__caret" aria-hidden="true">
                      ＋
                    </span>
                    <span className="kb-row__term">「{q.trim()}」 새 키워드로 더하기</span>
                    {firstTag}
                    <span className="kb-row__meta">{busy ? '더하는 중…' : 'Enter · 더하면 저절로 붙을 것을 아래에 미리 보인다'}</span>
                  </button>
                  {hasDocs && parts.includes('docs') && (
                    <div className="kb-preview kb-preview--docs">
                      <DocPreview term={q.trim()} />
                    </div>
                  )}
                  {parts.includes('search') && (
                    <div className="kb-preview">
                      <p className="kb-sec__h">만들어 붙일 검색 주소 {SEARCH_TEMPLATES.length}</p>
                      <SearchList k={{ term: q.trim() }} preview />
                      <p className="kb-sec__note">손으로 넣을 것 — 풀어 쓴 말 · 변형 · 링크 — 은 더한 뒤 옆 칸에서</p>
                    </div>
                  )}
                </li>,
                  ]
                const k = view.items[inPage - lead]
                const g = view.from - 1 + inPage - lead // 걸러진 전체에서 몇째 (0부터)
                const m = matches?.find((x) => x.keyword.id === k.id)
                const c = countsOf(linkData, k.id)
                const isOpen = openId === k.id
                return [
                  band,
                  <li
                    key={k.id}
                    id={`${base}-row-${key}`}
                    role="option"
                    aria-selected={active === key}
                    aria-posinset={g + 1}
                    aria-setsize={visible.length}
                    className={`kb-row${active === key ? ' kb-row--active' : ''}${isOpen ? ' kb-row--open' : ''}${first ? ' kb-row--first' : ''}`}
                  >
                    <button
                      type="button"
                      tabIndex={-1}
                      className="kb-row__head"
                      aria-expanded={isOpen}
                      aria-controls={isOpen ? `${base}-${k.id}-exp` : undefined}
                      onClick={() => clickRow(k.id)}
                    >
                      <span className="kb-row__n" aria-hidden="true">
                        {g + 1}
                      </span>
                      <span className="kb-row__caret" aria-hidden="true">
                        {isOpen ? '▸' : ''}
                      </span>
                      <span className="kb-row__term">{k.term || '(비어 있음)'}</span>
                      {k.expansion && <span className="kb-row__exp">{k.expansion}</span>}
                      {m && <span className="kb-row__via">{viaText(q, m)}</span>}
                      {firstTag}
                      <span className="kb-row__meta">
                        {wantsLabels && <LabelChips labels={labelsOfRow(k.labelIds ?? [], shownLabels)} />}
                        {wantsLinks && `링크 ${c.links}${c.nav ? ` · 내비게이션 ${c.nav}` : ''} · `}
                        {parts.includes('search') && `검색 주소 ${SEARCH_TEMPLATES.length} · `}
                        {display(lensCell, k.lens) || '모두'} · {formatKst(k.updatedAt)}
                      </span>
                    </button>
                  </li>,
                ]
              })}
              {items.length > 0 && conv.passed.length === 0 && (
                <li key="band" className="kb-band" aria-hidden="true">
                  {bandText(view, 0)}
                </li>
              )}
              {visible.length === 0 && !showNew && <li className="kb-sec__note kb-rows__none">{filtering ? '맞는 줄이 없다 — 거르기를 풀거나 레이블을 바꾼다' : '맞는 줄이 없다'}</li>}
            </ul>
            </div>
          )}
          {keywords.length > 0 && (
            <Pager
              page={view}
              size={size}
              label={page.title}
              onPage={(n) => {
                window.scrollTo({ top: 0 })
                toPage(n)
              }}
              onSize={resize}
            />
          )}
        </div>

        <Detail
          asideRef={detailRef}
          rowKey={openId}
          label={page.title}
          at={at}
          total={ids.length}
          open={!!openKw}
          stepping
          said={said}
          asked={guard.asked}
          onStep={(by) => ask(() => goTo(ids[at < 0 ? 0 : at + by]))}
          onClose={close}
          onEscape={() => inputRef.current?.focus()}
        >
          {openKw && openRaw && openShown ? (
            <Expansion key={`${openKw.id}-${round}`} base={`${base}-${openKw.id}`} k={openKw} raw={openRaw} shown={openShown} page={page} cells={cells} parts={parts} data={linkData} mocked={mocked} guard={guard}
              onChanged={changed}
              onRefresh={async () => {
                announceChange(table)
                await load()
              }}
              keywords={keywords}
              labels={wantsLabels ? shownLabels : undefined}
              settingsTo={`${personaBase}/settings#labels`}
              onOpen={(id) => ask(() => goTo(id))}
              onAdd={add}
              adding={busy}
            />
          ) : (
            <p className="kb-sec__note">줄을 고르면 (↓ ↑ 다음 Enter, 또는 누르기) 여기에 펼쳐진다</p>
          )}
        </Detail>
      </div>
    </div>
  )
}

