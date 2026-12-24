// 책의 진척 파일 (이슈 #162 걸음 2 · #168, docs/plan/plan-writing-environment.md 5-2절). 지킬 것은 docs/security/security-book-dashboard.md BD1 ~ BD24.
// 작가가 고를 것(choices)의 자료 칸은 docs/spec/spec-book-choices.md 2절 (이슈 #212)
// 파일은 믿지 않는 글이다: 아는 칸만 골라 새로 짓고, 틀리면 어느 칸인지까지만 말한다 — 파일의 값 · 자리 · 오류 글은 싣지 않는다
import { BOOK_ID, readBookFile, type BookAt, type BookFileRefusal } from '@madeleine/db'

// ── 답의 꼴 ── 화면 쪽 apps/gliam/src/entities/dashboard/model/types.ts와 같다 — 한쪽을 고치면 다른 쪽도
export type Step = { key: string; label: string }
export type PostStep = Step & { from: 'items' | null; provisional: boolean } // from 'items' = 걸린 거리에서 센다 · provisional = 손으로 넣은 임시 값
export type Values = (number | null)[] // 단계와 같은 차례. 0 ~ 100, 해당 없음은 null
export type GateTurn = 'author' | 'team' | 'done'
export type Gate = { id: string; title: string; state: string; issue: number | null; turn: GateTurn | null }
export type DashPost = { seq: number | null; order: string; series: string; title: string; post: number | null; key: string | null; issue: number | null; values: Values }
export type DashItem = { title: string; type: string; posts: number[]; issue: number | null; values: Values }
// 뒤에 더한 칸은 저마다 제 상태를 갖는다: 하나가 틀려도 나머지는 선다 (BD17)
export type Part<T> =
  | { state: 'none' } // 칸이 없다 — 이 책은 아직 쓰지 않는다. 빈 배열은 ok다
  | { state: 'bad'; why: 'shape' | 'many'; at: string } // at = 칸 자리 (choices[3].pick)
  | { state: 'ok'; rows: T[]; leftover: string[] } // leftover = 숨긴 것에 글이 남은 자리 (choices[4])
export type PostRef = { post: number | null; key: string | null } // 하나는 있다. key가 있으면 key로만 찾는다
export type ChoiceState = 'waiting' | 'held' | 'settled'
export type Choice =
  | { hidden: true; id: string; title: string; posts: PostRef[]; state: ChoiceState }
  | {
      hidden: false; id: string; title: string; posts: PostRef[]; state: ChoiceState
      why: string; options: { key: string; label: string }[]; pick: string | null; pickWhy: string; must: boolean
      answer: { key: string | null; label: string; date: string | null } | null
    }
export type Dashboard = {
  updated: string
  note: string
  issueBase: string | null // 끝에 /가 붙은 주소. 없거나 틀리면 null — 번호를 글자로만 보인다
  facts: { label: string; value: string }[]
  gates: Gate[]
  postSteps: PostStep[]
  posts: DashPost[]
  steps: Step[]
  items: DashItem[]
  choices: Part<Choice>
}
export type DashboardAnswer =
  | { state: 'none' } // books.json에 dashboard 칸이 없다
  | { state: 'missing' } // 적힌 자리에 파일이 없다
  | { state: 'blocked'; why: 'path' | 'outside' | 'open' }
  | { state: 'bad'; why: 'large' | 'json' | 'version' | 'shape' | 'many'; at?: string } // at = 칸 자리 (items[3].tasks.fact)
  | { state: 'ok'; dashboard: Dashboard }

// ── 한도 (BD4) ──
export const FILE_MAX = 512 * 1024
export const LIMITS = { posts: 1000, items: 2000, gates: 100, facts: 24, steps: 12, itemPosts: 200, choices: 200, options: 12, choicePosts: 200, label: 200, text: 500, issueBase: 300 }

class Bad extends Error {
  why: 'version' | 'shape' | 'many'
  at: string
  constructor(why: Bad['why'], at: string) {
    super(why)
    this.why = why
    this.at = at
  }
}
const bad = (at: string, why: Bad['why'] = 'shape'): never => {
  throw new Bad(why, at)
}

