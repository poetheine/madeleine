// 달력 카드 (이슈 #63, docs/plan/plan-home-calendar.md 14절 · 8절). 읽는 자료가 없어 카드만 그린다. 때는 시험이 정한다.
// 크기마다 무엇이 빠지는지는 CSS의 일이라 jsdom이 모른다 — 화면에서 잰다
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadPages } from '../../../packages/db/src/data'
import { changesBetween, judge } from '../../../packages/db/src/home-confirm'
import { withMyCards } from '../../../packages/db/src/home-file'
import { newCardId, shapeOf } from '../../../schemas/home-cards'
import { type HomePageSchema, type HomeSection } from '../../../schemas/page-schema'
import { addDays, addMonths, daysApart, dow, keyMove, monthOf, monthWeeks, weekOf } from '../src/widgets/persona-home/model/calendar'
import { autoTitle, cardOf, describeCard, draftProblems, kindChoices } from '../src/widgets/persona-home/model/decl'
import file from '../src/widgets/persona-home/model/holidays.json'
import { HOLIDAYS, readHolidays, upcoming } from '../src/widgets/persona-home/model/holidays'
import { JSDOM } from '../../../packages/ligand/node_modules/jsdom/lib/api.js'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
const G = globalThis as Any
const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://127.0.0.1:43999/', pretendToBeVisual: true })
G.window = dom.window
for (const k of Object.getOwnPropertyNames(dom.window)) if (!(k in globalThis)) Object.defineProperty(G, k, { configurable: true, writable: true, value: dom.window[k] })
for (const k of ['Event', 'CustomEvent', 'EventTarget']) G[k] = dom.window[k]
const { createElement: h } = await import('react')
const { createRoot } = await import('react-dom/client')
const { flushSync } = await import('react-dom')
const { CalendarCard } = await import('../src/widgets/persona-home/ui/CalendarCard')

const { pages, homes } = loadPages()
const TMP = mkdtempSync(join(tmpdir(), 'home-calendar-'))
let made = 0
afterAll(() => rmSync(TMP, { recursive: true, force: true }))
const why = (source: object, over: object = {}, persona = 'ceo') => {
  const dir = join(TMP, String(made++))
  mkdirSync(dir)
  writeFileSync(join(dir, `${persona}.json`), JSON.stringify({ persona, cards: [{ id: 'one', title: '달력', source, ...over }] }))
  return withMyCards(homes.find((x) => x.persona === persona) as HomePageSchema, pages, dir).problems
}
const CAL = { kind: 'calendar' }

describe('선언의 검사', () => {
  it('안 적어도 되고, 적으면 정한 값만', () => {
    for (const persona of ['ceo', 'writer', 'parent']) expect([persona, why(CAL, {}, persona)]).toEqual([persona, []])
    for (const ok of [{ week: 'sunday' }, { week: 'monday', holidays: false }, { holidays: true }]) expect(why({ ...CAL, ...ok })).toEqual([])
    expect(why({ ...CAL, week: 'tuesday' }).join()).toContain('source.week: "tuesday"은 없는 값')
    for (const holidays of ['yes', 1, null]) expect(why({ ...CAL, holidays }).join()).toContain('source.holidays')
  })
  it('모르는 칸 · 다른 갈래의 칸 · 갈 화면은 까닭이고, 달력의 칸은 다른 갈래에서 까닭이다', () => {
    for (const over of [{ style: 'big' }, { table: 'portal.links' }, { filter: [] }, { order: ['id'] }, { row: { text: 'id' } }, { show: 'count' }, { doc: 'a' }, { to: 'links' }, { of: 'writer' }]) expect([over, why({ ...CAL, ...over }).length > 0]).toEqual([over, true])
    expect(why(CAL, { activity: 'links' }).join()).toContain('달력 카드에는 쓰지 않는다')
    expect(why(CAL, { color: 'red' }).length).toBeGreaterThan(0)
    for (const over of [{ week: 'monday' }, { holidays: false }]) expect(why({ kind: 'heading', ...over }).join()).toContain('kind가 "calendar"일 때만 쓴다')
  })
  it('꼴 · id · 화면이 채우는 이름 · 확인 창의 말 · 더하기 창의 항목', () => {
    expect([shapeOf({ source: { ref: '-', kind: 'calendar' } }), newCardId({ kind: 'calendar' }, []).startsWith('calendar-')]).toEqual(['calendar', true])
    const card = cardOf({ id: 'x', title: autoTitle(CAL as Any, {} as Any), source: { kind: 'calendar', week: 'monday', holidays: false } }, { pages, goTo: () => ({}) as Any })
    expect([card.title, card.activity, draftProblems(card)]).toEqual(['달력', undefined, []])
    expect(describeCard(card)[1].text).toBe('달력 · 월요일부터 · 공휴일 안 보임')
    expect(describeCard({ ...card, source: { ref: '-', kind: 'calendar' } })[1].text).toBe('달력 · 일요일부터 · 공휴일 보임')
    const keys = (on?: boolean) => kindChoices('ceo', pages, undefined, on).flatMap((g) => g.items.map((i) => i.key))
    expect([keys().includes('calendar'), keys(true).filter((k) => !keys().includes(k))]).toEqual([false, ['calendar']])
  })
})

