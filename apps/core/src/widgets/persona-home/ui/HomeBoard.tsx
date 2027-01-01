import { CARD_SHAPES, GRID_COLS, maxHIn, MEMO_ID, newCardId, shapeOf, spanIn, type HomeCard, type HomeGo, type HomeKeyword, type HomeView } from '@schemas/home-cards'
import { filesIn, withDress, withoutPictures } from '@schemas/card-look'
import { keywordOf, pageIdOf, type KeywordRow } from '@madeleine/db/home'
import { CARD_TEXT_MAX, type HomeSection, type PageSchema } from '@schemas/page-schema'
import { homeLensOf, homeReadOf } from '@schemas/home-reads'
import { looksLikeSituation } from '@schemas/situation-schema'
import { visible } from '@schemas/unknown-keys'
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { homeAt, type Answer } from '../api/home'
import { cardOf, goToOf, isRaw, tableChoices, type Lender, type RawCard } from '../model/decl'
import { hiddenIn, inBase, opsOf, rawFor, rawIn, sameRaw, withEdited, withHidden, withRemoved, withShown, type Start, type Work } from '../model/edit'
import { arrange, baseRows, hit, isLinks, isTall, keepIn, minOfCard, nudge, ONE_COLUMN_BELOW, place, readingOrder, roomIn, rowsFit, rowsOf, same, spotFor, tableRowsFit, taken, without, type Box, type Grid, type MinOf, type Room } from '../model/grid'
import { isPlain, useNight, wear } from '../model/look'
import { photos } from '../model/photos'
import { shownPictures, useDots } from '../model/picture'
import { coverMine } from '../model/mine'
import { noPages, pageGo, pageLabel, withPage } from '../model/pages'
import { printed, printsFrom, shownFor, type DrawnPicture, type Seen } from '../model/styling'
import type { HomeRowsState } from '../model/rows'
import { seenOf, useHomeEdit } from '../model/useHomeEdit'
import { HOME_WORDS, PAGE_WORDS } from '../model/words'
import { Card } from './Card'
import type { ScreenChoice } from '@madeleine/foundry/part'
import { Button } from '@madeleine/foundry/ui'
import { CardDialog, spotWord, type Draft, type LinkChoice } from './CardDialog'
import { CardMenu } from './CardMenu'
import { CardFace, hasStrip, isReceived, lookWhy, markOf, placeOf, spoken } from './CardFace'
import { CheckDialog, isDrawnNew, type CheckItem } from './CheckDialog'
import { Modal } from './Modal'
import { choosable, useHomePieces } from './pieces'
import { holdSpot, readingSpot } from './reading-spot'
import { useGlide } from './useGlide'
import { LookFace } from './LookFace'
import './card-look.css'

// 홈의 12칸 격자와 고치기 (docs/plan/plan-persona-home-next.md 새 7 · 새 9-2 ~ 새 9-10, 이슈 #56 · #57).
// 카드는 모두 CSS 격자의 칸이다 — position: absolute · fixed 없음 (모달의 <dialog> 하나만 브라우저가 맨 위에 띄운다). 끌기 · 단추 · 키보드가 같은 계산(model/grid.ts)을 부른다.
// 메모는 밖에서 받는다 — 고치기를 켜고 꺼도 같은 요소로 남아 쓰던 글 · 커서가 이어진다
export type LinkRowView = LinkChoice & { go: HomeGo }
export type BoardProps = {
  header?: ReactNode // 머리의 제목. 넘기면 머리 한 줄이 제목 | 알리는 글 | 단추다 (새 9-20). 없으면 단추 줄만
  framed?: boolean // 홈 전체를 테두리와 배경이 있는 큰 카드로. 머리와 따로 켠다
  children?: ReactNode // 머리와 격자 사이에 둘 글 (파일의 문제 · 안내)
  footer?: ReactNode // 격자 아래의 바닥 줄. 지금은 넘기는 곳이 없다 — 홈의 상태바가 될 수 있어 자리만 남긴다 (새 9-19)
  persona: string
  personaName: string // 카드의 "○○에게 보이는 것만"
  view: HomeView
  sections: HomeCard[] // 그릴 카드 (맡지 않는 영역은 빼고)
  sectionsOf: (v: HomeView) => HomeCard[]
  pages: readonly PageSchema[]
  lenders?: readonly Lender[] // 상황의 홈에서만: 자료를 내주는 페르소나
  screens: readonly ScreenChoice[]
  memo?: ReactNode // 없으면 메모 자리가 없는 판 (상황의 홈)
  actions?: ReactNode // 고치지 않을 때 머리에 설 단추
  focus: boolean
  covered: boolean // 갈무리 보기
  sample?: boolean // 예시를 보이는 중: 줄을 누르거나 홈을 고치지 못한다
  free?: { at: string; start?: boolean; gone?: boolean } // 홈이 아닌 판 (자유 페이지)은 꼭 준다: at = 저장하는 길 — 없으면 persona의 홈을 고친다 · start = 고치기를 켠 채로 연다 (막 만든 페이지) · gone = 고치는 사이에 다른 곳에서 치웠다
  pageNote?: string // 홈 선언의 note — 알릴 글이 없을 때 머리의 알리는 자리(.home-bar)에 (전에는 홈 맨 아래)
  hrefOf: (activity: string, of?: string) => string // of = 그 화면의 페르소나 (상황의 카드가 끌어온 자료). 없으면 이 홈의 것
  renderRows: (section: HomeSection, fit: number, show: (state: HomeRowsState) => ReactNode) => ReactNode // 표에서 줄을 읽는다 — 읽기는 밖(페이지 층)이 한다
  getLinks: () => Promise<LinkRowView[]>
  getKeywords: () => Promise<KeywordRow[]> // 키워드를 잇는 페르소나에서만 부른다
  reload: () => Promise<HomeView | null>
  onDirty: (dirty: boolean) => void // 저장하지 않은 것이 있다
  discards: number // 바뀌면 고치던 것을 버린다 (다른 화면으로 가며 버리기로 했을 때)
  news?: { say: boolean } | null // 바뀌면 켜 둔 사이 밖에서 바뀐 홈으로 갈아 끼운 것이다 (docs/spec/spec-home-live.md 5-4절). say = 알리는 한 줄을 낸다
  onWait?: (wait: 'edit' | 'busy' | null) => void // 지금 홈을 갈아 끼우면 안 된다: 고치는 중 · 저장하는 중이거나 확인 창이 열림 (HL11)
  outside?: boolean // 고치는 사이에 화면 밖에서 홈이 바뀌었다 (같은 명세 6절)
  asked: { label: string; go: () => void; stay: () => void } | null // 저장하지 않은 채 떠나려 할 때 묻는 중
  ready: boolean // 홈을 읽었다 (아니면 메모만 — 고치기는 아직)
}

const KEYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
type Held = { id: string; mode: 'move' | 'size'; box: Box } // 손에 쥔 카드 — 제 칸(box)에 남은 채 손끝을 따른다
type Drag = { id: string; mode: Held['mode']; x: number; y: number; from: Grid; cell: [number, number]; el: HTMLElement; size: [number, number]; room: Room; on: boolean } // room = 판 안에서 움직일 수 있는 폭
const DRAG_FROM = 4 // px. 이만큼 움직여야 끌기
const STEP_SHOW = 1200 // ms. 단추를 누른 뒤 놓일 자리가 남는 시간
const TIP_GAP = 120 // ms. 말풍선으로 건너갈 틈
const maxRows = (c: HomeCard) => homeReadOf(c.source.table ?? '')?.max
const MEMO_TITLE = '메모'
const GONE = '이 페이지는 치웠거나 없어 저장하지 않았다. 고치던 것은 그대로다 — `모든 페이지`에서 되돌리면 이어서 저장할 수 있다'
const SEEN_KEEP = 20 // 한 창에서 그려 보인 그림을 기억하는 수
const BLANK_ROWS = 6 // 빈 페이지를 고칠 때 보일 빈 줄