// ── 칸 하나 읽기 ── 물려받은 이름(constructor …)을 값으로 읽지 않게 제 칸만 본다 (BD5)
type Obj = Record<string, unknown>
const get = (o: Obj, key: string) => (Object.hasOwn(o, key) ? (o[key] ?? null) : null) // 없는 칸과 null은 같다
const objectAt = (v: unknown, at: string): Obj => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Obj) : bad(at))
const section = (o: Obj, key: string, at: string) => objectAt(get(o, key) ?? {}, at)
const text = (o: Obj, key: string, at: string, need = false): string => {
  const v = get(o, key) ?? (need ? bad(`${at}.${key}`) : '')
  if (typeof v !== 'string') return bad(`${at}.${key}`)
  return v.length > LIMITS.text ? bad(`${at}.${key}`, 'many') : v
}
const oneOf = <T extends string>(o: Obj, key: string, words: readonly T[], at: string): T | null => {
  const v = get(o, key)
  return v === null ? null : words.includes(v as T) ? (v as T) : bad(`${at}.${key}`)
}
const isCount = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 1
const count = (o: Obj, key: string, at: string): number | null => {
  const v = get(o, key)
  return v === null || isCount(v) ? v : bad(`${at}.${key}`)
}
function list<T>(o: Obj, key: string, max: number, at: string, one: (v: unknown, at: string) => T): T[] {
  const v = get(o, key) ?? []
  if (!Array.isArray(v)) return bad(at)
  return v.length > max ? bad(at, 'many') : v.map((x, i) => one(x, `${at}[${i}]`))
}

const STEP_KEY = /^[a-z][a-z0-9_-]{0,31}$/
function steps<T extends Step>(o: Obj, key: string, one: (v: Obj, step: Step, at: string) => T): T[] {
  const seen = new Set<string>()
  return list(o, key, LIMITS.steps, key, (v, at) => {
    const step = objectAt(v, at)
    const name = get(step, 'key')
    if (typeof name !== 'string' || !STEP_KEY.test(name) || seen.has(name)) return bad(`${at}.key`)
    seen.add(name)
    return one(step, { key: name, label: text(step, 'label', at, true) }, at)
  })
}
// 단계 이름은 꼴 검사를 지난 것만 자리에 적힌다. 적지 않은 단계는 해당 없음
function values(o: Obj, of: readonly Step[], at: string): Values {
  const tasks = section(o, 'tasks', `${at}.tasks`)
  return of.map(({ key }) => {
    const v = get(tasks, key)
    return v === null || (typeof v === 'number' && v >= 0 && v <= 100) ? v : bad(`${at}.tasks.${key}`)
  })
}

// ── 작가가 고를 것 ── 쪽의 글은 복사되어 작가의 말로 세션에 들어간다. 그래서 고치지 않고 거절한다 (BD16)
// 눈에 안 보이는 글자. 화면 쪽 entities/dashboard/model/unseen.ts와 같은 식이다
export const UNSEEN = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]/u
const CHOICE_ID = /^[A-Za-z0-9][A-Za-z0-9-]{0,23}$/
const OPTION_KEY = /^[A-Za-z0-9가-힣]{1,8}$/
const HIDDEN_KEEPS = new Set(['id', 'title', 'posts', 'state', 'hidden'])
const CHOICE_STATES = ['waiting', 'held', 'settled'] as const