describe('확인: 기다리지 않는다', () => {
  const of = (source: object) => ({ id: 'one', title: '달력', weight: 'normal', empty: '-', source: { ref: '-', ...source } }) as unknown as HomeSection
  it('새 카드도, 주 시작 · 공휴일만 바꾼 것도. 상황의 홈에서도', () => {
    for (const situation of [undefined, 's-aaaaaa']) {
      expect(judge(undefined, of(CAL), false, false, situation)?.state).toBe('new')
      expect(judge(of(CAL), of({ ...CAL, week: 'monday', holidays: false }), true, false, situation)).toMatchObject({ state: 'changed', changes: ['한 주가 월요일부터 시작함', '공휴일을 안 보임'] })
    }
    expect(changesBetween(of(CAL), of({ ...CAL, week: 'sunday', holidays: true }))).toEqual([]) // 안 적은 것과 같다
  })
  it('자료 → 달력은 바로, 달력 → 자료는 기다린다', () => {
    const table = of({ kind: 'table', table: 'portal.links', order: ['-updatedAt'], row: { text: 'label' } })
    expect([changesBetween(table, of({ ...CAL, week: 'monday' })).some((c) => c.wait), changesBetween(of(CAL), table).some((c) => c.wait)]).toEqual([false, true])
  })
})

describe('달을 세기', () => {
  it('주 시작 둘: 그 달의 모든 날이 한 번씩, 첫 칸이 시작 요일, 이웃 날이 이어진다', () => {
    const counts = new Set<number>()
    for (const start of ['sunday', 'monday'] as const)
      for (let m = '2023-01-15'; m < '2033-01-01'; m = addMonths(m, 1)) {
        const weeks = monthWeeks(m, start)
        const days = weeks.flat()
        counts.add(weeks.length)
        const own = days.filter((d) => monthOf(d) === monthOf(m))
        const last = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate()
        const right = weeks.every((w) => w.length === 7 && dow(w[0]) === (start === 'monday' ? 1 : 0)) && days.every((d, i) => !i || daysApart(days[i - 1], d) === 1) && own.length === last && new Set(days).size === days.length
        if (!right) expect([start, m]).toEqual([])
      }
    expect([...counts].sort()).toEqual([4, 5, 6])
  })
  it('여섯 주인 달은 시작에 따라 다르다. 네 주인 달도', () => {
    expect([monthWeeks('2027-05-01', 'sunday').length, monthWeeks('2027-05-01', 'monday').length]).toEqual([6, 6])
    expect([monthWeeks('2026-02-01', 'sunday').length, monthWeeks('2026-02-01', 'monday').length]).toEqual([4, 5])
  })
  it('윤년과 달의 끝', () => {
    expect([addDays('2028-02-28', 1), addDays('2027-02-28', 1), addDays('2026-12-31', 1)]).toEqual(['2028-02-29', '2027-03-01', '2027-01-01'])
    expect([addMonths('2028-01-31', 1), addMonths('2027-01-31', 1), addMonths('2028-03-31', -1), addMonths('2026-12-31', 1), addMonths('2027-01-15', -1)]).toEqual(['2028-02-29', '2027-02-28', '2028-02-29', '2027-01-31', '2026-12-15'])
    expect([addDays('2100-02-28', 1), addMonths('2028-02-29', 12)]).toEqual(['2100-03-01', '2029-02-28'])
  })
  it('글쇠: 화살표 · Home · End는 주 시작을 따르고, PageUp · PageDown은 한 달', () => {
    const at = '2027-09-15' // 수요일
    const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown', 'a']
    expect(keys.map((k) => keyMove(k, at, 'sunday'))).toEqual(['2027-09-14', '2027-09-16', '2027-09-08', '2027-09-22', '2027-09-12', '2027-09-18', '2027-08-15', '2027-10-15', undefined])
    expect([keyMove('Home', at, 'monday'), keyMove('End', at, 'monday')]).toEqual(['2027-09-13', '2027-09-19'])
    expect(weekOf('2027-09-12', 'monday')[0]).toBe('2027-09-06') // 일요일은 앞 주의 끝
  })
})

