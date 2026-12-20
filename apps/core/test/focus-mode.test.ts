// 홈이 시작하는 모습 시험 (docs/spec/spec-entrance-modeling.md 9절 · 10절). 돌리는 길은 related.test.ts와 같다
import { isHomePath, lookOf, nextFocus, nextPeek, type FocusState } from '../../../packages/foundry/src/shared/persona/focus'
import { HOME_FOCUS_KEY, readStartInFocus } from '../../../packages/foundry/src/shared/persona/home-start'
import { forgetHomeView, keepHomeView, readHomeView, VIEW_KEY, type ViewArea } from '../../../packages/foundry/src/shared/persona/tab'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (v: unknown) => { toBe: (x: unknown) => void; toEqual: (x: unknown) => void }

const ceo = { base: '/cns/ceo', home: '/cns/ceo/company', homePaths: ['/cns/ceo/company'] }
const writer = { base: '/gliam/writer', home: '/gliam/writer/today', homePaths: ['/gliam/writer/today'] }
const worker = { base: '/cns/worker', home: '/cns/worker/work' }

describe('홈 화면의 주소', () => {
  it('첫 주소 · 앞머리 · 끝의 /', () => {
    for (const path of ['/cns/ceo', '/cns/ceo/', '/cns/ceo/company', '/cns/ceo/company/']) expect(isHomePath(ceo, path)).toBe(true)
    for (const path of ['/gliam/writer', '/gliam/writer/today']) expect(isHomePath(writer, path)).toBe(true)
  })
  it('다른 활동 · 같은 길이의 다른 주소 · 홈 선언이 없는 페르소나', () => {
    for (const path of ['/cns/ceo/company/decisions', '/cns/ceo/keywords', '/cns/ceo/trash']) expect(isHomePath(ceo, path)).toBe(false)
    for (const path of ['/', '/gliam', '/gliam/writer/books', '/today']) expect(isHomePath(writer, path)).toBe(false)
    expect(isHomePath(worker, '/cns/worker/work')).toBe(false)
  })
})

describe('시작하는 때', () => {
  const unfolded: FocusState = { persona: 'ceo', open: true, opened: true }
  const folded: FocusState = { ...unfolded, open: false }
  const bare: FocusState = { persona: 'ceo', open: false, opened: false } // 집중 모드로 시작했다 — 껍데기를 아직 올리지 않았다
  it('새로 열면 펼친 채. 설정을 켜면 홈만 집중 모드, 다른 화면은 펼친 채', () => {
    expect(nextFocus(null, 'ceo', true, false)).toEqual(unfolded)
    expect(nextFocus(null, 'ceo', true, true)).toEqual(bare)
    expect(nextFocus(null, 'ceo', false, true)).toEqual(unfolded)
  })
  it('페르소나가 바뀌면 다시 (돌아와도 앞의 모습을 잇지 않는다)', () => {
    const parent = nextFocus(folded, 'parent', true, false)
    expect(parent).toEqual({ persona: 'parent', open: true, opened: true })
    expect(nextFocus(parent, 'ceo', true, false)).toEqual(unfolded)
    expect(nextFocus(unfolded, 'parent', true, true)).toEqual({ ...bare, persona: 'parent' })
  })
  it('이 탭에 적어 둔 모습은 새로 설 때만 듣고, 그때는 설정을 이긴다', () => {
    expect(nextFocus(null, 'ceo', true, false, 'focus')).toEqual(bare)
    expect(nextFocus(null, 'ceo', true, true, 'open')).toEqual(unfolded)
    expect(nextFocus(null, 'ceo', false, false, 'focus')).toEqual(unfolded)
    expect(nextFocus(unfolded, 'parent', true, false, 'focus').open).toBe(true)
    expect(nextFocus(folded, 'ceo', true, false, 'open')).toBe(folded)
  })
  it('같은 페르소나 안에서는 이어진다 — 설정을 바꿔도 지금 모습은 그대로, 홈이 아닌 화면에 들르면 펼친 것', () => {
    for (const inFocus of [true, false]) {
      expect(nextFocus(unfolded, 'ceo', true, inFocus)).toBe(unfolded)
      expect(nextFocus(folded, 'ceo', true, inFocus)).toBe(folded)
      expect(nextFocus(bare, 'ceo', false, inFocus)).toEqual(unfolded)
    }
  })
})

