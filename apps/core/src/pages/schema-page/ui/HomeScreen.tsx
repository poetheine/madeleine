import { goOf, pageIdOf, type KeywordRow } from '@madeleine/db/home'
import type { HomeView } from '@schemas/home-cards'
import { CODE_SCREENS, homeLensOf, SITUATION_GOES } from '@schemas/home-reads'
import type { HomeSection, PageSchema } from '@schemas/page-schema'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { draftKey, useOnlyHere } from '@/entities/memo'
import { getPages, getRows } from '@/entities/page-data'
import { ALL_SITUATIONS, changeSituation, landOn, today as dayOfPc, useSituations } from '@/entities/situation'
import { errorReason, useMock, useTerms } from '@madeleine/foundry/lib'
import { COMMON_SCREENS, commonTo, forgetSituationId, memoTo, moveFrom, personaMark, resolveActivity, useFocusMode, useOwnPersona, useOwnUnread, usePersona, usePersonaNavigate, usePersonas, type PersonaDef } from '@madeleine/foundry/persona'
import { Button, ButtonProvider, CaptureHidden, useLeaveGuard } from '@madeleine/foundry/ui'
import { MemoPad } from '@/widgets/memo-pad'
import type { ScreenChoice } from '@madeleine/foundry/part'
import { Card, fromYmd, PersonaHome, useHomePieces, useToday, type LinkRowView } from '@/widgets/persona-home'
import { hasSample, sampleRows, sampleView } from '../model/sample'
import { useFirstRun } from '../model/useFirstRun'
import { useHomeLive, type Wait } from '../model/useHomeLive'
import { EntranceGoHome, EntranceHead } from './EntranceParts'
import { HomeTableSection } from './HomeTableSection'
import { SampleBar } from './SampleBar'

// 페르소나 홈 화면 (페이지 스키마 home 뷰, docs/plan/plan-persona-home.md 13-3절). 표 섹션은 줄을 읽어 채운다 (단위 2) — 파일 · 바깥 · 표 없는 섹션은 빈 상태 글.
// 메모 자리 = 메모 화면(<앞머리>/memo)과 같은 입력부(widgets/memo-pad) · 같은 쓰다 만 글 · 같은 남긴 메모 (페르소나마다 — plan-memo-list.md 11-2절).
// 집중 모드(docs/spec/spec-entrance-modeling.md 9절)에서는 이 메모 카드만 창의 가운데에 있다 — 펼치고 접어도 같은 칸. 집중 모드로 시작할 때만 칸에 초점을 준다 — 펼친 홈은 읽으러 오는 자리이기도 하다.
// page가 없어도(아직 안 읽음) 메모는 그린다. 페르소나마다 새로 그린다 (key) — 맡지 않는 영역 훅(useOffAreas)이 페르소나에 따라 있거나 없어서

// at = 카드를 저장하는 길 · read = 다시 읽기 (null = 없는 페이지) · start = 고치기를 켠 채로 · gone = 고치는 사이에 치워졌다 · onHold = 고치거나 답을 기다리는 중이라 지금 걷으면 안 된다
export type FreeBoard = { title: string; at: string; read: () => Promise<HomeView | null>; actions?: ReactNode; start?: boolean; gone?: boolean; onHold: (hold: boolean) => void }

type Props = { page?: HomeView; pages?: PageSchema[]; borrowed?: PageSchema[]; drawable?: PageSchema[]; rest?: ReactNode; free?: FreeBoard } // free = 홈이 아니라 자유 페이지의 판이다 (pages/free-page): 메모가 없고, 읽고 쓰는 길이 따로다 · pages = 이 페르소나의 표에 묶인 화면들 · borrowed = 카드에만 빌려 쓰는 공통 화면 (schemas/home-reads.ts) · drawable = 상황의 홈이 페르소나에서 끌어올 수 있는 화면 · rest = page가 없을 때 섹션 자리

const noOffAreas = () => [] as { area: string; label: string }[]