describe('공휴일의 파일', () => {
  const days = (year: '2026' | '2027') => file.years[year].days as { date: string; name: string; kind?: string }[]
  it('실린 파일: 틀린 것이 없고, 해마다의 수가 맞고, 해마다 낸 곳이 있다', () => {
    expect([HOLIDAYS.problems, [...HOLIDAYS.years], days('2026').length, days('2027').length]).toEqual([[], ['2026', '2027'], 22, 24])
    for (const y of ['2026', '2027'] as const) expect(file.years[y].sources.join()).toContain(`우주항공청 「${y}년 월력요항」`)
  })
  it('대체공휴일은 토 · 일이 아니고, 옮겨 온 공휴일의 뒤이고, 다른 공휴일과 겹치지 않는다', () => {
    for (const y of ['2026', '2027'] as const)
      for (const d of days(y).filter((x) => x.kind === 'substitute')) {
        const own = days(y).find((x) => !x.kind && x.name === d.name)
        expect([d.date, [0, 6].includes(dow(d.date)), !!own && own.date < d.date, days(y).filter((x) => x.date === d.date).length]).toEqual([d.date, false, true, 1])
      }
  })
  it('화면의 이름은 바꾸고, 파일은 규정의 이름 그대로다', () => {
    const names = [...HOLIDAYS.on.values()]
    expect(['2027-01-01', '2027-12-25', '2027-12-27', '2027-02-09', '2026-06-03'].map((d) => HOLIDAYS.on.get(d))).toEqual(['새해 첫날', '성탄절', '대체공휴일 (성탄절)', '대체공휴일 (설날)', '전국동시지방선거일'])
    expect([names.some((n) => n.includes('기독탄신일') || n.includes('1월 1일')), days('2027')[0].name, days('2027').at(-1)!.name]).toEqual([false, '1월 1일', '기독탄신일'])
  })

  const year = (list: object[], over: object = {}) => ({ years: { '2999': { sources: ['지어낸 곳'], days: list, ...over } } })
  const A = { date: '2999-03-01', name: '가날' }
  it('한 날에 둘이면 이어 보이고, 목록에서는 한 줄이다', () => {
    const got = readHolidays(year([A, { ...A, name: '나날' }, { date: '2999-03-04', name: '나날', kind: 'substitute' }]))
    expect([got.problems, got.on.get('2999-03-01'), upcoming(got, '2999-01-01').days.length]).toEqual([[], '가날 · 나날', 2])
  })
  it('틀린 줄이 하나라도 있으면 그 해를 통째로 싣지 않는다', () => {
    const bad: [string, object][] = [
      ['차례', year([{ date: '2999-05-01', name: '나날' }, A])],
      ['두 번', year([A, A])],
      ['없는 날', year([{ date: '2999-02-30', name: '가날' }])],
      ['다른 해', year([{ date: '2998-03-01', name: '가날' }])],
      ['꼴', year([{ date: '2999-3-1', name: '가날' }])],
      ['이름', year([A, { date: '2999-04-01', name: ' ' }])],
      ['종류', year([{ ...A, kind: 'later' }])],
      ['빈 해', year([])],
      ['낸 곳', year([A], { sources: [] })],
    ]
    for (const [name, raw] of bad) {
      const got = readHolidays(raw)
      expect([name, got.problems.length > 0, got.years.size, got.on.size]).toEqual([name, true, 0, 0])
    }
    for (const raw of [null, [], {}, { years: [] }]) expect(readHolidays(raw).on.size).toBe(0)
  })
  it('다가오는 셋: 오늘은 빼고, 해를 넘고, 모르는 해에서 멈춘다', () => {
    expect(upcoming(HOLIDAYS, '2026-12-25')).toEqual({ days: [{ date: '2027-01-01', name: '새해 첫날' }, { date: '2027-02-06', name: '설날 전날' }, { date: '2027-02-07', name: '설날' }] })
    expect(upcoming(HOLIDAYS, '2027-12-25')).toEqual({ days: [{ date: '2027-12-27', name: '대체공휴일 (성탄절)' }], until: '2028' })
    expect(upcoming(HOLIDAYS, '2028-01-01')).toEqual({ days: [], until: '2028' })
  })
})

