// 상황 파일 쓰기 (docs/security/security-situations.md SI19 · SI20): 만들기 · 이름 바꾸기 · 치워 두기 · 다시 열기 · 지우기 · 되돌리기, 그리고 홈에 페르소나의 카드를 놓을 때 draws에 그 페르소나를 더하기.
// 쓰는 법과 지키는 것은 json-store.ts — 만든 페르소나와 함께 쓴다.
// 까닭은 낱말로만 — 상황의 이름도 경로도 싣지 않는다 (SI5)
import { join } from 'node:path'
import { fileText, openSituation, readSituation, SITUATION_KIND, SITUATION_LIMITS, SITUATION_TAIL, situationProblems, type SituationDraws, type SituationOne } from '@madeleine/db'
import { dirProblem, REAL_IO, swap, type Io } from './home/store.ts'
import { FILE_STATUS, jsonStoreOf, randomId, StoreError, type StoreStatus } from './json-store.ts'

export const DRAW_REASONS = {
  changed: '그사이 상황 파일이 바뀌었다. 저장하지 않았다 — 다시 읽고 고친다',
  closed: '이 사이트는 상황 파일을 저장하지 않는다 (쓰는 사이트는 정해진 폴더에만). 페르소나의 자료를 새로 끌어올 수 없다',
  dir: '상황 폴더가 링크이거나 다른 사용자가 고칠 수 있어 저장하지 않았다',
  write: '상황 파일을 쓰지 못했다. 저장하지 않았다',
} as const

// dirOf = 읽는 자리 · writable = 이 사이트가 그 자리에 써도 되나. id는 부르는 쪽이 있는 상황의 목록에서 고른 것만 (SI15) — 여기서도 꼴을 한 번 더 본다
export function situationDrawsOf(dirOf: () => string | null, writable: () => boolean): SituationDraws {
  return {
    read(id) {
      const dir = dirOf()
      const s = dir === null ? null : readSituation(dir, id)
      return s && { draws: s.def.draws, seen: s.seen }
    },
    bad(id) {
      const dir = dirOf()
      return dir !== null && openSituation(dir, id) === 'bad'
    },
    add(id, seen, more, io) {
      const dir = dirOf()
      if (dir === null || !writable()) return DRAW_REASONS.closed
      if (dirProblem(dir)) return DRAW_REASONS.dir
      const s = readSituation(dir, id)
      if (!s || s.seen !== seen) return DRAW_REASONS.changed
      const next = { ...s.raw, draws: [...new Set([...s.def.draws, ...more])] }
      if (situationProblems(next, id).length) return DRAW_REASONS.write
      const text = fileText(next, SITUATION_LIMITS.bytes)
      const why = swap(join(dir, `${id}.json`), text, seen, SITUATION_LIMITS.bytes, (io as Io | undefined) ?? REAL_IO)
      return why === null ? null : why === 'changed' ? DRAW_REASONS.changed : DRAW_REASONS.write
    },
  }
}

// ── 만들고 치우기 (docs/spec/spec-situations.md 4절의 쓰는 길 넷) ──
export const SITUATION_ACTIONS = ['rename', 'away', 'open', 'delete', 'restore'] as const
export type SituationAction = (typeof SITUATION_ACTIONS)[number]

export const STORE_REASONS = {
  closed: '이 사이트는 상황 파일을 저장하지 않는다 (쓰는 사이트는 정해진 폴더에만)',
  full: `상황은 ${SITUATION_LIMITS.files}개까지다. 지운 것과 읽지 못한 파일까지 센다. 만들지 않았다`,
  gone: '없는 상황이다. 하나도 바꾸지 않았다',
  bad: '상황 파일이 틀렸다. 덮어쓰지 않았다 — 파일을 고친 뒤 다시 한다',
  changed: '그사이 상황이 바뀌었다. 저장하지 않았다 — 다시 읽었다',
  isAway: '이미 치워 둔 상황이다',
  isOpen: '이미 쓰는 중인 상황이다',
  first: '먼저 치워 둔다. 치워 둔 것만 지울 수 있다',
  kept: '지운 상황이 아니다',
  dir: DRAW_REASONS.dir,
  write: '상황 파일을 쓰지 못했다. 저장하지 않았다',
} as const
type Why = keyof typeof STORE_REASONS
const STATUS: Record<Why, StoreStatus> = { ...FILE_STATUS, isAway: 409, isOpen: 409, first: 409, kept: 409 }
const fail = (why: Why) => new StoreError(STORE_REASONS[why], STATUS[why])

// 답에 싣는 것. 이름은 싣지 않는다 (SI5) — 화면이 제가 보낸 이름을 안다
export type Kept = { id: string; seen: string; away?: string; deleted?: string }
// badge: 적지 않음 = 있던 그대로 · null = 뺀다 (이름의 첫 글자를 보인다)
export type Change = { action: 'rename'; label: string; badge?: string | null } | { action: 'away'; day: string } | { action: 'open' | 'delete' | 'restore' }

export const newSituationId = () => randomId('s', SITUATION_TAIL)

// 맡은 칸만 바꾼 날것
function changed({ raw, def }: SituationOne, c: Change): Record<string, unknown> {
  if (c.action === 'restore') {
    if (def.deleted === undefined) throw fail('kept')
    const { deleted: _, ...rest } = raw
    return rest
  }
  if (def.deleted !== undefined) throw fail('gone')
  switch (c.action) {
    case 'rename': {
      const { badge: _, ...rest } = raw
      if (c.badge === null) return { ...rest, label: c.label }
      return { ...raw, label: c.label, ...(c.badge !== undefined && { badge: c.badge }) }
    }
    case 'away':
      if (def.away !== undefined) throw fail('isAway')
      return { ...raw, away: c.day }
    case 'open': {
      if (def.away === undefined) throw fail('isOpen')
      const { away: _, ...rest } = raw
      return rest
    }
    case 'delete':
      if (def.away === undefined) throw fail('first')
      return { ...raw, deleted: new Date().toISOString() }
  }
}

const keptOf = ({ def, seen }: SituationOne): Kept => ({ id: def.id, seen, ...(def.away !== undefined && { away: def.away }), ...(def.deleted !== undefined && { deleted: def.deleted }) })

// own = 사용자의 정해진 폴더 (없으면 만들고 0700으로 좁혀도 되는 자리)
export function situationStoreOf(dirOf: () => string | null, writable: () => boolean, own: boolean) {
  const files = jsonStoreOf<SituationOne>({ dirOf, writable, own, limits: SITUATION_LIMITS, open: openSituation, problems: situationProblems, fail })
  return {
    // from = 들어오기 전의 페르소나 (draws의 처음 값)
    create({ label, badge, from }: { label: string; badge?: string; from: string }, io: Io = REAL_IO, newId = newSituationId): Kept {
      return keptOf(files.create(newId, (id) => ({ id, kind: SITUATION_KIND, label, ...(badge !== undefined && { badge }), draws: [from] }), io))
    },
    change: (id: string, seen: string, c: Change, io: Io = REAL_IO): Kept => keptOf(files.change(id, seen, (one) => changed(one, c), io)),
  }
}
export type SituationStore = ReturnType<typeof situationStoreOf>
