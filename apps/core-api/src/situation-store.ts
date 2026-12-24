// 상황 파일 쓰기 (docs/security/security-situations.md SI19 · SI20): 만들기 · 이름 바꾸기 · 치워 두기 · 다시 열기 · 지우기 · 되돌리기, 그리고 홈에 페르소나의 카드를 놓을 때 draws에 그 페르소나를 더하기.
// 날것에서 시작해 맡은 칸만 바꾼다 — 다른 칸은 값 그대로. 읽히지 않거나 틀린 파일은 덮지 않는다. 파일을 없애는 일은 없다 — 지우기도 표시뿐이다. 쓰는 법은 홈 카드 파일과 같다 (home/store.ts swap: 임시 파일 → 지문을 다시 견줌 → 바꿔 놓기 → 되읽기).
// 까닭은 낱말로만 — 상황의 이름도 경로도 싣지 않는다 (SI5)
import { randomInt } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileText, NO_FILE, openSituation, readSituation, SITUATION_KIND, SITUATION_LIMITS, SITUATION_TAIL, situationNames, situationProblems, type SituationDraws, type SituationOne } from '@madeleine/db'
import { ensureDir } from './common/safe-file.ts'
import { dirProblem, readyDir, REAL_IO, swap, type Io } from './home/store.ts'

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
const STATUS: Record<Why, 403 | 404 | 409 | 500> = { closed: 403, full: 409, gone: 404, bad: 409, changed: 409, isAway: 409, isOpen: 409, first: 409, kept: 409, dir: 500, write: 500 }

export class StoreError extends Error {
  status: 403 | 404 | 409 | 500
  constructor(why: Why) {
    super(STORE_REASONS[why])
    this.status = STATUS[why]
  }
}

// 답에 싣는 것. 이름은 싣지 않는다 (SI5) — 화면이 제가 보낸 이름을 안다
export type Kept = { id: string; seen: string; away?: string; deleted?: string }
// badge: 적지 않음 = 있던 그대로 · null = 뺀다 (이름의 첫 글자를 보인다)
export type Change = { action: 'rename'; label: string; badge?: string | null } | { action: 'away'; day: string } | { action: 'open' | 'delete' | 'restore' }

const LETTERS = 'abcdefghijklmnopqrstuvwxyz0123456789'
export const newSituationId = () => `s-${Array.from({ length: SITUATION_TAIL }, () => LETTERS[randomInt(LETTERS.length)]).join('')}`

// 맡은 칸만 바꾼 날것
function changed({ raw, def }: SituationOne, c: Change): Record<string, unknown> {
  if (c.action === 'restore') {
    if (def.deleted === undefined) throw new StoreError('kept')
    const { deleted: _, ...rest } = raw
    return rest
  }
  if (def.deleted !== undefined) throw new StoreError('gone')
  switch (c.action) {
    case 'rename': {
      const { badge: _, ...rest } = raw
      if (c.badge === null) return { ...rest, label: c.label }
      return { ...raw, label: c.label, ...(c.badge !== undefined && { badge: c.badge }) }
    }
    case 'away':
      if (def.away !== undefined) throw new StoreError('isAway')
      return { ...raw, away: c.day }
    case 'open': {
      if (def.away === undefined) throw new StoreError('isOpen')
      const { away: _, ...rest } = raw
      return rest
    }
    case 'delete':
      if (def.away === undefined) throw new StoreError('first')
      return { ...raw, deleted: new Date().toISOString() }
  }
}

// own = 사용자의 정해진 폴더 (없으면 만들고 0700으로 좁혀도 되는 자리)
export function situationStoreOf(dirOf: () => string | null, writable: () => boolean, own: boolean) {
  const place = () => {
    const dir = dirOf()
    if (dir === null || !writable()) throw new StoreError('closed')
    return dir
  }
  const put = (dir: string, id: string, next: Record<string, unknown>, expect: string, io: Io): Kept => {
    if (situationProblems(next, id).length) throw new StoreError('write')
    const text = fileText(next, SITUATION_LIMITS.bytes)
    const why = swap(join(dir, `${id}.json`), text, expect, SITUATION_LIMITS.bytes, io)
    if (why) throw new StoreError(why === 'changed' ? 'changed' : 'write')
    const now = openSituation(dir, id)
    if (typeof now === 'string') throw new StoreError('write')
    return { id, seen: now.seen, ...(now.def.away !== undefined && { away: now.def.away }), ...(now.def.deleted !== undefined && { deleted: now.def.deleted }) }
  }
  return {
    // from = 들어오기 전의 페르소나 (draws의 처음 값). 폴더는 이때 처음 생긴다
    create({ label, badge, from }: { label: string; badge?: string; from: string }, io: Io = REAL_IO, newId = newSituationId): Kept {
      const dir = place()
      if (own && ensureDir(dirname(dir), process.platform) !== 'ok') throw new StoreError('dir')
      if (readyDir(dir, own)) throw new StoreError('dir')
      const names = situationNames(dir)
      if (names.length >= SITUATION_LIMITS.files) throw new StoreError('full')
      const taken = new Set(names.map((n) => n.toLowerCase()))
      let id = newId()
      for (let n = 0; taken.has(`${id}.json`); n++) {
        if (n > 20) throw new StoreError('write')
        id = newId()
      }
      return put(dir, id, { id, kind: SITUATION_KIND, label, ...(badge !== undefined && { badge }), draws: [from] }, NO_FILE, io)
    },
    change(id: string, seen: string, c: Change, io: Io = REAL_IO): Kept {
      const dir = place()
      if (dirProblem(dir)) throw new StoreError('dir')
      const one = openSituation(dir, id)
      if (one === 'none') throw new StoreError('gone')
      if (one === 'bad') throw new StoreError('bad')
      if (one.seen !== seen) throw new StoreError('changed')
      return put(dir, id, changed(one, c), seen, io)
    },
  }
}
export type SituationStore = ReturnType<typeof situationStoreOf>