describe('예시 보기', () => {
  const open: FocusState = { persona: 'ceo', open: true, opened: true }
  const folded: FocusState = { ...open, open: false }
  it('다 보면 보기 전의 모습으로, 내 것이 생기면 펼친 채로', () => {
    for (const before of [open, folded]) {
      const seeing = nextPeek(before, 'start')
      expect([seeing.open, lookOf(seeing)]).toEqual([true, lookOf(before)]) // 새로 고쳐도 보기 전의 모습
      expect(nextPeek(seeing, 'start')).toEqual(seeing)
      expect(nextPeek(seeing, 'end')).toEqual(before)
      expect(nextPeek(seeing, 'keep')).toEqual(open)
    }
  })
  it('홈에 있는 동안만이고, 다른 화면에 가거나 페르소나가 바뀌면 끝난다', () => {
    const seeing = nextPeek(folded, 'start')
    expect(nextFocus(seeing, 'ceo', true, false)).toBe(seeing)
    expect(nextFocus(seeing, 'ceo', false, false)).toEqual(open)
    expect(nextFocus(seeing, 'parent', true, false)).toEqual({ ...open, persona: 'parent' })
  })
})

const box = () => {
  const data: Record<string, string> = {}
  const s = {
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => void (data[k] = v),
    removeItem: (k: string) => void delete data[k],
  }
  return Object.assign(() => s, { data })
}
const blocked: ViewArea = () => {
  throw new Error('막힘')
}

describe('이 탭에 적어 둔 홈의 모습', () => {
  it('마지막 페르소나의 모습 하나만 남고, 잊으면 열쇠째 지운다 (두 번 해도 같음)', () => {
    const t = box()
    expect(readHomeView(t, 'ceo')).toBe(null)
    keepHomeView(t, 'ceo', 'focus')
    expect(t.data).toEqual({ [VIEW_KEY]: 'ceo:focus' })
    expect(readHomeView(t, 'ceo')).toBe('focus')
    keepHomeView(t, 'parent', 'open')
    expect([readHomeView(t, 'ceo'), readHomeView(t, 'parent')]).toEqual([null, 'open'])
    forgetHomeView(t)
    forgetHomeView(t)
    expect(t.data).toEqual({})
  })
  it('앞의 열쇠와 모르는 값은 값 없음이다 — 접힘으로 읽지 않는다', () => {
    const t = box()
    for (const old of ['ceo', 'parent', 'ceo:', 'ceo:shut', 'focus']) {
      Object.assign(t.data, { 'madeleine.home.open': old, [VIEW_KEY]: old })
      expect(readHomeView(t, 'ceo')).toBe(null)
    }
    expect(VIEW_KEY === 'madeleine.home.open').toBe(false)
  })
  it('저장소가 막혀도 던지지 않는다 — 값 없음과 같다', () => {
    keepHomeView(blocked, 'ceo', 'open')
    forgetHomeView(blocked)
    expect(readHomeView(blocked, 'ceo')).toBe(null)
  })
})

describe('홈을 집중 모드로 시작 (설정)', () => {
  it('처음 값은 끔. on이라고 적힌 것만 켬이고, 모르는 값 · 막힌 저장소는 끔', () => {
    const t = box()
    expect(readStartInFocus(t)).toBe(false)
    for (const [value, on] of [['on', true], ['off', false], ['?', false]] as const) {
      t.data[HOME_FOCUS_KEY] = value
      expect(readStartInFocus(t)).toBe(on)
    }
    expect(readStartInFocus(blocked)).toBe(false)
  })
})