// 펼치기 ↔ 집중 모드. 자리는 CSS가 바로 바꾸고, 카드는 있던 자리에서 새 자리로 밀려 간다 (칸은 같은 요소 — 커서 · 되돌리기 기록 · 한글 조합이 이어진다)
function useFocusMove() {
  const { focus, toggle, peek } = useFocusMode()
  const card = useRef<HTMLElement | null>(null)
  const before = useRef<DOMRect | null>(null)
  const was = useRef(focus)
  useLayoutEffect(() => {
    const el = card.current
    const from = before.current
    before.current = null
    if (was.current === focus) return // 펼친 홈에서 예시를 보고 걷을 때 — 카드는 제자리다
    was.current = focus
    if (el && from) moveFrom(el, from, !focus)
  })
  const from = () => void (before.current = card.current?.getBoundingClientRect() ?? null) // 옮기는 중에 다시 눌렀으면 지금 보이는 자리
  return {
    card,
    onToggle() {
      from()
      toggle()
    },
    onPeek(to: 'start' | 'end') {
      from()
      peek(to)
    },
    // 마우스로 누를 때 칸의 초점을 빼앗지 않는다. 초점이 카드 밖에 있었으면 단추가 받는다
    keepFocus(e: MouseEvent) {
      if (card.current?.contains(document.activeElement)) e.preventDefault()
    },
  }
}

const FIELD = 'home-memo-text'
const HINT = '주소를 붙여 넣거나, 떠오른 것을 적는다'
const TRY_TEXT = 'https://example.com/slow-mornings 주말에 읽기 #읽을거리' // 연습용 주소 — 설명에 쓰라고 비워 둔 이름(example.com)
const HOME_ROWS = 3 // 홈에 보이는 최근 메모 줄. 집중 모드에서는 0 — 생각이 흩어지지 않게 칸만 크게 (#105)

// 막 저장한 링크가 설 카드가 있나 (거름이 있는 카드에는 서지 않을 수 있다)
const showsLinks = (v: HomeView | null | undefined) => !!v?.sections.some((s) => s.source.kind === 'table' && s.source.table === 'portal.links' && s.source.show !== 'count' && !s.source.filter?.length)

type MemoProps = { persona: PersonaDef; page?: HomeView; move: ReturnType<typeof useFocusMove>; first: boolean; onSample?: () => void } // first = 내 것이 하나도 없다 · onSample = 예시 보기
function HomeMemo({ persona, page, move, first: guide, onSample }: MemoProps) {
  const { atHome, focus } = useFocusMode()
  const { card, onToggle, keepFocus } = move
  const { on } = useMock()
  const terms = useTerms()
  const onlyHere = useOnlyHere()
  // 집중 모드로 시작한 홈은 아직 읽지 않았다 → 링크를 저장했을 때 카드가 있는지만 묻는다. null = 모른다
  const [asked, setAsked] = useState<boolean | null>(null)
  const hasCard = page ? showsLinks(page) : asked
  const onLink = (first: boolean) => {
    if (!page) getPages(persona.id).then((r) => setAsked(showsLinks(r.homes?.find((h) => h.route === ''))), () => setAsked(false))
    if (first && focus) onToggle() // 첫 링크는 어디로 갔는지 보여 준다. 그다음부터는 집중을 깨지 않는다 (plan-first-run 정할 것 3)
  }
  const linkLook =
    hasCard === null ? null : !hasCard ? (
      <Link to={commonTo(persona.base, 'links')}>링크 보기</Link>
    ) : focus ? (
      <Button label="홈 보기" onClick={onToggle} data-see-home />
    ) : null
  // 임시 단추. 눌림 = 집중 모드
  const toggle = atHome && (
    <span onMouseDown={keepFocus}>
      <Button label={focus ? '펼치기 (집중 모드)' : '집중 모드'} pressed={focus} onClick={onToggle} data-focus-toggle>
        {focus ? '펼치기' : '집중 모드'}
      </Button>
    </span>
  )

  return (
    <Card ref={card} className="home-memo" aria-labelledby="home-memo-title" data-memo>
      <div className="home-memo__body">
        <EntranceHead />
        {guide && (
          <div className="home-first" data-first-run>
            <h2>다시 보고 싶은 주소를 하나 붙여 넣는다</h2>
            <p>여기저기 흩어진 것을 홈 한곳에서 다시 찾는다. 저장한 것은 이 컴퓨터에만 있다.</p>
          </div>
        )}
        <div className="home-sec__head">
          <h3 id="home-memo-title" className="home-sec__title">
            메모
          </h3>
          <div className="home-sec__source" title={!terms ? undefined : `localStorage ${draftKey(personaMark(persona.id, on))} — 쓰다 만 글은 이 브라우저에만 있다. 남긴 메모는 쓰는 사이트에서 portal.memos로 옮긴다`}>
            {onlyHere ? '이 브라우저에만 저장된다' : '이 컴퓨터에 저장된다'}
          </div>
        </div>
        <div className="home-memo__content">
          {/* 갈무리 보기에서는 입력부를 그리지 않는다 — 글 · 목록 · 개수를 읽지도 쓰지도 않게 (plan-capture-safe 정한 것 8) */}
          {on ? (
            <>
              <CaptureHidden what="메모" />
              <div>{toggle}</div>
            </>
          ) : (
            <MemoPad persona={persona.id} id={FIELD} labelledBy="home-memo-title" placeholder={HINT} starter={guide ? TRY_TEXT : undefined} last={guide && onSample && <Button label="예시로 채운 홈 보기" data-see-sample onClick={onSample} />} autoFocus={focus} recent={{ rows: focus ? 0 : HOME_ROWS, all: memoTo(persona.base) }} rows={guide && !focus ? 2 : 4} end={toggle} onLink={onLink} linkLook={linkLook} />
          )}
          <EntranceGoHome />
        </div>
      </div>
    </Card>
  )
}

