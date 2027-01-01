import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useLocation } from 'react-router'
import { usePlaceKey } from '@madeleine/foundry/lib'
import { useLeaveGuard } from '@madeleine/foundry/ui'
import { announceChange } from '../lib'
import { usePageSize } from '../Pager'
import { holdOnClick, move, pageAfterResize, pageHolding, pageOf, pickText, rotate, topOf, type Page } from '../paging'
import { CONVEYOR_KEYS, useConveyorBox } from './conveyor'
import { heldBelow } from './DetailBar'

// 번호로 고르는 목록의 움직임 (docs/spec/spec-bookshelf.md 5-3절에서 링크 화면에서 뽑음): 고르기 · 옮기기 · 쪽 · 펼치기 · 글쇠 · 고친 뒤 따라가기 · 주소의 ?open=.
// 무엇을 찾고 거르고 그리는지는 부르는 판이 정하고, 여기에는 그 결과(visible)만 온다.
// 컨베이어 (docs/plan/plan-conveyor-list.md 11-1절 정한 것): 고른 줄이 늘 목록 칸 맨 위, 쪽 안에서 목록이 돈다.
// 쪽 끝에서 ↓ = 다음 쪽, 쪽 처음에서 ↑ = 앞 쪽 끝. 누르면 그 자리에서 고르고 다음 키에 굴린다. 움직임 없음.
// 모두 서 있는 모습(standing — 책장 보기): 쪽도 컨베이어도 없고 초점이 책마다 선다. 글쇠는 그 모습이 받고(library/Spines.tsx) 여기의 moveTo를 부른다
// 키: 목록에서 ↓ ↑ Home End = 줄 (옆 칸이 열려 있으면 따라온다 — 고치던 것이 있으면 묻는다) · PageDown PageUp = 쪽 · Enter = 펼치기 / 접기 · Esc = 접기

type HasId = { id: number }
type Args<T, R extends HasId> = {
  base: string // 줄 요소의 id 앞머리: <base>-row-<번호>
  table: string
  rows: readonly R[] | null // 받아 온 모든 줄. null = 아직 읽는 중
  all: T[] // 그릴 수 있는 모든 줄
  visible: T[] // 찾기 · 거르기를 지난 줄, 보이는 차례
  idOf: (item: T) => number
  nameOf: (item: T) => string
  q: string
  filterKey: string
  only?: boolean // 거르기 말고 한 번 더 좁혀 보는 중 (상황에 담긴 것만)
  reveal?: (row: R | undefined) => boolean // 이 줄이 보이게 그 좁힘을 푼다. 풀었으면 참
  standing?: boolean // 줄의 목록이 아니라 모두 한 번에 서 있다. 줄 요소가 곧 초점을 받는 단추다
  mocked: boolean
  load: () => Promise<R[] | null>
  clearFind: () => void
  onAddress: (search: string) => void // 주소가 바뀌었다 (거르기를 읽을 때)
  onMessage: (m: string) => void // 화면 머리의 알림
}