// ── 화면 ──
describe('카드', () => {
  let box: HTMLElement
  let root: import('react-dom/client').Root
  const $ = (sel: string) => box.querySelector<HTMLElement>(sel)
  const draw = (source: object = {}, still = false) =>
    flushSync(() => root.render(h(CalendarCard, { c: { id: 'one', title: '달력', weight: 'normal', empty: '-', source: { ref: '-', kind: 'calendar', ...source } } as Any, h: 7, screenName: String, goes: false, to: undefined, still, head: (x: Any) => x })))
  const act = (f: () => void) => flushSync(f)
  // 때를 옮긴 뒤 React가 그릴 틈을 준다 (그리기의 차례는 가짜 때를 쓰지 않는다)
  const settle = async (ms = 0) => {
    await vi.advanceTimersByTimeAsync(ms)
    for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r))
  }
  const press = async (label: string) => {
    act(() => [...box.querySelectorAll<HTMLElement>('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === label)!.click())
    await settle()
  }
  const key = async (k: string) => {
    act(() => void document.activeElement!.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })))
    await settle()
  }
  const month = () => $('table')!.getAttribute('aria-label')
  const tabs = () => [...box.querySelectorAll('td[tabindex="0"]')].map((x) => x.getAttribute('data-day'))
  const start = async (at: Date, source?: object) => {
    vi.setSystemTime(at)
    draw(source)
    await settle()
  }
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    dom.window.setTimeout = globalThis.setTimeout as Any
    dom.window.clearTimeout = globalThis.clearTimeout as Any
    box = document.body.appendChild(document.createElement('div'))
    root = createRoot(box)
  })
  afterEach(() => {
    flushSync(() => root.unmount())
    box.remove()
    vi.useRealTimers()
  })

  it('자정에 오늘이 바뀐다. 보던 달은 오늘을 따라가고, 넘겨 둔 달은 그대로다', async () => {
    await start(new Date(2026, 11, 31, 23, 59, 30))
    expect([$('.cal__num')!.textContent, month(), $('.cal__line')!.textContent]).toEqual(['31', '2026년 12월', ''])
    await settle(31_000)
    expect([$('.cal__num')!.textContent, month(), $('.cal__line')!.textContent, $('[aria-current]')!.dataset.day]).toEqual(['1', '2027년 1월', '새해 첫날', '2027-01-01'])
    await press('다음 달')
    await settle(86_400_000)
    expect([$('.cal__num')!.textContent, month()]).toEqual(['2', '2027년 2월'])
  })
  it('달을 넘긴 뒤 오늘로 돌아온다', async () => {
    await start(new Date(2027, 0, 31, 9))
    await press('다음 달')
    expect([month(), tabs()]).toEqual(['2027년 2월', ['2027-02-28']])
    for (let i = 0; i < 11; i++) await press('다음 달')
    expect([month(), $('.cal__line')!.textContent, box.querySelectorAll('[data-holiday]').length]).toEqual(['2028년 1월', '2028년의 공휴일은 아직 없다', 1]) // 앞줄의 2027-12-27
    act(() => $('[data-day="2028-01-03"]')!.click())
    await settle()
    expect($('.cal__line')!.textContent).toBe('1월 3일 월요일 · 2028년의 공휴일은 아직 없다') // 공휴일이 없는 날이라고 말하지 않는다
    await press('오늘')
    expect([month(), tabs(), $('.cal__line')!.textContent]).toEqual(['2027년 1월', ['2027-01-31'], ''])
    await press('이전 달')
    expect(month()).toBe('2026년 12월')
  })
  it('Tab은 한 칸, 화살표가 초점을 옮기고 달을 넘고, Enter로 고르면 공휴일의 이름이 글로 선다', async () => {
    await start(new Date(2027, 8, 14, 9))
    $('td[tabindex="0"]')!.focus()
    await key('ArrowRight')
    expect([(document.activeElement as HTMLElement).dataset.day, tabs(), document.activeElement!.getAttribute('aria-label')]).toEqual(['2027-09-15', ['2027-09-15'], '9월 15일 수요일, 공휴일 추석'])
    await key('Enter')
    expect([$('[aria-selected="true"]')!.dataset.day, $('.cal__line')!.textContent]).toEqual(['2027-09-15', '추석 · 9월 15일 수요일'])
    await key('PageDown')
    expect([month(), (document.activeElement as HTMLElement).dataset.day, tabs().length]).toEqual(['2027년 10월', '2027-10-15', 1])
  })
  it('주 시작과 공휴일을 따른다', async () => {
    const heads = () => [...box.querySelectorAll('th')].map((x) => x.textContent).join('')
    await start(new Date(2027, 8, 14, 9))
    expect([heads(), box.querySelectorAll('[data-holiday]').length, box.querySelectorAll('.cal__coming li').length]).toEqual(['일월화수목금토', 3, 3])
    draw({ week: 'monday', holidays: false })
    expect([heads(), box.querySelectorAll('[data-holiday]').length, $('.cal__coming'), box.innerHTML.includes('추석'), box.innerHTML.includes('공휴일')]).toEqual(['월화수목금토일', 0, null, false, false])
  })
  it('홈을 고치는 중에는 속이 눌리지 않는다', async () => {
    await start(new Date(2027, 8, 14, 9))
    expect($('.cal-in')!.hasAttribute('inert')).toBe(false)
    draw({}, true)
    expect($('.cal-in')!.hasAttribute('inert')).toBe(true)
  })
})