const dayLabel = (ymd: string) => fromYmd(ymd).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' })

// 바로가기 · 홈 선언이 메모를 부르는 이름 (schemas/home-reads.ts CODE_SCREENS)
const MEMO = '/memo'

// 바로가기가 열 수 있는 이 앱의 화면 — 서버의 목록(home-bind.ts shortcutScreens)과 같은 것만, 이름은 활동 막대 · 화면 제목에서
// more = 묶음이 준 화면 이름 (작가의 책 목록 · 브런치 — app/parts)
function screensOf(persona: PersonaDef, pages: PageSchema[], more: readonly ScreenChoice[]): ScreenChoice[] {
  const names = new Map<string, string>([
    ...pages.map((p) => [p.route, p.title] as const),
    ...COMMON_SCREENS.flatMap((s) => [[s.path, s.label], [`/${s.path}`, s.label]] as const),
    ...persona.activities.flatMap((a) => (a.to ? [[a.to, a.label] as const] : [])),
    [MEMO, '메모'],
    ['/trash', '휴지통'],
    ...more.map((m) => [m.to, m.label] as const),
  ])
  const own = persona.situation ? SITUATION_GOES : CODE_SCREENS[persona.id] ?? [...persona.activities.flatMap((a) => (a.to && persona.pages ? [a.to] : [])), ...pages.map((p) => p.route)]
  return [...new Set(own)].map((to) => ({ to, label: names.get(to) ?? to }))
}

// 저장된 링크 — 바로가기를 고를 때만 읽는다. 갈 곳은 서버와 같은 판정으로
const getLinks = async (): Promise<LinkRowView[]> =>
  (await getRows('portal.links', { order: ['-updatedAt'] })).map((r) => {
    const go = goOf({ id: r.id, url: String(r.url ?? ''), origin: String(r.origin ?? ''), deletedAt: null })
    const place = go.kind === 'web' ? go.place : go.kind === 'app' ? `앱 · ${go.place}` : ''
    return { id: r.id, name: String(r.label || place || '(이름 없음)'), place, received: r.origin === 'received', go, ...(go.kind === 'none' ? { why: go.why } : {}) }
  })

// 키워드 — "키워드 하나와 그 링크" 카드를 고를 때만 읽는다
const getKeywords = async (persona: string): Promise<KeywordRow[]> => (await getRows('portal.keywords', { order: ['-updatedAt'], lens: homeLensOf(persona, 'portal.keywords') })).map((r) => ({ id: r.id, term: String(r.term ?? ''), deletedAt: null }))