export function HomeBoard({ header, framed, children, footer, persona, personaName, view, sections, sectionsOf, pages, lenders, screens, memo, actions, focus, covered, sample = false, free, pageNote, hrefOf, renderRows, getLinks, getKeywords, reload, onDirty, discards, asked, ready, news = null, onWait, outside = false }: BoardProps) {
  const hasMemo = memo !== undefined
  const words = free ? PAGE_WORDS : HOME_WORDS
  const [links, setLinks] = useState<LinkRowView[] | null>(null)
  const { cards: ownCards, hide, usePages = noPages } = useHomePieces()
  const myPages = usePages(view.sections.some((s) => pageIdOf(s.source.to) !== null))
  const goTo = useMemo(() => goToOf((id) => links?.find((l) => l.id === id)?.go ?? { kind: 'none', why: links ? '가리키던 링크가 없다' : '링크를 읽지 못했다' }, (to) => pageGo(to, persona, myPages)), [links, persona, myPages])
  const [keywords, setKeywords] = useState<KeywordRow[] | null>(null)
  // 목록에는 고를 수 있는 것만 있다. 이미 카드가 가리키는 것은 서버가 홈에 붙여 준 이름이나 까닭(휴지통 · 보이지 않음)을 쓴다
  const keywordTo = (id: number): HomeKeyword => {
    const row = keywords?.find((k) => k.id === id)
    if (row) return keywordOf(id, row)
    const told = view.sections.flatMap((s) => [s.keyword, s.pendingKeyword]).find((k) => k?.id === id)
    return told ?? { id, why: keywords ? `키워드(keyword:${id})를 찾지 못했다 — 휴지통에 있거나 없는 번호다` : '키워드를 읽지 못했다' }
  }
  // 날것에는 그림 파일의 이름만 있다. 그릴 때는 지문으로: 꾸밈 창이 그려 보인 것(seen), 아니면 서버가 확인된 꾸밈에 준 것. 어느 쪽도 모르면 색만
  const toCard = (raw: RawCard, seen: Seen = {}): HomeCard => {
    const c = cardOf(raw, { pages, goTo, keywordTo })
    if (!filesIn(c).length) return c
    const dress = { look: c.look, ...(c.css && { css: c.css }) }
    return withDress(c, printed(dress, printsFrom(seen, wasOf(c.id))) ?? { ...dress, look: withoutPictures(c.look!) })
  }
  const wasOf = (id: string) => {
    const from = started.current
    const raw = from ? rawIn(from, id) : undefined
    return raw && { raw, look: from?.shown[id]?.look }
  }
  const started = useRef<Start | null>(null) // 고치기를 켠 때에 읽은 것
  const edit = useHomeEdit({ at: free?.at ?? homeAt(persona), words, gone: free && GONE, view, sectionsOf, toCard, maxRows, memo: hasMemo, reload })
  const { session, busy, trouble } = edit
  started.current = session?.start ?? null
  const screenName = (to: string) => screens.find((s) => s.to === to)?.label ?? pageLabel(to, persona, myPages) ?? to

  const lenderOf = (id: string) => lenders?.find((l) => l.id === id)?.label ?? id
  // 자유 페이지로 가는 바로가기: 이름과 갈 곳은 그릴 때 목록에서 (FP20)
  const paged = (c: HomeCard) => withPage(c, persona, myPages)
  // 확인을 기다리는 페르소나의 새 카드: 서버는 페르소나의 이름을 몰라 여기서 채운다
  const named = (c: HomeCard): HomeCard => (isDrawnNew(c) && c.pending!.source.of ? { ...c, empty: `${lenderOf(c.pending!.source.of)}의 자료를 읽는 새 카드다. 확인하면 자료를 읽는다` } : c)

  const [narrow, setNarrow] = useState(false)
  const [live, setLive] = useState<Grid | null>(null) // 옮기는 동안의 배치
  const [held, setHeld] = useState<Held | null>(null)
  const [lift, setLift] = useState<string | null>(null) // 키보드로 든 카드
  const [stepped, setStepped] = useState<string | null>(null) // 방금 단추로 움직인 카드
  const [picked, setPicked] = useState<string | null>(null)
  const [cell, setCell] = useState<readonly [number, number] | null>(null) // [+]가 뜬 빈 칸
  const [tip, setTip] = useState<string | null>(null)
  const [say, setSay] = useState('')
  const [dialog, setDialog] = useState<{ mode: 'add' | 'fix'; id: string | null; at: readonly [number, number] | null; px: readonly [number, number]; gap: number; opener: HTMLElement } | null>(null)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({}) // 쓰다 만 카드 ('' = 새 카드) — 모달을 닫아도 고치기를 끝낼 때까지 남는다
  const [seens, setSeens] = useState<Record<string, Seen>>({}) // 카드마다 꾸밈 창이 그려 보인 배경 그림 ('' = 새 카드)
  const [check, setCheck] = useState<{ item: CheckItem; seen: string; opener: HTMLElement; base?: HomeSection } | null>(null) // seen = 창의 글을 읽은 파일의 지문
  const [checkError, setCheckError] = useState('')
  const [quitting, setQuitting] = useState(false) // 그만두기를 한 번 더 묻는 중

  const board = useRef<HTMLDivElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const want = useRef<string[]>([]) // 그린 뒤 초점을 줄 곳 — 앞의 것이 없으면 다음 것
  const quiet = useRef(false) // 화면이 옮긴 초점은 카드를 고르지 않는다 (Esc로 푼 고름이 되살아나지 않게)
  const focusOn = (...to: string[]) => (want.current = to)
  const onCard = (id: string) => focusOn(`[data-handle="${id}"]`)
  const stepTimer = useRef(0)
  const tipTimer = useRef(0)
  const touched = useRef(false)
  const snap = useGlide(board, held?.id)

  // 갈무리 보기를 켜면 고치던 화면을 그리지 않는다 (고치던 것은 그대로 지닌다)
  const open = !!session && !covered
  const editing = open && !narrow // 한 줄에서는 배치를 고치지 않는다 — 저장된 네 수는 그대로
  const restCols = view.cols ?? GRID_COLS
  const resting = useMemo(() => arrange(sections, view.layout, maxRows, restCols, hasMemo), [sections, view.layout, restCols, hasMemo])
  const work = session?.work
  const grid = open ? (live ?? work!.grid) : resting
  const cols = open ? session.start.cols : restCols // 지금 그리는 격자. 배치의 수는 모두 이 격자의 것이다
  const wide = spanIn(CARD_SHAPES.shortcut.start, cols).w // 바로가기가 이름까지 보이는 폭
  const cards = useMemo(() => new Map(sections.map((s) => [s.id, covered ? coverMine(s) : s])), [sections, covered])
  const card = (id: string): HomeCard | undefined => {
    const c = open ? edit.card(id) : cards.get(id)
    if (!c) return undefined
    const { lookProblems, ...rest } = paged(named(c))
    return lookProblems && editing ? { ...rest, lookProblems } : rest // 꾸밈의 까닭은 고치는 동안만
  }
  // 꾸밈 (card-look.css)
  const night = useNight()
  const plain = isPlain()
  const sizeOf = (id: string): [number, number] | null => {
    const el = board.current?.querySelector<HTMLElement>(`[data-card="${CSS.escape(id)}"]`)
    return el?.offsetWidth ? [el.offsetWidth, el.offsetHeight] : null
  }
  const { dotsOf, heavy } = useDots({ sizeOf })
  const worn = (c: HomeCard) => (plain || c.problems ? null : wear(c.look, night, dotsOf, c.id))
  const titleOf = (id: string) => (id === MEMO_ID ? MEMO_TITLE : (card(id)?.title ?? id))
  const blank = !!free && ready && !view.problems && !Object.keys(grid).length
  const minOf: MinOf = (id) => {
    const c = id === MEMO_ID ? undefined : card(id)
    return spanIn(c ? minOfCard(c) : CARD_SHAPES.memo.min, cols)
  }
  // 옮기는 동안은 DOM 차례를 바꾸지 않는다 (초점 · 포인터를 잃지 않게)
  const order = useRef<string[]>([])
  if (!held && !lift) order.current = readingOrder(grid)

  const where = (g: Grid, id: string) => `${titleOf(id)} — ${g[id][1] + 1}째 줄 ${g[id][0] + 1}째 칸, 폭 ${g[id][2]} 높이 ${g[id][3]}`
  // 바란 크기가 한계를 넘었을 때의 글. 넘지 않았으면 빈 글
  const limit = (id: string, w: number, h: number) => {
    const min = minOf(id)
    const c = id === MEMO_ID ? undefined : card(id)
    if (c && isReceived(c.go) && w < min.w) return `더 좁아지지 않는다 — 받은 링크는 갈 곳이 늘 보이도록 폭 ${min.w}까지`
    if (w < min.w || h < min.h) return `더 작아지지 않는다 — ${CARD_SHAPES[c ? shapeOf(c) : 'memo'].name} 카드의 최소는 폭 ${min.w} · 높이 ${min.h}`
    return w > cols || h > maxHIn(cols) ? `더 커지지 않는다 — 폭 ${cols} · 높이 ${maxHIn(cols)}까지` : ''
  }

  useLayoutEffect(() => {
    const el = board.current
    if (!el) return
    const read = () => setNarrow(el.clientWidth < ONE_COLUMN_BELOW)
    read()
    const watch = new ResizeObserver(read)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  useEffect(() => {
    const to = want.current.map((sel) => root.current?.querySelector<HTMLElement>(sel)).find((el) => el)
    if (!to) return // 아직 안 그려졌다 (답을 기다린다)
    quiet.current = true
    to.focus()
    quiet.current = false
    want.current = []
  })
  // 든 채(끄는 채)로 손잡이가 사라지면 — 창이 좁아졌다 · 갈무리 보기를 켰다 — 보이던 그 자리에 놓는다
  useLayoutEffect(() => {
    if (editing || !session) return
    const d = drag.current
    if (d) release(d)
    if (live && !same(live, session.work.grid)) edit.commit({ ...session.work, grid: live })
    if (live) setLive(null)
    if (lift) setLift(null)
    if ((d || lift) && !covered) focusOn('[data-finish]')
  }, [editing])
  useEffect(() => {
    if (!covered) return
    setSay('') // 카드 이름이 든 글이 갈무리에 남지 않게 (HC33 · V2)
    setCheck(null)
    setDialog(null)
    photos.clear()
  }, [covered])
  useEffect(() => photos.forgive(), [view])
  useEffect(() => () => [stepTimer.current, tipTimer.current].forEach((t) => window.clearTimeout(t)), [])
  useEffect(() => {
    if (!tip) return
    const esc = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && setTip(null)
    const away = (e: globalThis.PointerEvent) => !(e.target as Element).closest('[data-shape=shortcut], .home-tip') && setTip(null)
    window.addEventListener('keydown', esc)
    window.addEventListener('pointerdown', away)
    return () => {
      window.removeEventListener('keydown', esc)
      window.removeEventListener('pointerdown', away)
    }
  }, [tip])
  useEffect(() => {
    if (!held) return
    const esc = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && abort()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  })
  const dropped = useRef(discards)
  useEffect(() => {
    if (dropped.current === discards) return
    dropped.current = discards
    edit.cancel()
    clear()
  })
  const dirty = !!session && opsOf(session.start, session.work).length > 0
  useEffect(() => onDirty(dirty), [dirty, onDirty])
  useEffect(() => () => onDirty(false), [onDirty])

  const wait = busy || check || asked ? 'busy' : session ? 'edit' : null
  useLayoutEffect(() => onWait?.(wait), [wait, onWait])
  // 밖에서 바뀐 홈: 읽던 자리와 초점을 그대로 두고, 머리의 알리는 자리에 한 줄. 이름을 넣지 않고, 갈무리 보기에서는 쓰지 않는다 (HL10)
  const last = useRef<{ news: typeof news; ids: string[] }>({ news, ids: [] })
  const spotNow = useRef<ReturnType<typeof readingSpot> | null>(null)
  if (news !== last.current.news && root.current) spotNow.current = readingSpot(root.current) // 갈아 끼우기 바로 앞의 화면
  useLayoutEffect(() => {
    const { news: before, ids } = last.current
    last.current = { news, ids: sections.map((s) => s.id) }
    if (before === news || !news) return
    if (spotNow.current && root.current) holdSpot(root.current, spotNow.current)
    if (spotNow.current?.focused && !spotNow.current.focused.isConnected) focusOn(...(spotNow.current.card ? [`[data-open="${spotNow.current.card}"]`] : []), '.home-say')
    spotNow.current = null
    const more = sections.filter((s) => !ids.includes(s.id)).length
    if (!covered && news.say) setSay(more ? `${words.to} 카드 ${more}개가 새로 왔다` : `${words.is} 바뀌었다`)
  })

  const cellGap = () => parseFloat(getComputedStyle(board.current!).columnGap) || 0
  const cellPx = (): [number, number] => {
    const style = getComputedStyle(board.current!)
    const gap = parseFloat(style.columnGap)
    return [(board.current!.clientWidth + gap) / cols, parseFloat(style.gridAutoRows) + gap]
  }
  const flash = (id: string) => {
    setStepped(id)
    window.clearTimeout(stepTimer.current)
    stepTimer.current = window.setTimeout(() => setStepped(null), STEP_SHOW)
  }
  // 손댄 것 하나를 쌓는다 (한 걸음 되돌리기의 한 걸음)
  const commit = (next: Work, top?: string) => {
    snap(top)
    edit.commit(next)
    setLive(null)
  }
  const settle = (to: Grid, id: string, stop = '') => {
    const moved = !same(work!.grid, to)
    if (moved) commit({ ...work!, grid: to }, id)
    else {
      snap(id)
      setLive(null)
    }
    setLift(null)
    if (stop || moved) setSay([stop, moved ? `놓음: ${where(to, id)}` : ''].filter(Boolean).join(' · '))
  }

  // ── 끌기 · 크기 ── 칸 단위로 붙는다. 시작할 때의 배치에서 늘 다시 계산한다 (지나간 자리가 쌓이지 않게)
  const down = (e: PointerEvent<HTMLElement>, id: string, mode: Drag['mode']) => {
    if (e.button !== 0 || !board.current || busy) return
    setPicked(id)
    setCell(null)
    if (id === MEMO_ID && mode === 'move') return
    const el = e.currentTarget.closest<HTMLElement>('[data-card]')!
    drag.current = { id, mode, x: e.pageX, y: e.pageY, from: work!.grid, cell: cellPx(), el, size: [0, 0], room: [0, 0, 0], on: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const over = (e: PointerEvent, d: Drag): { next: Grid; stop: string } => {
    const [x, y, w, h] = d.from[d.id]
    const dx = Math.round((e.pageX - d.x) / d.cell[0])
    const dy = Math.round((e.pageY - d.y) / d.cell[1])
    if (d.mode === 'size') return { next: place(d.from, d.id, [x, y, Math.min(w + dx, cols - x), h + dy], minOf, cols), stop: limit(d.id, w + dx, h + dy) }
    const wish: Box = [Math.max(0, Math.min(x + dx, cols - w)), Math.max(0, y + dy), w, h]
    return { next: place(d.from, d.id, wish, minOf, cols), stop: d.from[MEMO_ID] && hit(wish, d.from[MEMO_ID]) ? '메모 자리에는 놓이지 않는다 — 표시된 자리에 놓인다' : '' }
  }
  const move = (e: PointerEvent) => {
    const d = drag.current
    if (!d) return
    if (!d.on) {
      if (Math.hypot(e.pageX - d.x, e.pageY - d.y) < DRAG_FROM) return
      d.on = true
      // 아직 미끄러지는 카드를 잡았으면 보이는 자리에서 잇는다
      const shown = d.el.getBoundingClientRect()
      snap(d.id)
      for (const a of d.el.getAnimations()) a.cancel()
      const rest = d.el.getBoundingClientRect()
      d.x -= shown.left - rest.left
      d.y -= shown.top - rest.top
      d.size = [rest.width, rest.height]
      d.room = roomIn(rest, board.current!.getBoundingClientRect())
      setHeld({ id: d.id, mode: d.mode, box: d.from[d.id] })
    }
    const [dx, dy] = [e.pageX - d.x, e.pageY - d.y]
    // 카드는 손끝을 따라(React 밖에서 바로), 칸은 계산이 바뀔 때만. 보이는 자리는 판 안에서 멈춘다 — 밖으로 나가면 문서에 가로 굴림이 생긴다
    if (d.mode === 'move') d.el.style.transform = `translate(${keepIn(d.room, dx, dy).map((n) => `${n}px`).join(', ')})`
    else {
      const min = minOf(d.id)
      const gap = d.cell[0] * cols - board.current!.clientWidth
      const px = (n: number, axis: 0 | 1) => n * d.cell[axis] - gap
      d.el.style.width = `${Math.max(px(min.w, 0), Math.min(d.size[0] + dx, px(cols - d.from[d.id][0], 0)))}px`
      d.el.style.height = `${Math.max(px(min.h, 1), Math.min(d.size[1] + dy, px(maxHIn(cols), 1)))}px`
    }
    const to = over(e, d)
    if (!same(to.next, grid)) {
      snap(d.id)
      setLive(to.next)
    }
    setSay(to.stop)
  }
  const release = (d: Drag) => {
    if (d.on) snap(d.id) // 손끝의 자리를 재고 나서 놓는다
    drag.current = null
    d.el.style.transform = d.el.style.width = d.el.style.height = ''
    setHeld(null)
  }
  const drop = (e: PointerEvent) => {
    const d = drag.current
    if (!d) return
    const to = over(e, d)
    release(d)
    if (!d.on) return
    onCard(d.id)
    settle(to.next, d.id, to.stop)
  }
  const abort = () => {
    const d = drag.current
    if (!d) return
    release(d)
    setLive(null)
    if (d.on) setSay('그만두었다 — 끌기 전 자리로')
  }

  // ── 한 걸음 ── 단추와 키보드가 같이 부른다. 못 움직이면 까닭 글
  const step = (id: string, d: readonly [number, number, number, number]) => {
    const next = nudge(grid, id, d, minOf, cols)
    const why = d[2] || d[3] ? limit(id, grid[id][2] + d[2], grid[id][3] + d[3]) : id === MEMO_ID ? '메모는 왼쪽 맨 위에 고정 — 크기만 바꾼다' : ''
    return { next, stop: same(grid, next) ? why || '더 갈 수 없다' : '' }
  }
  const key = (e: KeyboardEvent, id: string) => {
    if (busy) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (e.repeat) return // 누르고 있는 것은 한 번으로
      if (!lift) {
        setPicked(id)
        setLift(id)
        setCell(null)
        setSay(`들었다: ${titleOf(id)}. 화살표로 옮기고 Shift와 화살표로 크기, Enter로 놓기, Esc로 그만두기`)
      } else {
        onCard(id)
        settle(grid, id)
      }
    } else if (lift && e.key === 'Escape') {
      snap(id)
      setLive(null)
      setLift(null)
      onCard(id)
      setSay('그만두었다 — 들기 전 자리로')
    } else if (lift && KEYS[e.key]) {
      e.preventDefault()
      const [dx, dy] = KEYS[e.key]
      const { next, stop } = step(id, e.shiftKey ? [0, 0, dx, dy] : [dx, dy, 0, 0])
      if (!stop) {
        snap(id)
        setLive(next)
      }
      setSay(stop || where(next, id))
    }
  }
  const target = editing && picked && grid[picked] ? picked : null
  const press = (id: string, d: readonly [number, number, number, number]) => {
    if (busy) return
    const { next, stop } = step(id, d)
    settle(next, id, stop)
    flash(id)
  }
  // 고름 풀기: Esc나 카드 밖 누르기. 먼저 듣는다(capture) — 든 카드의 Esc는 놓기이고, 다른 카드를 누르면 그 카드가 이어서 골라진다
  const menuOpen = !!target && !held && !lift
  useEffect(() => {
    if (!menuOpen) return
    const esc = (e: globalThis.KeyboardEvent) => {
      const on = e.target as Element
      if (e.key !== 'Escape' || on.closest?.('dialog')) return
      if (on.closest?.('[data-menu]')) onCard(target)
      setPicked(null)
    }
    const away = (e: globalThis.PointerEvent) => {
      const on = e.target as Element
      if (on === document.documentElement || on.closest('[data-menu], dialog')) return // 스크롤 막대 · 메뉴 · 창
      if (on.closest<HTMLElement>('[data-card]')?.dataset.card !== target) setPicked(null)
    }
    window.addEventListener('keydown', esc, true)
    window.addEventListener('pointerdown', away, true)
    return () => {
      window.removeEventListener('keydown', esc, true)
      window.removeEventListener('pointerdown', away, true)
    }
  }, [menuOpen, target])

  // ── 더하기 · 고치기 · 빼기 ──
  const rows = Math.max(rowsOf(held && drag.current ? drag.current.from : grid, grid) + (editing ? 1 : 0), blank && editing ? BLANK_ROWS : 0) // 고치는 내내 한 줄 더: 맨 아래에도 놓을 수 있다
  // 빈 칸에 올리면 [+]. 칸마다 단추를 두지 않고 한 개가 따라다닌다 → Tab이 빈 칸마다 멈추지 않는다
  const hover = (e: PointerEvent) => {
    if (!editing || busy || drag.current || lift || dialog || e.pointerType === 'touch') return
    const box = board.current!.getBoundingClientRect()
    const [w, h] = cellPx()
    const [x, y] = [Math.floor((e.clientX - box.left) / w), Math.floor((e.clientY - box.top) / h)]
    const next = (e.target as Element).closest('[data-menu]') || x < 0 || y < 0 || x >= cols || y >= rows || taken(grid, x, y) ? null : ([x, y] as const)
    if (next?.[0] !== cell?.[0] || next?.[1] !== cell?.[1]) setCell(next)
  }
  const draftKey = dialog?.mode === 'fix' ? dialog.id! : ''
  const setDraft = (d: Draft | null) => setDrafts(({ [draftKey]: _, ...rest }) => (d ? { ...rest, [draftKey]: d } : rest))
  const seenNow: Seen = { ...(dialog?.mode === 'fix' ? work?.edited[dialog.id!]?.seen : undefined), ...seens[draftKey] }
  const addSeen = (key: string, drawn: DrawnPicture) => setSeens((all) => ({ ...all, [draftKey]: Object.fromEntries([...Object.entries(all[draftKey] ?? {}).filter(([k]) => k !== key), [key, drawn] as const].slice(-SEEN_KEEP)) }))
  const openAdd = (at: readonly [number, number] | null, opener: HTMLElement) => {
    if (busy) return
    setDialog({ mode: 'add', id: null, at, px: cellPx(), gap: cellGap(), opener })
    setSay('')
  }
  const openFix = (id: string, opener: HTMLElement) => {
    if (busy) return
    const c = card(id)
    const raw = rawFor(session!.start, work!, id)
    if (c?.check?.state === 'waiting') return setSay('확인을 기다리는 카드다 — 위의 "확인할 카드"에서 먼저 답한다')
    if (c?.problems || !raw) return setSay('이 카드는 글이 틀려 화면에서 열지 못한다 — 파일에서 고친다')
    setDialog({ mode: 'fix', id, at: null, px: cellPx(), gap: cellGap(), opener })
    setSay('')
  }
  const closeDialog = () => {
    const d = dialog
    setDialog(null)
    d?.opener.focus()
    if (!d || !drafts[draftKey]) return
    setSay(d.mode === 'add' ? '쓰던 카드는 남겨 두었다 — 카드 더하기를 다시 누르면 이어진다' : '고치던 것은 남겨 두었다 — 같은 카드를 다시 고치면 이어진다')
  }
  // 창 속의 카드가 홈에 설 때의 크기
  const pxOf = (box: Box): [number, number] => {
    const { px: [w, h], gap } = dialog ?? { px: [0, 0], gap: 0 } // 창을 연 때의 것 → 그 뒤에 화면이 좁아져도 카드의 크기는 그대로다
    return [box[2] * w - gap, box[3] * h - gap]
  }
  const spot = (c: HomeCard) =>
    dialog?.mode === 'fix' && dialog.id ? fixedSpot(c, dialog.id) : spotFor(grid, c.id, c, dialog?.at ?? null, minOf, cols)
  // 있는 카드는 제자리에서. 꼴이 바뀌어 최소가 커졌을 때만 자란다
  const fixedSpot = (c: HomeCard, id: string) => {
    const next = place(grid, id, grid[id], (k) => (k === id ? spanIn(minOfCard(c), cols) : minOf(k)), cols)
    return { box: next[id], how: 'first' as const, grid: next, moved: 0 }
  }
  // 홈에 놓는다: 새로 만든 것과 감췄던 것이 같은 길
  const landed = (c: HomeCard, s: ReturnType<typeof spotFor>, at: readonly [number, number] | null) => {
    const [x, y, w, h] = s.box
    const why = [spotWord(c, s, cols), at && y < at[1] ? '위로 붙음' : ''].filter(Boolean).join(' · ')
    setPicked(c.id)
    setCell(null)
    flash(c.id)
    onCard(c.id)
    setSay(`놓음: ${c.title} — ${y + 1}째 줄 ${x + 1}째 칸, 폭 ${w} 높이 ${h}${why && ` (${why})`}`)
  }
  const submit = (raw: RawCard) => {
    const before = dialog!.mode === 'fix' ? rawFor(session!.start, work!, dialog!.id!) : undefined
    const clean = raw.title === before?.title ? raw : { ...raw, title: raw.title.normalize('NFC').trim() }
    if (dialog!.mode === 'add') {
      const made = { ...clean, id: newCardId(raw.source as HomeSection['source'], [...session!.start.read.ids, ...Object.keys(work!.edited), ...session!.past.flatMap((p) => Object.keys(p.edited))]) }
      const c = toCard(made, seenNow)
      const s = spotFor(grid, c.id, c, dialog!.at, minOf, cols)
      commit(withEdited(session!.start, work!, { raw: made, card: c, seen: seenNow }, s.grid))
      landed(c, s, dialog!.at)
    } else if (sameRaw(clean, before) && (!work!.edited[clean.id] || sameRaw(shownFor(clean, seenNow), shownFor(clean, work!.edited[clean.id].seen)))) {
      onCard(clean.id)
      setSay('바뀐 것이 없다')
    } else {
      const c = toCard(clean, seenNow)
      commit(withEdited(session!.start, work!, { raw: clean, card: c, seen: seenNow }, fixedSpot(c, c.id).grid)) // 글은 같아도 그림 파일이 바뀌어 다시 본 것이면 그 지문을 싣는다
      onCard(c.id)
      setSay(`고침: ${c.title}`)
    }
    setDraft(null)
    setSeens(({ [draftKey]: _, ...rest }) => rest)
    setDialog(null)
  }
  const toBase = () => {
    const id = dialog!.id!
    const c = session!.start.read.base.find((b) => b.id === id)!
    commit(withRemoved(session!.start, work!, id, fixedSpot(c, id).grid))
    setDraft(null)
    setDialog(null)
    onCard(id)
    setSay(`기본 카드로 되돌림: ${c.title}`)
  }
  const isMine = (id: string) => !inBase(session!.start, id)
  const remove = (id: string) => {
    if (busy || dialog) return // 창이 닫히는 사이에 누른 것 — 그 창이 아직 이 카드를 그린다
    const { start, work: w } = session!
    if (!inBase(start, id) && !rawIn(start, id) && !w.edited[id]) return setSay('이름표(id)가 틀린 카드라 화면에서 지우지 못한다 — 파일에서 고친다')
    const next = without(grid, id, minOf, cols)
    const title = titleOf(id)
    commit(isMine(id) ? withRemoved(start, w, id, next) : withHidden(w, id, next))
    setPicked(null)
    setStepped(null)
    focusOn('[data-step-back]') // 누른 단추가 메뉴와 함께 사라진다 → 되돌리는 단추로
    setSay(isMine(id) ? `지움: ${title} — 한 걸음 되돌리기로 돌아온다` : `감춤: ${title} — 한 걸음 되돌리기나 "카드 더하기"로 돌아온다`)
  }
  // 감춘 카드를 다시 놓는다 (카드 더하기 창에서). 쓰다 만 새 카드는 남는다
  const putBack = (id: string) => {
    const c = edit.card(id)
    if (!c || busy) return
    const at = dialog!.at
    const s = spotFor(grid, id, c, at, minOf, cols)
    commit(withShown(work!, id, s.grid))
    setDialog(null)
    landed(c, s, at)
  }

  // ── 고치기 켜고 끄기 ──
  const clear = () => {
    setPicked(null)
    setCell(null)
    setDrafts({})
    setSeens({})
    setLive(null)
    setLift(null)
    setDialog(null)
    setQuitting(false)
  }
  const begin = async () => {
    if (busy || !ready || covered || narrow || sample) return // 까닭은 곁에 글로 있다
    setSay('읽는 중…')
    const ok = await edit.begin(async () => {
      const wants = tableChoices(persona, pages).some((t) => t.table === 'portal.keywords')
      const [l, k] = await Promise.all([getLinks().catch(() => null), wants ? getKeywords().catch(() => null) : []])
      setLinks(l)
      myPages.reload()
      setKeywords(k)
    })
    setSay('')
    focusOn(ok ? (blank ? '[data-add]' : '[data-finish]') : '[data-begin]')
  }
  // 막 만든 페이지는 고치기를 켠 채로 연다. 좁은 창 · 갈무리 보기에서는 고치지 않으므로 그냥 연다
  const opening = useRef(!!free?.start)
  useEffect(() => {
    if (!opening.current || !ready) return
    opening.current = false
    if (board.current!.clientWidth >= ONE_COLUMN_BELOW) void begin()
  })
  const leave = (text: string) => {
    clear()
    setSay(text)
    focusOn('[data-begin]')
  }
  const finish = async () => {
    if (busy) return
    setQuitting(false)
    setSay('저장하는 중…')
    const text = await edit.finish()
    if (text) leave(text)
    else setSay('')
  }
  const cancel = () => {
    if (busy) return
    if (dirty && !quitting) {
      focusOn('[data-stay]')
      return setQuitting(true)
    }
    edit.cancel()
    leave('그만두었다 — 저장하지 않았다')
  }
  const stepBack = () => {
    if (busy || !session!.past.length) return
    snap()
    edit.stepBack()
    setSay('한 걸음 되돌림')
  }

  // 누른 단추가 사라지는 일들 — 초점이 본문으로 떨어지지 않게 이어질 곳을 정해 둔다
  const readAgain = async () => {
    const text = await edit.readAgain()
    setSay(text ?? '')
    focusOn(...(text === null ? ['[data-read-again]'] : []), '[data-finish]', '[data-begin]')
  }
  const undoSave = async () => {
    const text = await edit.undoSave()
    setSay(text ?? '')
    focusOn(...(text === null ? ['[data-read-again]'] : []), '[data-begin]')
  }
  const removeOver = async (id: string) => {
    setSay((await edit.removeOver(id)) ?? '')
    focusOn('[data-remove-over]', '[data-begin]')
  }
  // 넘친 파일의 카드 이름은 검사를 지나지 않은 날것이다 (V4)
  const overName = (c: RawCard) => (typeof c.title === 'string' && c.title.trim() ? visible(c.title.slice(0, CARD_TEXT_MAX.title)) : c.id)

  // ── 확인할 카드 ──
  const itemsOf = (v: HomeView): CheckItem[] => [
    ...sectionsOf(v).map(paged).flatMap((s): CheckItem[] => (markOf(s.check) ? [{ kind: 'card', id: s.id, title: covered ? '내 카드' : s.title, card: s }] : [])),
    ...(v.hiddenCards ?? []).filter((h) => h.waiting).map((h): CheckItem => ({ kind: 'hidden', id: h.id, title: covered ? '감춘 카드' : h.title, ...(h.check ? { check: h.check } : {}), ...(h.pendingDress && { look: h.look, pendingDress: h.pendingDress }) })),
    ...(v.gone ?? []).map((g): CheckItem => ({ kind: 'gone', id: g.id, title: covered ? '없어진 카드' : g.title })),
  ]
  const items = itemsOf(view)
  const itemMark = (i: CheckItem) => (i.kind === 'card' ? markOf(i.card.check)!.text : i.kind === 'hidden' ? '감춘 것이 풀림' : '없어짐')
  const openCheck = async (item: CheckItem, opener: HTMLElement) => {
    if (covered || busy) return
    setCheckError('')
    await showCheck({ item, seen: seenOf(view), opener })
  }
  const showCheck = async (next: { item: CheckItem; seen: string; opener: HTMLElement }) => {
    setCheck(next)
    // 기본 카드는 홈의 답에 없다 — 견줄 때만 읽는다
    if (next.item.kind !== 'card' || !next.item.card.check?.baseChanged) return
    const base = await edit.baseOf(next.item.id)
    setCheck((c) => (c?.item === next.item ? { ...c, base } : c))
  }
  const closeCheck = () => {
    check?.opener.focus()
    setCheck(null)
  }
  const answer = async (a: Answer) => {
    const { item, seen, opener } = check!
    const done = await edit.answer(a, item.id, seen, item.kind === 'gone' ? [] : shownPictures((item.kind === 'card' ? item.card : item).pendingDress ?? {}))
    if (!done) return
    if (!done.ok) {
      const why = done.reasons.join(' · ')
      if (!done.fresh) return setCheckError(why)
      // 창의 글을 새로 읽은 것으로 바꾸고 다시 묻는다. 본 적 없는 글을 받아들이지 않게 지문도 그때 함께 바꾼다 (V1)
      const now = itemsOf(done.fresh).find((i) => i.kind === item.kind && i.id === item.id)
      if (!now) {
        setCheck(null)
        focusOn('[data-check]', '[data-begin]', '[data-finish]')
        return setSay(`${item.title}: 그사이 파일이 바뀌어 확인할 것이 없다`)
      }
      setCheckError(sameRaw(now, item) ? (seenOf(done.fresh) === seen ? why : '그사이 파일이 바뀌었다. 이 카드의 내용은 그대로다 — 다시 누르면 답한다') : '그사이 내용이 바뀌었다. 아래는 새로 읽은 것이다 — 다시 보고 답한다')
      return void showCheck({ item: now, seen: seenOf(done.fresh), opener })
    }
    setCheck(null)
    focusOn('[data-check]', '[data-begin]', '[data-finish]')
    setSay(`${item.title}: ${{ accept: '받아들였다', revert: item.kind === 'card' && isDrawnNew(item.card) ? '지웠다' : '앞 모습으로 두었다', seen: '봤다 — 표시를 지웠다' }[a]}`)
  }

  // ── 말풍선 ── 바로가기의 이름 · 갈 곳 · 표시 (title 속성은 쓰지 않는다 — 새 9-10 정할 것 3)
  const showTip = (id: string) => {
    window.clearTimeout(tipTimer.current)
    setTip(id)
  }
  const hideTip = () => {
    window.clearTimeout(tipTimer.current)
    tipTimer.current = window.setTimeout(() => setTip(null), TIP_GAP)
  }

  const moving = editing ? (held?.id ?? lift ?? (stepped && grid[stepped] ? stepped : null)) : null
  const tipCard = tip && !target && !moving && !dialog && !narrow && !focus && grid[tip] ? card(tip) : undefined
  const tipEnd = ([x]: Box) => baseRows(x, cols) > 7 // 오른쪽 끝의 넉 칸(기준 칸)
  const hidden = open ? hiddenIn(session.start, work!) : []

  // 구분 제목 뒤(읽는 차례)의 카드는 한 단계 아래의 제목이다 — 화면의 이름 h2 · 메모와 앞의 카드 h3 · 구분 제목 h3 · 그 뒤의 카드 h4
  const firstHeading = order.current.findIndex((id) => { const c = id === MEMO_ID || !grid[id] ? undefined : card(id); return !!c && shapeOf(c) === 'heading' })
  const openHead = (c: HomeCard, icon: boolean, inside: ReactNode) => {
    const isShortcut = shapeOf(c) === 'shortcut'
    const props = isShortcut
      ? {
          className: 'home-card__head',
          'data-open': c.id,
          'aria-label': spoken(c, screenName),
          ...tipProps(c.id),
          onBlur: hideTip,
          onPointerDown: (e: PointerEvent) => {
            touched.current = e.pointerType === 'touch'
          },
          // 손가락에는 올리기가 없다: 첫 두드림은 이름과 갈 곳, 둘째가 연다
          onClick: (e: { preventDefault: () => void }) => {
            if (icon && touched.current && tip !== c.id) {
              e.preventDefault()
              showTip(c.id)
            }
          },
        }
      : { className: 'home-card__head', 'data-open': c.id }
    if (!isShortcut) {
      const head = c.activity !== undefined && !c.problems ? <Link to={hrefOf(c.activity, c.source.of)} {...props}>{inside}</Link> : <div className="home-card__head">{inside}</div>
      const H = shapeOf(c) !== 'heading' && firstHeading >= 0 && order.current.indexOf(c.id) > firstHeading ? 'h4' : 'h3'
      return <H className="home-card__h">{head}</H>
    }
    const { go } = c
    // 누를 때만 연다 — 미리 읽기 · 파비콘이 없다. 주소는 서버가 다시 판정한 것만 (security-home-cards.md HC27 ~ HC32)
    if (go?.kind === 'screen') return <Link to={hrefOf(go.to)} {...props}>{inside}</Link>
    if (go?.kind === 'web' || go?.kind === 'app')
      return (
        <a href={go.href} rel="noopener noreferrer" {...(go.kind === 'web' ? { target: '_blank' } : {})} {...props}>
          {inside}
        </a>
      )
    return (
      <button type="button" {...props} data-dead aria-disabled>
        {inside}
      </button>
    )
  }
  const tipProps = (id: string) =>
    narrow
      ? {}
      : {
          onPointerEnter: (e: PointerEvent) => e.pointerType !== 'touch' && showTip(id),
          onPointerLeave: (e: PointerEvent) => e.pointerType !== 'touch' && hideTip(),
          onFocus: (e: FocusEvent<HTMLElement>) => e.currentTarget.matches(':focus-visible') && showTip(id),
        }
  const handleProps = (id: string) => ({
    type: 'button' as const,
    'data-handle': id,
    'aria-pressed': lift === id,
    onPointerDown: (e: PointerEvent<HTMLElement>) => down(e, id, 'move'),
    onPointerMove: move,
    onPointerUp: drop,
    onPointerCancel: abort,
    onKeyDown: (e: KeyboardEvent) => key(e, id),
    // 고치는 동안 카드를 두 번 누르면 곧장 카드 고치기. 메모는 메뉴처럼 열지 않는다
    onDoubleClick: (e: MouseEvent<HTMLElement>) => {
      if (id !== MEMO_ID) openFix(id, e.currentTarget)
    },
    onFocus: () => {
      if (!quiet.current) setPicked(id)
    },
    onBlur: () => {
      hideTip()
      if (lift === id) settle(grid, id)
    },
  })
  const goes = (c: HomeCard) => !editing && !c.problems && (shapeOf(c) === 'shortcut' ? !!c.go && c.go.kind !== 'none' : c.activity !== undefined)
  // 카드의 속. 표에서 읽는 카드만 줄을 기다린다
  const face = (c: HomeCard, box: Box, icon: boolean, head: (inside: ReactNode) => ReactNode) => {
    // 제 자료를 읽는 카드 (내 차례 · 내 로컬 서비스): 그 묶음이 준 것으로. 받지 못한 꼴은 아래의 안내 카드
    const Own = c.problems ? undefined : ownCards.find((p) => p.shape === shapeOf(c))?.Card
    const h = baseRows(box[3], cols)
    if (Own) return <Own c={c} h={h} screenName={screenName} goes={goes(c)} to={c.activity === undefined ? undefined : hrefOf(c.activity)} still={open} sample={sample} head={head} />
    const show = (state?: HomeRowsState) => <CardFace c={c} h={h} icon={icon} state={state} sample={sample} lens={c.source.kind === 'table' && !c.problems && !sample && homeLensOf(persona, c.source.table) ? `${personaName}에게 보이는 것만` : undefined} screenName={screenName} goes={goes(c)} still={open || sample} head={head} />
    return c.source.kind === 'table' && !c.problems ? renderRows(c, shapeOf(c) === 'table' ? tableRowsFit(h, hasStrip(c)) : rowsFit(h, isTall(c), hasStrip(c), isLinks(c)), show) : show()
  }
  const corner = (id: string) => (
    <span className="home-size" aria-hidden="true" data-size={id} onPointerDown={(e) => down(e, id, 'size')} onPointerMove={move} onPointerUp={drop} onPointerCancel={abort}>
      <svg viewBox="0 0 16 16"><path d="M14 4 4 14M14 8.5 8.5 14M14 13l-1 1" /></svg>
    </span>
  )
  // 카드 바로 뒤에 그린다 → 손잡이 다음 Tab이 메뉴다
  const menuOf = (id: string, named = false) =>
    menuOpen && target === id && !focus && (
      <CardMenu name={titleOf(id)} named={named} fixed={id === MEMO_ID} mine={id !== MEMO_ID && isMine(id)} busy={busy} box={grid[id]} cols={cols} cell={cellPx} bar={bar} onStep={(d) => press(id, d)} onFix={(opener) => openFix(id, opener)} onRemove={() => remove(id)} />
    )
  const spanOf = (id: string) => {
    const [x, y, w, h] = held?.id === id ? held.box : grid[id]
    return narrow ? { gridRow: `span ${h}` } : { gridColumn: `${x + 1} / span ${w}`, gridRow: `${y + 1} / span ${h}` }
  }
  const stateAttrs = (id: string) => ({
    'data-card': id,
    'data-editing': editing || undefined,
    'data-picked': (editing && picked === id) || undefined,
    'data-lift': lift === id || undefined,
    'data-held': held?.id === id ? held.mode : undefined,
    style: spanOf(id),
  })
  const rest = { 'data-focus-rest': true, inert: focus }
  const viewTools = () => (
    <>
      {actions}
      <Button label="고치기" data-begin disabled={narrow || covered || busy || !ready} onClick={() => void begin()} />
      {edit.canUndoSave && !covered && (
        <Button label="마지막 저장 되돌리기" data-undo-save disabled={busy} onClick={() => void undoSave()} />
      )}
    </>
  )
  const editTools = () => (
    <>
      <Button label="끝내기" kind="primary" size="lg" data-finish disabled={busy} onClick={() => void finish()} />
      {quitting ? (
        <span role="group" aria-label="고친 것을 버릴까" className="home-tools">
          <small>저장하지 않은 것이 있다</small>
          <Button label="버리기" kind="danger" size="lg" data-cancel-sure onClick={cancel} />
          <Button
            label="계속 고치기"
            size="lg"
            data-stay
            onClick={() => {
              setQuitting(false)
              focusOn('[data-cancel]')
            }}
          />
        </span>
      ) : (
        <Button label="그만두기" size="lg" data-cancel disabled={busy} onClick={cancel} />
      )}
      <Button label="한 걸음 되돌리기" size="lg" data-step-back disabled={busy || !session?.past.length} onClick={stepBack} />
      {editing && (
        <Button label="카드 더하기" size="lg" data-add disabled={busy} onClick={(e) => openAdd(null, e.currentTarget)} />
      )}
    </>
  )
  const narrowNote = '좁은 창에서는 한 줄로 보인다 — 배치는 넓은 창에서 고친다'
  const coveredNote = `갈무리 보기에서는 고치지 않는다${session ? ' — 고치던 것은 그대로 있고, 끄면 이어진다' : ''}`
  // 읽는 차례로 입힌다 — 머리의 글이 그림을 뺀 카드를 말하므로 카드를 그리기 전에
  const looks = new Map(order.current.flatMap((id) => {
    const c = id === MEMO_ID || !grid[id] ? undefined : card(id)
    return c ? [[id, worn(c)] as const] : []
  }))
  const heavyNote = heavy.length ? `배경 그림이 무거워 카드 ${heavy.length}장은 색만 보인다: ${heavy.slice(0, 3).map(titleOf).join(', ')}${heavy.length > 3 ? ' …' : ''}` : ''
  const withHeavy = (text: string) => [heavyNote, text].filter(Boolean).join(' · ')
  const hint = narrow ? narrowNote : '카드를 누르면 도구가 곁에 뜬다 · 끝내기를 눌러야 저장된다'
  const note = covered ? coveredNote : withHeavy(open ? hint : narrow ? narrowNote : (pageNote ?? ''))
  const told = covered ? '' : say
  // 볼 때와 고칠 때가 같은 요소다 — 낭독기가 읽는 자리(role="status")가 끝내기 · 그만두기를 지나도 남아, 그때 생긴 글이 읽힌다
  const status = (
    <p role="status" className="home-say" tabIndex={-1}>
      {told}
    </p>
  )

  return (
    <div className="home-board" ref={root} data-framed={framed || undefined} data-busy={busy || undefined}>
      {header && (
        // 까닭(여러 줄 · 단추)은 머리의 아랫줄에 — 고칠 때 머리와 함께 붙어 있어, 아래에서 끝내기를 눌러도 보인다
        <header className="page__head" ref={bar} data-edit={open || undefined} data-narrow={narrow || undefined} {...rest}>
          {header}
          <div className="home-bar">
            {!told && note && <small>{note}</small>}
            {status}
          </div>
          <div className="page__actions home-tools">{open ? editTools() : !sample && viewTools()}</div>
          {!covered && troubleNote()}
          {outsideNote()}
        </header>
      )}
      {children}
      {!header && (
        <div className="home-bar" ref={bar} data-edit={open || undefined} {...rest}>
          {!open && !sample && viewTools()}
          {!open && note && <small>{note}</small>}
          {open && (
            <div className="home-tools">
              {editTools()}
              <small className="home-hint">{note}</small>
            </div>
          )}
          {status}
          {!covered && troubleNote()}
          {outsideNote()}
        </div>
      )}
      {items.length > 0 && (
        <div className="home-tools home-checks" role="group" aria-label="확인할 카드" data-check-bar {...rest}>
          <small>확인할 카드 {items.length}</small>
          {items.map((i) => (
            <Button key={`${i.kind}-${i.id}`} label={`${i.title} ${itemMark(i)}`} size="sm" data-check={i.id} disabled={covered || busy} onClick={(e) => void openCheck(i, e.currentTarget)}>
              <bdi>{i.title}</bdi> <small>{itemMark(i)}</small>
            </Button>
          ))}
        </div>
      )}
      {blank && !covered && (
        <p className="home__off" data-no-cards {...rest}>
          빈 페이지다. {narrow ? '카드는 넓은 창에서 놓는다' : open ? '칸을 누르거나 위의 「카드 더하기」로 첫 카드를 놓는다' : '「고치기」를 누르면 카드를 놓을 수 있다'}
        </p>
      )}
      <div className="home__grid" ref={board} style={cols === GRID_COLS ? undefined : ({ '--home-cols': cols } as CSSProperties)} data-narrow={narrow || undefined} data-moving={moving ? (held?.mode ?? 'step') : undefined} onPointerMove={hover} onPointerLeave={() => !dialog && setCell(null)}>
        {editing && (
          // 카드 · 놓일 자리 · [+]가 선 칸은 숨긴다 (자리는 그대로 — 새 9-9)
          <div className="home-cells" aria-hidden="true" data-rows={rows} style={{ gridRow: `1 / span ${rows}` }}>
            {/* 빈 칸은 그림 한 장이고(persona-home.css), 이것은 그 위를 가리는 자리다 */}
            {[...Object.entries(grid), ...(cell && !held && !lift ? [['+', [cell[0], cell[1], 1, 1]] as const] : [])].map(([id, [x, y, w, h]]) => (
              <i key={id} style={{ gridColumn: `${x + 1} / span ${w}`, gridRow: `${y + 1} / span ${h}` }} />
            ))}
          </div>
        )}
        {moving && (
          <div className="home-target" aria-hidden="true" data-target={moving} style={{ gridColumn: `${grid[moving][0] + 1} / span ${grid[moving][2]}`, gridRow: `${grid[moving][1] + 1} / span ${grid[moving][3]}` }}>
            <span>
              여기 · {grid[moving][2]} × {grid[moving][3]}
            </span>
          </div>
        )}
        {editing && cell && !held && !lift && (
          <button type="button" className="home-plus" tabIndex={-1} data-plus={cell.join()} aria-label={`${cell[1] + 1}째 줄 ${cell[0] + 1}째 칸에 카드 더하기`} style={{ gridColumn: cell[0] + 1, gridRow: cell[1] + 1 }} onClick={(e) => openAdd(cell, e.currentTarget)}>
            +
          </button>
        )}
        {tipCard && (
          // 말풍선도 격자의 칸에 놓인 요소다 (아이콘 바로 아래, 오른쪽 끝에서는 왼쪽으로). 접근 이름이 이미 말하므로 낭독기에는 숨긴다
          <div
            className="home-tip"
            aria-hidden="true"
            data-tip={tipCard.id}
            data-end={tipEnd(grid[tipCard.id]) || undefined}
            style={{ gridRow: grid[tipCard.id][1] + 1, gridColumn: tipEnd(grid[tipCard.id]) ? `1 / ${grid[tipCard.id][0] + grid[tipCard.id][2] + 1}` : `${grid[tipCard.id][0] + 1} / -1` }}
            onPointerEnter={() => window.clearTimeout(tipTimer.current)}
            onPointerLeave={hideTip}
          >
            <strong>{tipCard.title}</strong>
            <span>{placeOf(tipCard.go, screenName)}</span>
            {isReceived(tipCard.go) && <small>받은 링크</small>}
            {markOf(tipCard.check) && <small>{markOf(tipCard.check)!.text}</small>}
          </div>
        )}
        {/* 메모: 늘 맨 앞. 이 칸에는 container-type · transform을 두지 않는다 — 집중 모드에서 메모 카드가 창을 기준으로 선다 */}
        {hasMemo && <div key={MEMO_ID} className="home__memo" {...stateAttrs(MEMO_ID)}>
          <div className="home__memo-in" inert={editing}>
            {memo}
          </div>
          {editing && (
            <>
              <button className="home__memo-handle" aria-label={`${MEMO_TITLE} 크기 바꾸기`} {...handleProps(MEMO_ID)} />
              {corner(MEMO_ID)}
            </>
          )}
          {moving && moving !== MEMO_ID && (
            <div className="home-stop" aria-hidden="true">
              <span>고정 — 놓이지 않는 자리</span>
            </div>
          )}
        </div>}
        {menuOf(MEMO_ID)}
        {order.current.map((id) => {
          const c = id === MEMO_ID || !grid[id] ? undefined : card(id)
          if (!c) return null
          const shape = shapeOf(c)
          const box = held?.id === id ? held.box : grid[id]
          const icon = shape === 'shortcut' && box[2] < wide && !narrow && !c.problems
          const mark = markOf(c.check)
          const look = looks.get(id)
          const { style, ...state } = stateAttrs(id)
          return (
            <Fragment key={id}>
              <Card className="home-card" aria-label={c.title} data-shape={shape} data-source={c.source.kind} data-icon-only={icon || undefined} data-marked={hasStrip(c) ? (mark?.wait ? 'wait' : 'look') : undefined} {...look?.attrs} {...state} style={{ ...style, ...look?.style }} {...rest}>
                {look && <LookFace photo={look.photo} />}
                {face(c, box, icon, (inside) => {
                  if (!editing) return openHead(c, icon, inside)
                  const handle = (
                    <button className="home-card__head" aria-label={`${shape === 'shortcut' ? spoken(c, screenName) : [c.title, mark?.text, lookWhy(c)].filter(Boolean).join(', ')} 옮기기`} {...(shape === 'shortcut' ? tipProps(id) : {})} {...handleProps(id)}>
                      {inside}
                    </button>
                  )
                  return shape === 'heading' ? <h3 className="home-card__h">{handle}</h3> : handle
                })}
                {editing && corner(id)}
              </Card>
              {menuOf(id, shape === 'shortcut')}
            </Fragment>
          )
        })}
      </div>
      {footer && (
        <div className="home-tools" data-foot {...rest}>
          {footer}
        </div>
      )}
      {open && (
        <CardDialog
          key={draftKey}
          open={!!dialog}
          mode={dialog?.mode ?? 'add'}
          draft={drafts[draftKey] ?? (dialog?.mode === 'fix' ? { raw: rawFor(session.start, work!, dialog.id!)! } : null)}
          before={dialog?.mode === 'fix' ? rawFor(session.start, work!, dialog.id!) : undefined}
          onDraft={setDraft}
          hidden={hidden.map((id) => ({ id, title: pageIdOf(card(id)?.source.to) !== null ? titleOf(id) : edit.hiddenTitle(id) }))}
          onShow={putBack}
          onToBase={dialog?.mode === 'fix' && inBase(session.start, dialog.id!) && card(dialog.id!)?.mine ? toBase : undefined}
          words={words}
          persona={persona}
          pages={pages}
          lenders={lenders}
          links={links}
          keywords={keywords}
          keywordTo={keywordTo}
          screens={choosable(screens, hrefOf, hide)}
          myPages={looksLikeSituation(persona) ? [] : myPages.list.filter((p) => p.owner === persona)}
          screenName={screenName}
          cardOf={(raw) => toCard(raw, seenNow)}
          spotOf={spot}
          cols={cols}
          pxOf={pxOf}
          was={dialog?.mode === 'fix' ? wasOf(dialog.id!) : undefined}
          seen={seenNow}
          onSeen={addSeen}
          face={(drawn, box, given) => {
            const c = paged(drawn)
            const icon = shapeOf(c) === 'shortcut' && box[2] < wide
            const [width, height] = pxOf(box)
            const look = given === undefined ? worn(c) : given
            return (
              <div className="home-card home-card--preview" data-preview data-shape={shapeOf(c)} data-icon-only={icon || undefined} {...look?.attrs} style={{ width, height, ...look?.style }}>
                {look && <LookFace photo={look.photo} />}
                {face(c, box, icon, (inside) => (
                  <div className="home-card__head">{inside}</div>
                ))}
              </div>
            )
          }}
          onClose={closeDialog}
          onPlace={submit}
        />
      )}
      <CheckDialog sizeOf={sizeOf} item={covered ? null : (check?.item ?? null)} base={check?.base} error={checkError} busy={busy} screenName={screenName} lenderOf={lenderOf} onAnswer={(a) => void answer(a)} onClose={closeCheck} />
      <Modal
        open={!!asked}
        small
        title={`고치던 ${words.of} 저장하지 않았다`}
        onClose={() => asked?.stay()}
        actions={
          <>
            <Button label="머물기" data-first onClick={() => asked?.stay()} />
            <Button label={asked?.label ?? ''} kind="danger" data-leave onClick={() => asked?.go()} />
          </>
        }
      >
        <p>여기를 떠나면 옮기고 고친 것이 사라진다. 남기려면 머물러서 끝내기를 누른다.</p>
      </Modal>
    </div>
  )

  // 고치는 사이에 화면 밖에서 홈이 바뀌었다. 급한 일이 아니라 status로 읽힌다. 카드를 쥐거나 든 동안에는 머리의 높이를 바꾸지 않는다
  function outsideNote() {
    if (!open) return null
    if (free?.gone)
      return (
        <div role="status" className="home-outside">
          <span>다른 곳에서 이 페이지를 치웠다. 고치던 것은 그대로다</span>
        </div>
      )
    const note = outside && !trouble?.again && !held && !lift
    return (
      <div role="status" className="home-outside">
        {note && (
          <>
            <span>화면 밖에서 {words.is} 바뀌었다</span>
            <Button label="다시 읽기 — 고치던 것은 그대로 둔다" size="lg" data-read-again disabled={busy} onClick={() => void readAgain()} />
          </>
        )}
      </div>
    )
  }

  // 저장 · 읽기가 안 된 까닭 — 바로 그 자리에. 파일이 바뀐 것이면 손댄 것을 지닌 채 다시 읽는 길을 준다
  function troubleNote() {
    if (!trouble) return null
    const named = (m: string) => m.replace(/카드 "([a-z0-9-]+)"/, (all, id: string) => (card(id) ? `"${card(id)!.title}" 카드` : all))
    return (
      <div className="home-trouble" role="alert">
        <ul>
          {trouble.reasons.map((m) => (
            <li key={m}>{named(m)}</li>
          ))}
        </ul>
        {trouble.again && (
          <Button label={`다시 읽기${session ? ' — 고치던 것은 그대로 둔다' : ''}`} size={open ? 'lg' : 'md'} data-read-again disabled={busy} onClick={() => void readAgain()} />
        )}
        {edit.over?.cards.filter(isRaw).map((c) => (
          <Button key={c.id} label={`${overName(c)} 지우기`} kind="danger" size={open ? 'lg' : 'md'} data-remove-over={c.id} disabled={busy} onClick={() => void removeOver(c.id)}>
            <bdi>{overName(c)}</bdi> 지우기
          </Button>
        ))}
      </div>
    )
  }
}