const need = <T>(v: T | null, at: string): T => v ?? bad(at)
const matching = (o: Obj, key: string, shape: RegExp, at: string): string => {
  const v = get(o, key)
  return typeof v === 'string' && shape.test(v) ? v : bad(`${at}.${key}`)
}
const flag = (o: Obj, key: string, at: string): boolean | null => {
  const v = get(o, key)
  return v === null || typeof v === 'boolean' ? v : bad(`${at}.${key}`)
}
const day = (o: Obj, key: string, at: string): string | null => {
  const v = get(o, key)
  if (v === null) return null
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return bad(`${at}.${key}`)
  const date = new Date(`${v}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(v) ? v : bad(`${at}.${key}`) // 2월 30일
}
const words = (o: Obj, key: string, at: string): string => {
  const v = text(o, key, at, true)
  return v.trim() ? v : bad(`${at}.${key}`) // 빈칸뿐인 이름은 없는 것과 같다
}
const once = (seen: Set<string>, v: string, at: string): string => {
  if (seen.has(v)) return bad(at)
  seen.add(v)
  return v
}
const copied = (o: Obj, at: string): string => {
  const v = text(o, 'label', at, true)
  if (v.length > LIMITS.label) return bad(`${at}.label`, 'many')
  return !v.trim() || v.includes('@') || UNSEEN.test(v) ? bad(`${at}.label`) : v
}
const filled = (o: Obj, keeps: Set<string>) => Object.keys(o).some((k) => !keeps.has(k) && get(o, k) !== null)

const REF_KEEPS = new Set(['post', 'key'])
const refs = (o: Obj, at: string): PostRef[] =>
  list(o, 'posts', LIMITS.choicePosts, `${at}.posts`, (v, where) => {
    const ref = objectAt(v, where)
    const [post, key] = [count(ref, 'post', where), text(ref, 'key', where) || null]
    return post === null && key === null ? bad(where) : { post, key }
  })

function choice(v: unknown, at: string, seen: Set<string>, leftover: string[]): Choice {
  const o = objectAt(v, at)
  const hidden = flag(o, 'hidden', at) ?? false // 맨 먼저 본다: 참이면 허락한 칸만 읽는다 (BD19)
  const base = {
    id: once(seen, matching(o, 'id', CHOICE_ID, at), `${at}.id`),
    title: words(o, 'title', at),
    posts: refs(o, at),
    state: need(oneOf(o, 'state', CHOICE_STATES, at), `${at}.state`),
  }
  if (hidden) {
    if (filled(o, HIDDEN_KEEPS) || ((get(o, 'posts') ?? []) as Obj[]).some((ref) => filled(ref, REF_KEEPS))) leftover.push(at)
    return { hidden, ...base }
  }
  const keys = new Set<string>()
  const options = list(o, 'options', LIMITS.options, `${at}.options`, (x, where) => {
    const option = objectAt(x, where)
    return { key: once(keys, matching(option, 'key', OPTION_KEY, where), `${where}.key`), label: copied(option, where) }
  })
  if (!options.length) bad(`${at}.options`)
  const pick = get(o, 'pick')
  if (pick !== null && !keys.has(pick as string)) bad(`${at}.pick`)
  const answer = get(o, 'answer') === null ? null : section(o, 'answer', `${at}.answer`)
  return {
    hidden,
    ...base,
    why: text(o, 'why', at),
    options,
    pick: pick as string | null,
    pickWhy: text(o, 'pickWhy', at),
    must: need(flag(o, 'must', at), `${at}.must`),
    answer: answer && {
      key: get(answer, 'key') === null ? null : matching(answer, 'key', OPTION_KEY, `${at}.answer`),
      label: words(answer, 'label', `${at}.answer`),
      date: day(answer, 'date', `${at}.answer`),
    },
  }
}

// 뒤에 더한 칸 하나를 따로 읽는다. 여기서 난 틀림은 이 칸을 벗어나지 않는다 (BD17)
function part<T>(top: Obj, key: string, max: number, one: (v: unknown, at: string, leftover: string[]) => T): Part<T> {
  if (get(top, key) === null) return { state: 'none' }
  const leftover: string[] = []
  try {
    return { state: 'ok', rows: list(top, key, max, key, (v, at) => one(v, at, leftover)), leftover }
  } catch (e) {
    return e instanceof Bad ? { state: 'bad', why: e.why === 'many' ? 'many' : 'shape', at: e.at } : { state: 'bad', why: 'shape', at: key }
  }
}
const choicesOf = (top: Obj): Part<Choice> => {
  const seen = new Set<string>()
  return part(top, 'choices', LIMITS.choices, (v, at, leftover) => choice(v, at, seen, leftover))
}

// 이슈 번호 앞에 붙일 주소 (BD8). 글 속 링크의 판정(foundry rich-text/parse.ts linkTarget)과 같은 규칙에 ? · #도 거절
export function issueBaseOf(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > LIMITS.issueBase || !/^https?:\/\/[^\s\\<>?#\u0000-\u001f\u007f]+$/i.test(v)) return null
  try {
    const url = new URL(v.endsWith('/') ? v : `${v}/`)
    return url.username || url.password ? null : url.href
  } catch {
    return null
  }
}

export function parseDashboard(raw: string): DashboardAnswer {
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch {
    return { state: 'bad', why: 'json' }
  }
  try {
    const top = objectAt(json, '맨 위')
    if ((get(top, 'version') ?? 1) !== 1) bad('version', 'version')
    const meta = section(top, 'meta', 'meta')
    const book = section(top, 'book', 'book')
    const stepsOf = steps(top, 'tasks', (_, step) => step)
    const postSteps = steps(top, 'postTasks', (o, step, at): PostStep => {
      const provisional = get(o, 'provisional') ?? false
      return { ...step, from: oneOf(o, 'from', ['items'], at), provisional: typeof provisional === 'boolean' ? provisional : bad(`${at}.provisional`) }
    })
    const issues = get(top, 'issues') // 틀린 주소는 파일 전체를 막지 않는다 — 고리만 없다
    const first: Omit<Dashboard, 'choices'> = {
      updated: text(meta, 'updated', 'meta'),
      note: text(meta, 'note', 'meta'),
      issueBase: typeof issues === 'object' && issues !== null ? issueBaseOf(get(issues as Obj, 'base')) : null,
      facts: list(book, 'facts', LIMITS.facts, 'book.facts', (v, at) => {
        const o = objectAt(v, at)
        return { label: text(o, 'label', at, true), value: text(o, 'value', at, true) }
      }),
      gates: list(book, 'gates', LIMITS.gates, 'book.gates', (v, at) => {
        const o = objectAt(v, at)
        return { id: text(o, 'id', at), title: text(o, 'title', at, true), state: text(o, 'state', at), issue: count(o, 'issue', at), turn: oneOf(o, 'turn', ['author', 'team', 'done'], at) }
      }),
      postSteps,
      posts: list(top, 'posts', LIMITS.posts, 'posts', (v, at) => {
        const o = objectAt(v, at)
        const seq = get(o, 'seq')
        if (seq !== null && !Number.isSafeInteger(seq)) bad(`${at}.seq`)
        return {
          seq: seq as number | null,
          order: text(o, 'order', at),
          series: text(o, 'series', at),
          title: text(o, 'title', at, true),
          post: count(o, 'post', at),
          key: text(o, 'key', at) || null,
          issue: count(o, 'issue', at),
          values: values(o, postSteps, at),
        }
      }),
      steps: stepsOf,
      items: list(top, 'items', LIMITS.items, 'items', (v, at) => {
        const o = objectAt(v, at)
        return {
          title: text(o, 'title', at, true),
          type: text(o, 'type', at),
          posts: list(o, 'posts', LIMITS.itemPosts, `${at}.posts`, (n, where) => (isCount(n) ? n : bad(where))),
          issue: count(o, 'issue', at),
          values: values(o, stepsOf, at),
        }
      }),
    }
    return { state: 'ok', dashboard: { ...first, choices: choicesOf(top) } } // 앞의 칸을 다 읽은 뒤에
  } catch (e) {
    // 우리가 던진 것이 아니어도 까닭 낱말까지만 (BD7)
    return e instanceof Bad ? { state: 'bad', why: e.why, at: e.at } : { state: 'bad', why: 'shape' }
  }
}

const REFUSED: Record<BookFileRefusal, DashboardAnswer> = {
  missing: { state: 'missing' },
  large: { state: 'bad', why: 'large' },
  path: { state: 'blocked', why: 'path' },
  outside: { state: 'blocked', why: 'outside' },
  open: { state: 'blocked', why: 'open' },
}

// 책 목록에 없는 id · 폴더 이름으로 못 쓰는 id면 파일을 열지 않고 null (404)
export function readDashboard(books: BookAt[], id: string): DashboardAnswer | null {
  const book = BOOK_ID.test(id) ? books.find((b) => b.row.id === id) : undefined
  if (!book) return null
  if (book.row.dashboard == null) return { state: 'none' }
  const read = readBookFile(id, book.row.dashboard, FILE_MAX, book.dir)
  return read.ok ? parseDashboard(read.text) : REFUSED[read.why]
}