// 상황의 홈 (docs/spec/spec-situations.md 5-1 · 5-3절): 메모 자리가 없고, 마지막 페르소나의 홈으로 나간다
const outTo = (label: string) => {
  const c = label.charCodeAt(label.length - 1) - 0xac00
  return `${label}${c >= 0 && c < 11172 && ![0, 8].includes(c % 28) ? '으로' : '로'}` // 받침이 없거나 ㄹ이면 "로"
}
function LeaveSituation() {
  const own = useOwnPersona()
  const unread = useOwnUnread()
  const go = usePersonaNavigate()
  const out = () => {
    forgetSituationId() // `/`가 이 상황으로 되돌리지 않게
    go('/')
  }
  if (unread) return <Button label="나가기" data-leave-situation onClick={out} />
  return <Button label={`${outTo(own.label)} 나가기`} data-leave-situation onClick={() => go(own.home)} />
}

// 치워 두기: 묻지 않는다. 치운 뒤에는 `모든 상황…`의 그 줄 — 바로 다시 열 수 있는 자리
function PutAway({ id }: { id: string }) {
  const { list, edit, reload } = useSituations()
  const { on } = useMock()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  const situation = list.find((s) => s.id === id)
  const put = async () => {
    if (!situation || busy) return
    setBusy(true)
    setWhy('')
    try {
      const { seen, away } = await changeSituation(situation, 'away', { day: dayOfPc() })
      landOn({ at: 'row', id })
      navigate(ALL_SITUATIONS)
      edit((all) => all.map((s) => (s.id === id ? { ...s, seen, away } : s)))
    } catch (e) {
      setWhy(errorReason(e instanceof Error ? e.message : String(e), on) || '치워 두지 못했다')
      reload()
      setBusy(false)
    }
  }
  return (
    <>
      {why && <small className="error" role="alert">{why}</small>}
      <Button label="치워 두기" data-put-away disabled={busy || !situation} onClick={() => void put()} />
    </>
  )
}

