import { createContext, useCallback, useContext, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { CAPTURE_KEY, freshSeed, keepCapture, readCapture } from './capture'

// 갈무리 보기 (이슈 #103, docs/plan/plan-capture-safe.md — 옛 이름 "목업 데이터로 교체"): 화면에 보이는 값만 목업 · 가림 글자 · 숨김으로 바꾼다. DB · 파일 · API 응답은 그대로.
// 켬 = 씨앗(seed)이 있음 → 같은 씨앗 안에서는 항목마다 늘 같은 가짜 값 (다시 그려도 흔들리지 않게).
// 값은 앱 전체에 하나(정한 것 1) · 기본 끔 · 켜면 이 브라우저의 localStorage(열쇠 madeleine.capture-view, 씨앗까지)에 기억하고 다른 탭도 storage 사건으로 따라온다(정한 것 3).
// 첫 그림부터 켬으로 선다 — 저장값은 그리기 전에(useSyncExternalStore의 첫 읽기) 읽는다. 그린 뒤에 읽으면 한 번 실제 값이 보였다가 바뀐다.
// 걸음 4(덮개)는 이 값에 "이 화면은 갈무리 준비됨" 표시를 더해 얹는다 — 값은 객체라 칸을 더해도 지금 읽는 쪽(seed · on)이 그대로 산다

export type MockValue = {
  seed: number | null
  on: boolean // seed !== null
  available: boolean // 이 판에서 켤 수 있나 (MockProvider off). 거짓이면 단추 · 메뉴 · 단축키를 내놓지 않는다
  forced: boolean // 시안 공간의 늘 켬 (끌 수 없음)
  tabOnly: boolean // 켰지만 이 브라우저에 기억하지 못함 — 이 탭에서만, 새로 고치면 풀린다
  toggle: () => void // 켜고 끄기 — 늘 켬이면 다시 섞기
  reshuffle: () => void // 켜진 채 새 씨앗
}
// 고치던 것을 말없이 잃지 않게 묻는 사건의 이름 — shared/ui/leave.ts가 이것을 쓴다 (시험이 지킨다)
export const LEAVE_EVENT = 'madeleine:leave'

const MockContext = createContext<MockValue>({ seed: null, on: false, available: true, forced: false, tabOnly: false, toggle: () => undefined, reshuffle: () => undefined })

// ── 기억: 탭 안의 값 하나 + 다른 탭의 storage 사건 ──
const local = () => window.localStorage
const listeners = new Set<() => void>()
let now: number | null | undefined // undefined = 아직 안 읽음 (첫 그림이 읽는다)

const current = () => (now === undefined ? (now = readCapture(local)) : now)
const notify = () => {
  for (const cb of listeners) cb()
}
// 다른 탭이 바꿨을 때 (같은 탭의 쓰기에는 오지 않는다). key가 null이면 저장소를 통째로 비운 것
function resync() {
  if (tabOnly) return // 저장소를 못 쓰는 탭: 읽으면 늘 끔이 나온다 — 이 탭의 값을 지킨다
  const next = readCapture(local)
  if (next === now) return
  now = next
  notify()
}
function onStorage(e: StorageEvent) {
  if (e.key !== null && e.key !== CAPTURE_KEY) return
  resync()
}
// storage 사건을 못 받은 탭도 맞춘다: 뒤로 가기로 되살아난 탭(bfcache, pageshow persisted) · 다시 보이게 된 탭 · 초점을 받은 창. 값싼 읽기 한 번
function onPageShow(e: PageTransitionEvent) {
  if (e.persisted) resync()
}
function onVisible() {
  if (document.visibilityState === 'visible') resync()
}
function subscribe(cb: () => void) {
  listeners.add(cb)
  if (listeners.size === 1) {
    window.addEventListener('storage', onStorage)
    window.addEventListener('pageshow', onPageShow)
    window.addEventListener('focus', resync)
    document.addEventListener('visibilitychange', onVisible)
  }
  return () => {
    listeners.delete(cb)
    if (listeners.size === 0) {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('pageshow', onPageShow)
      window.removeEventListener('focus', resync)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }
}
// React 밖(라우터 구독)에서 지금 값을 읽을 때 — features/capture-view의 주소창 바꿔 쓰기. 시안 공간의 늘 켬과는 상관없는 앱 전체 값
export const captureSeedNow = () => current()

// React 밖에서 켜지는 순간을 안다 — 화면이 내려간 뒤에도 남아 있는 일(보내지 않은 누름)을 버리게. 돌려주는 것 = 그만 보기
export const watchCapture = (turnedOn: () => void) => subscribe(() => current() !== null && turnedOn())

let tabOnly = false // 켰는데 기억하지 못했다 (저장소가 막힌 문맥)
function setCapture(seed: number | null) {
  now = seed
  tabOnly = !keepCapture(local, seed) && seed !== null
  notify()
}

// forceSeed: 처음부터 켜고 끌 수 없게 — 기획자 시안 공간(/cns/dev/plan)이 안쪽에 한 번 더 감싼다 (docs/spec/spec-team.md 8-4). 그 안의 끄기 단추는 "다시 섞기"가 된다.
// 늘 켬은 기억하지 않는다 (그 안의 씨앗은 이 Provider 안에서만)
// off: 갈무리 보기가 없는 판. 이 브라우저에 켠 기억이 남아 있어도 끔이다 — 끌 단추가 없다
export function MockProvider({ children, forceSeed, off = false }: { children: ReactNode; forceSeed?: number; off?: boolean }) {
  const forced = forceSeed !== undefined
  const stored = useSyncExternalStore(subscribe, current)
  const [own, setOwn] = useState<number | null>(forceSeed ?? null)
  const seed = forced ? own : off ? null : stored
  // 켤 때는 먼저 묻는다: 덮이는 화면(준비 목록에 없는 화면)은 켜는 순간 본문이 내려가 고치던 글이 사라진다.
  // 고치던 것이 있는 화면이 떠 있으면 그 화면이 묻고(shared/ui/leave의 'madeleine:leave' 사건 — 같은 약속), 없으면 바로 켠다.
  // 끌 때는 묻지 않는다 (켬 동안에는 고치기가 막혀 있다). 다른 탭이 켜서 따라 켜지는 길은 물을 수 없다
  const toggle = useCallback(() => {
    if (forced) return setOwn(freshSeed())
    if (off) return
    if (current() !== null) return setCapture(null)
    const turnOn = () => setCapture(freshSeed())
    if (window.dispatchEvent(new CustomEvent(LEAVE_EVENT, { cancelable: true, detail: turnOn }))) turnOn()
  }, [forced, off])
  const reshuffle = useCallback(() => (forced ? setOwn(freshSeed()) : current() !== null && setCapture(freshSeed())), [forced])
  const only = !forced && seed !== null && tabOnly
  const value = useMemo(() => ({ seed, on: seed !== null, available: forced || !off, forced, tabOnly: only, toggle, reshuffle }), [seed, forced, off, only, toggle, reshuffle])
  return <MockContext.Provider value={value}>{children}</MockContext.Provider>
}

export const useMock = () => useContext(MockContext)

// ── 난수: 씨앗 + 항목 이름 → 늘 같은 수열 ──
function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

export type Rng = {
  next: () => number // 0 ≤ x < 1
  int: (min: number, max: number) => number // min ≤ n ≤ max
  pick: <T>(list: readonly T[]) => T
}

export function rngFor(seed: number, ...parts: (string | number)[]): Rng {
  let a = hash(`${seed}|${parts.join('|')}`)
  const next = () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const int = (min: number, max: number) => min + Math.floor(next() * (max - min + 1))
  return { next, int, pick: (list) => list[int(0, list.length - 1)] }
}

// ── 가짜 값 ──
const WORDS = (
  'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua ' +
  'enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in ' +
  'reprehenderit voluptate velit esse cillum fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum'
).split(' ')

export const MOCK_NAME = '홍길동'
export const MOCK_ROOT = 'D:\\mock\\writing'

const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1)

export function loremWords(r: Rng, min: number, max: number): string[] {
  return Array.from({ length: r.int(min, max) }, () => r.pick(WORDS))
}
export const loremTitle = (r: Rng, min = 2, max = 4) => loremWords(r, min, max).map(cap).join(' ')
export const loremSentence = (r: Rng, min = 4, max = 9) => {
  const words = loremWords(r, min, max)
  return `${cap(words[0])} ${words.slice(1).join(' ')}.`.replace(' .', '.')
}
export const loremSlug = (r: Rng) => loremWords(r, 1, 3).join('-')

// 세션 등록 이름의 목업 (갈무리 보기 — 등록 이름은 책 폴더 이름일 수 있다, plan-capture-safe 4절 28). 같은 씨앗 · 같은 이름이면 같은 글
export const mockSessionRoot = (seed: number, root: string) => loremSlug(rngFor(seed, 'session-root', root))
// 세션 폴더 이름의 목업 (사용자가 쓴 글 — security-session-folders SF13)
export const mockSessionFolder = (seed: number, id: string) => loremTitle(rngFor(seed, 'session-folder', id), 1, 2)

// 판: 0.0.1 ~ 1.3.17 사이 아무것
export function mockVersion(r: Rng): string {
  const major = r.int(0, 1)
  const minor = major === 1 ? r.int(0, 3) : r.int(0, 9)
  const patch = major === 1 && minor === 3 ? r.int(0, 17) : r.int(0, 19)
  return major === 0 && minor === 0 && patch === 0 ? '0.0.1' : `${major}.${minor}.${patch}`
}

// 날짜 · 시간: 지난 1년 안의 아무 때 (ISO, 한국 시간대 표시는 화면이 맡음)
export function mockDate(r: Rng): string {
  const now = Date.now()
  const year = 365 * 24 * 3600 * 1000
  return new Date(now - Math.floor(r.next() * year)).toISOString()
}

// 브런치 파일 이름 모양 (Brunch_YYYYMMDD-HHMMSS.md), 가짜 날짜에 맞춰
export function mockFileName(iso: string): string {
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `Brunch_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.md`
}