export function useRowList<T, R extends HasId>({ base, table, rows, all, visible, idOf, nameOf, q, filterKey, only, reveal = () => false, standing = false, mocked, load, clearFind, onAddress, onMessage }: Args<T, R>) {
  const [openId, setOpenId] = useState<number | 'new' | null>(null)
  const [activeId, setActiveId] = useState<number | null>(null)
  const [heard, setSaid] = useState('')
  const said = mocked ? '' : heard // 갈무리 보기를 켜면 떠 있던 알림도 가린다 — 상황의 이름이 들어 있을 수 있다 (security-situations.md SI9)
  const [size, setSize] = usePageSize(table)
  const [pageNo, setPageNo] = useState(1)
  const listRef = useRef<HTMLUListElement>(null)
  const detailRef = useRef<HTMLElement>(null)
  const [round, setRound] = useState(0)
  const guard = useLeaveGuard(() => setRound((n) => n + 1))
  const { ask } = guard

  const ids = visible.map(idOf)
  const per = standing ? Math.max(1, ids.length) : size // 서 있을 때는 한 쪽에 모두
  const view = pageOf(visible, pageNo, per)
  const shownIds = view.items.map(idOf)
  const keys = shownIds.map(String)
  const activeIndex = Math.max(0, activeId === null ? 0 : shownIds.indexOf(activeId))
  const active: number | undefined = shownIds[activeIndex]
  const open = openId === 'new' ? undefined : all.find((r) => idOf(r) === openId)
  const at = typeof openId === 'number' ? ids.indexOf(openId) : -1
  const rowEl = (id: number) => document.getElementById(`${base}-row-${id}`)

  // 컨베이어: 맨 위에 둘 줄. 누른 줄은 그 자리에서 고르므로 맨 위 줄이 남는다 — anchor. 다음 키 · 쪽 · 크기가 바뀌면 다시 고른 줄
  const [anchor, setAnchor] = useState<string | null>(null)
  const topIndex = topOf(keys, activeIndex, anchor)
  const topKey = keys[topIndex]
  const conv = rotate(view.items, topIndex)
  useEffect(() => setAnchor(null), [view.page, size, q, filterKey, only])
  const [pick, setPick] = useState('') // 고를 때마다 읽어 줄 글 (화면에는 안 보임)
  const announce = (id: number, p: Page<T>, turned: boolean) => {
    if (standing) return // 초점이 옮겨 가 단추의 이름이 읽힌다
    const i = p.items.findIndex((r) => idOf(r) === id)
    if (i >= 0) setPick(pickText(nameOf(p.items[i]), i, p.items.length, p.page, turned, p.from - 1 + i, p.total))
  }

  // 목록 칸의 높이: 머리 줄(개수 · 새로)을 포함한 몸의 위부터 화면 바닥까지 (정한 것 8)
  const { boxRef, bodyH, boxed, rollTop, bodyProps } = useConveyorBox()
  // 초점을 목록으로. 서 있을 때는 그 책(없으면 펼친 책 · 고른 책)으로, 새로 적던 중이거나 갈 책이 없으면(null) 연 단추(+ 새로)로
  const focusList = (id?: number | null) => {
    if (!standing) return listRef.current?.focus({ preventScroll: true })
    const to = id !== undefined ? id : openId === 'new' ? null : (openId ?? active ?? null)
    const el = (to === null ? null : rowEl(to)) ?? document.getElementById(`${base}-add`)
    el?.focus()
  }
  // 맨 위 줄이 바뀌면 칸을 처음으로 (휠로 내렸어도 고른 줄이 맨 위). 그 자리에서 누른 때는 맨 위 줄이 그대로라 굴린 자리를 지킨다
  useLayoutEffect(() => {
    if (boxed()) rollTop()
  }, [topKey, view.page, size, q, filterKey, only, bodyH]) // eslint-disable-line react-hooks/exhaustive-deps -- 맨 위 줄 · 쪽 · 찾기 · 거르기가 바뀐 때만
  // 쌓인 좁은 화면: 활성 줄이 보이게 (상세의 앞뒤 단추를 누르는 중이면 그대로 — 단추가 달아나지 않게)
  useEffect(() => {
    if (standing || active === undefined || boxed() || heldBelow(detailRef.current)) return
    rowEl(active)?.scrollIntoView({ block: 'nearest' })
  }, [active, base, size]) // eslint-disable-line react-hooks/exhaustive-deps -- boxed는 그때 잰다

  // 그 줄을 펼치고 그 쪽 · 맨 위로 (앞뒤 단추 · ?open= · 고쳐서 다른 자리로 간 줄 · 새 줄)
  const goTo = (id: number) => {
    setOpenId(id)
    setSaid('')
    const holding = pageHolding(ids, id, per)
    setPageNo((n) => holding ?? n)
    setAnchor(null)
    setActiveId(id)
    if (holding !== null) announce(id, pageOf(visible, holding, per), holding !== view.page)
  }
  const close = () =>
    ask(() => {
      setOpenId(null)
      setSaid('')
      focusList()
    })
  const toggle = (id: number) =>
    ask(() => {
      setActiveId(id)
      setSaid('')
      setOpenId(openId === id ? null : id)
    })
  // 줄을 누르면 그 자리에서 고른다 — 맨 위 줄은 그대로, 다음 키에 굴린다 (정한 것 5). instead = 펼치기 대신 할 일 (여럿 고르는 중)
  const clickRow = (id: number, instead?: () => void) => {
    setAnchor(holdOnClick(anchor, topKey))
    if (id !== active) announce(id, view, false)
    if (!instead) return toggle(id)
    setActiveId(id)
    instead()
  }

  // 새 줄: 첫 칸으로 (쌓인 좁은 화면에서는 폼이 목록 아래라 초점이 데려간다). 칸을 처음 읽는 동안은 잠깐 기다린다
  useEffect(() => {
    if (openId !== 'new') return
    let tries = 0
    const timer = window.setInterval(() => {
      const input = detailRef.current?.querySelector<HTMLElement>('.row-editor input:not([type=checkbox])')
      input?.focus()
      if (input || tries++ > 20) window.clearInterval(timer)
    }, 50)
    return () => window.clearInterval(timer)
  }, [openId])

  // 주소의 ?open=<id>: 그 줄이 있는 쪽을 펴고 펼친다 — 그 줄이 맨 위에 (기획안 6절 ?open=). 주소가 바뀔 때 한 번. 없는 id면 아무 일 없음
  const { search } = useLocation()
  const placeKey = usePlaceKey()
  const [wanted, setWanted] = useState<number | null>(null)
  useEffect(() => {
    onAddress(search)
    const id = /^\d+$/.exec(new URLSearchParams(search).get('open') ?? '')
    if (id) clearFind() // 찾는 말이 그 줄을 가리지 않게 (키워드 화면과 같음)
    setWanted(id ? Number(id[0]) : null)
  }, [placeKey]) // eslint-disable-line react-hooks/exhaustive-deps -- 주소가 바뀔 때 한 번
  const asked = useRef<number | null>(null) // 목록에 없어 한 번 다시 읽은 id (다른 탭에서 막 더한 줄)
  useEffect(() => {
    if (wanted === null || !rows) return
    if (ids.includes(wanted)) {
      goTo(wanted)
      setWanted(null)
      window.setTimeout(() => {
        if (!boxed()) rowEl(wanted)?.scrollIntoView({ block: 'center' })
        if (document.activeElement === document.body) focusList(wanted)
      })
    } else if (reveal(rows.find((r) => r.id === wanted))) {
      return // 담긴 것이 아니라 전부로 바꿨다 — 그린 뒤에 다시
    } else if (asked.current !== wanted) {
      asked.current = wanted
      void load()
    } else setWanted(null)
  }, [wanted, rows, only]) // eslint-disable-line react-hooks/exhaustive-deps -- 읽은 때와 주소가 가리킨 때만

  // 보기를 바꿨다: 펼친 줄이 있는 쪽을 펴고 그 줄이 보이게, 없으면 맨 위 (docs/plan/plan-view-switch.md 5절)
  const stood = useRef(standing)
  const [turned, setTurned] = useState(0)
  useLayoutEffect(() => {
    if (stood.current === standing) return
    stood.current = standing
    const id = typeof openId === 'number' ? openId : null
    setPageNo((id !== null && pageHolding(ids, id, per)) || 1)
    setActiveId(id)
    setAnchor(null)
    setPick('')
    setTurned((n) => n + 1)
  }, [standing]) // eslint-disable-line react-hooks/exhaustive-deps -- 보기가 바뀐 때만
  useEffect(() => {
    if (!turned) return
    const el = typeof openId === 'number' && !boxed() ? rowEl(openId) : null
    if (el) el.scrollIntoView({ block: standing ? 'nearest' : 'center' })
    else window.scrollTo({ top: 0 })
  }, [turned]) // eslint-disable-line react-hooks/exhaustive-deps -- 보기가 바뀐 때만
  // 서 있을 때 펼친 책이 바뀌면 (앞뒤 단추 · 화살표 · 새 책) 그 책이 보이게. 쌓인 좁은 화면에서 앞뒤 단추를 누르는 중이면 그대로
  useEffect(() => {
    if (standing && typeof openId === 'number' && !heldBelow(detailRef.current)) rowEl(openId)?.scrollIntoView({ block: 'nearest' })
  }, [openId]) // eslint-disable-line react-hooks/exhaustive-deps -- 펼친 것이 바뀐 때만

  // 쪽을 넘긴다: 펼친 것은 그대로, 고른 줄은 그 쪽의 첫 줄
  const toPage = (n: number) => {
    const next = pageOf(visible, n, per)
    setPageNo(next.page)
    setAnchor(null)
    if (!next.items.length) return
    const first = idOf(next.items[0])
    setActiveId(first)
    announce(first, next, next.page !== view.page)
  }
  // 화살표: 옆 칸이 열려 있으면 상세가 따라온다. to = 쪽을 넘을 때 (쪽 끝에서 ↓ · 쪽 처음에서 ↑) 그 쪽. then = 옮긴 뒤에 할 일 (물었으면 답을 들은 뒤)
  const moveTo = (id: number, to?: Page<T>, then?: () => void) => {
    const apply = (follow: boolean) => {
      if (to) setPageNo(to.page)
      setActiveId(id)
      if (follow) {
        setOpenId(id)
        setSaid('')
      }
      announce(id, to ?? view, !!to && to.page !== view.page)
      then?.()
    }
    if ((standing || id !== active) && openId !== null && id !== openId) ask(() => apply(true))
    else apply(false)
  }
  // 거르기 · 찾는 말을 바꾸면 결과 첫 줄이 맨 위 · 1쪽 (#78 정한 것 9). 펼친 것은 그대로. id = 첫 줄 말고 고를 줄 (책장의 북엔드)
  const toFirst = (id?: number) => {
    setPageNo(1)
    setActiveId(id ?? null)
    setAnchor(null)
  }

  // 칸 · 목록이 같은 키를 받는다. inField = 찾기 칸 (Home · End는 글자 사이를 옮기게 둔다). 칸에서도 Enter는 펼치기뿐 — 더하지 않는다
  // onMoved = 한 줄씩 옮긴 뒤 (어디서, 어디로)
  const onKey = (e: KeyboardEvent<HTMLElement>, inField: boolean, onMoved?: (from: number, to: number) => void) => {
    if (e.nativeEvent.isComposing) return
    const k = CONVEYOR_KEYS[e.key]
    if (k && !(inField && (k === 'home' || k === 'end'))) {
      e.preventDefault()
      setAnchor(null) // 다음 키에 굴린다 — 고른 줄이 맨 위로
      rollTop()
      if (active === undefined) return
      const s = move(k, activeIndex, shownIds.length, view.page, view.pages)
      if (s.page !== view.page && (k === 'pageDown' || k === 'pageUp')) return toPage(s.page) // 쪽 단추와 같이 — 펼친 것은 그대로
      const to = s.page === view.page ? undefined : pageOf(visible, s.page, per)
      const item = (to ?? view).items.at(s.index === 'last' ? -1 : s.index)
      if (item === undefined) return
      moveTo(idOf(item), to)
      onMoved?.(active, idOf(item))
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
        clearFind()
        toFirst()
      }
    }
  }

  // 고친 뒤: 다시 읽고 그 줄을 따라간다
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
        setPageNo((n) => pageHolding(ids, near, per) ?? n)
      }
      if (standing && near !== undefined) setFollow({ id: near, top: true }) // 그 책의 단추는 다시 그린 뒤에 선다
      else focusList(near ?? null)
      return
    }
    setSaid(m)
    // 고쳐서 다른 자리로 갔으면 그 쪽을 따라간다 (맨 위 줄은 그대로 — 저장은 다음 키가 아니다)
    if (typeof openId === 'number') setFollow({ id: openId, top: false })
  }
  const [follow, setFollow] = useState<{ id: number; top: boolean } | null>(null)
  useEffect(() => {
    if (follow === null || !(standing ? all.some((r) => idOf(r) === follow.id) : ids.includes(follow.id))) return // 서 있으면 거른 책도 흐리게 서 있다
    setFollow(null)
    setPageNo((n) => pageHolding(ids, follow.id, per) ?? n)
    setActiveId(follow.id)
    if (follow.top) setAnchor(null)
    if (!standing) return
    if (follow.top) focusList(follow.id)
    else if (!heldBelow(detailRef.current)) rowEl(follow.id)?.scrollIntoView({ block: 'nearest' })
  }, [follow, all]) // eslint-disable-line react-hooks/exhaustive-deps -- 다시 읽은 때만
  // 새 줄을 저장한 뒤: 그 줄을 펼치고 맨 위로
  const added = async (m: string) => {
    onMessage('')
    const known = new Set((rows ?? []).map((r) => r.id)) // 걸러진 줄만이 아니라 모든 줄 — 찾기 · 거르기에 가린 옛 줄을 새 줄로 알지 않게
    const now = await load()
    const row = now?.find((r) => !known.has(r.id))
    reveal(row)
    if (row) clearFind() // 새 줄이 찾는 말에 가리지 않게
    setOpenId(row?.id ?? null)
    setSaid(m)
    if (row) setFollow({ id: row.id, top: true })
  }

  return {
    openId,
    setOpenId,
    open, // 펼친 줄. 새로 적는 폼이면 없다
    active,
    ids, // 지금 보이는 줄의 번호 (모든 쪽)
    view,
    conv,
    pick,
    setSaid,
    round,
    guard,
    listRef,
    boxRef,
    bodyProps,
    focusList,
    clickRow,
    moveTo,
    toFirst,
    onKey,
    changed,
    added,
    pagerProps: {
      page: view,
      size,
      onPage: (n: number) => {
        window.scrollTo({ top: 0 })
        toPage(n)
      },
      onSize: (n: number) => {
        const kept = typeof openId === 'number' && shownIds.includes(openId) ? openId : shownIds[0]
        setPageNo(pageAfterResize(ids, view, typeof openId === 'number' ? openId : null, n))
        setSize(n)
        setActiveId(kept ?? null)
      },
    },
    detailProps: {
      asideRef: detailRef,
      rowKey: openId,
      at,
      total: ids.length,
      open: !!open || openId === 'new',
      stepping: !!open,
      said,
      asked: guard.asked,
      onStep: (by: 1 | -1) => ask(() => goTo(ids[at < 0 ? 0 : at + by])),
      onClose: close,
      onEscape: () => focusList(),
    },
  }
}