const NONE: PageSchema[] = []
function Home({ page, pages: own = NONE, borrowed = NONE, drawable = NONE, rest, free }: Props) {
  const persona = usePersona()
  const list = usePersonas()
  const pages = useMemo(() => [...own, ...borrowed], [own, borrowed])
  const allPages = useMemo(() => [...pages, ...drawable], [pages, drawable])
  const { focus } = useFocusMode()
  const today = useToday()
  const { pathname } = useLocation()
  const offAreas = (persona.useOffAreas ?? noOffAreas)()
  // 홈의 route는 '' — 지금 주소가 깊이 2의 첫 화면이고, 섹션의 activity는 그 아래 꼬리
  const root = free ? persona.home : pathname.replace(/\/+$/, '')
  // '/'로 시작하면 그 Lens 앞머리 뒤 (홈 선언 · 홈 카드 파일은 앞머리를 모른다 — docs/plan/plan-route-rule.md 10절), 공통 화면이면 앞머리 뒤 (활동 막대와 같은 규칙).
  // 서비스 화면은 활동의 자리(/cns/ceo/company/services — 빈 화면)가 아니라 앞머리 바로 뒤에 있다 (app/parts/services.tsx, 이슈 #151) — 그런 화면은 묶음이 hops로 준다
  const { hops, screens: more } = useHomePieces()
  const homeHref = (activity: string) => (pageIdOf(activity) !== null ? `${persona.base}/${activity}` : Object.hasOwn(hops, activity) ? `${persona.base}${hops[activity]}` : resolveActivity(activity, root, persona.base))
  // 상황의 카드가 끌어온 자료(source.of)는 그 페르소나의 앞머리 아래로 간다
  const lender = (id: string | undefined) => list.find((p) => p.id === id)
  const hrefOf = (activity: string, of?: string) => {
    if (of === undefined) return homeHref(activity)
    const to = lender(of)
    return to ? resolveActivity(activity, to.home, to.base) : root
  }
  // 섹션의 줄을 글로 바꾸는 칸 = 누르면 가는 활동 화면의 페이지 스키마 (같은 표일 때만)
  const pageOf = (s: HomeSection) => (s.source.of ? drawable.filter((p) => p.persona === s.source.of) : pages).find((p) => p.route === s.activity && p.source.table === s.source.table)
  const screens = useMemo(() => screensOf(persona, pages, more), [persona, pages, more])
  // 고치던 홈을 말없이 잃지 않게: 다른 화면으로 · 갈무리 보기 켜기 · 탭 닫기
  const [discards, setDiscards] = useState(0)
  const { mark, asked } = useLeaveGuard(useCallback(() => setDiscards((n) => n + 1), []))
  const onDirty = useCallback((dirty: boolean) => mark('home', dirty), [mark])
  // 예시로 채운 홈: 누구의 것을 보나. 이 화면의 기억에만 있다. 내 것이 생기거나 집중 모드로 접으면 걷힌다. 다 보면 보기 전의 모습(펼침 · 집중 모드)으로
  const [who, setWho] = useState<string | null>(null)
  const { peek } = useFocusMode()
  const { on } = useMock()
  const move = useFocusMove()
  const inSituation = !!persona.situation
  const noMemo = inSituation || !!free
  const first = useFirstRun(!on && !noMemo)
  const sample = who !== null && first && !focus ? who : null
  const { shown, reload, news, onWait, outside } = useHomeLive(page, !sample, free?.read)
  const onHold = free?.onHold
  const hold = useCallback((w: Wait) => (onWait(w), onHold?.(w !== null)), [onWait, onHold])
  useEffect(() => {
    if (who === null || sample !== null) return
    setWho(null)
    if (!focus) peek('keep') // 내 것이 생겼다 — 펼친 채로 내 홈을 잇는다
  }, [who, sample, focus, peek])
  const toField = useRef(false)
  useEffect(() => {
    if (!toField.current || who !== null) return
    toField.current = false
    document.getElementById(FIELD)?.focus()
  })
  const endSample = () => {
    toField.current = true
    setWho(null)
    move.onPeek('end')
  }
  const startSample = () => {
    setWho(hasSample(persona.id) ? persona.id : 'ceo')
    move.onPeek('start')
  }
  return (
    <PersonaHome
      persona={persona.id}
      page={sample ? sampleView(sample) : shown && free ? { ...shown, title: free.title } : shown && inSituation ? { ...shown, title: persona.label } : shown}
      free={free}
      actions={free ? free.actions : inSituation && <><PutAway id={persona.id} /><LeaveSituation /></>}
      sample={sample && <SampleBar who={sample} onWho={setWho} onEnd={endSample} />}
      rest={rest}
      focus={focus}
      subtitle={free ? `${persona.label} · 내 페이지` : inSituation ? '상황' : `${(sample && list.find((p) => p.id === sample)?.label) || persona.label} · ${dayLabel(today)}`}
      memo={noMemo ? undefined : <HomeMemo key={persona.id} persona={persona} page={shown} move={move} first={first} onSample={startSample} />}
      offAreas={sample ? [] : offAreas}
      hrefOf={hrefOf}
      pages={allPages}
      lenders={inSituation ? list : undefined}
      screens={screens}
      getLinks={getLinks}
      getKeywords={() => getKeywords(persona.id)}
      personaName={persona.label}
      reload={reload}
      onDirty={onDirty}
      discards={discards}
      news={news}
      onWait={hold}
      outside={outside}
      asked={asked}
      renderRows={(s, fit, show) => {
        if (!sample) return <HomeTableSection section={s} page={pageOf(s)} today={today} fit={fit} show={show} />
        const rows = sampleRows(sample, s.id) // 자료를 읽지 않는다
        return show({ status: 'ready', rows: rows.slice(0, fit), count: rows.length, at: new Date() })
      }}
    />
  )
}

export function HomeScreen(props: Props) {
  return (
    <ButtonProvider value={useHomePieces().button}>
      <Home key={usePersona().id} {...props} />
    </ButtonProvider>
  )
}
