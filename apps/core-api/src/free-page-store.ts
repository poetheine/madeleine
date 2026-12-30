// 자유 페이지의 정의 쓰기 (이슈 #240 단위 4, docs/security/security-free-pages.md FP14 ~ FP16): 만들기 · 이름 · 차례 · 치우기 · 되돌리기. 쓰는 법과 지키는 것은 json-store.ts — 상황 · 만든 페르소나와 함께 쓴다
// id와 차례의 수는 여기서 짓고 요청에서 받지 않는다. owner는 만들 때 한 번뿐이고 바꾸는 길이 없다. 카드의 폴더는 건드리지 않는다. 까닭은 낱말로만 — 이름도 경로도 싣지 않는다
import { freePageProblems, readFreePage, readFreePages, type FreePageOne, type FreePageRead } from '@madeleine/db/free-pages'
import { FREE_PAGE_LIMITS, orderBetween } from '../../../schemas/free-page-schema.ts'
import { REAL_IO, type Io } from './home/store.ts'
import { FILE_STATUS, jsonStoreOf, randomId, StoreError, type StoreStatus } from './json-store.ts'

export const FREE_PAGE_REASONS = {
  closed: '이 사이트는 페이지 파일을 저장하지 않는다 (쓰는 사이트는 정해진 폴더에만, 개발 사이트는 시험용 폴더 MADELEINE_FREE_PAGES_DIR을 따로 줄 때만)',
  full: `페이지는 ${FREE_PAGE_LIMITS.files}개까지다. 치운 것과 읽지 못한 파일까지 센다. 만들지 않았다`,
  gone: '없는 페이지다. 하나도 바꾸지 않았다',
  bad: '페이지 파일이 틀렸다. 덮어쓰지 않았다. 파일을 고친 뒤 다시 한다',
  changed: '그사이 다른 곳에서 이 페이지를 고쳤다. 저장하지 않고 다시 읽었다',
  kept: '치운 페이지가 아니다',
  place: '그 자리의 페이지가 그사이 없어졌다. 옮기지 않고 다시 읽었다',
  tight: '차례의 수가 너무 커서 옮기지 못했다. 맨 위로 옮기거나 파일의 order를 고친다',
  dir: '페이지 폴더가 링크이거나 다른 사용자가 고칠 수 있어 저장하지 않았다',
  write: '페이지 파일을 쓰지 못했다. 저장하지 않았다',
} as const
type Why = keyof typeof FREE_PAGE_REASONS
const STATUS: Record<Why, StoreStatus> = { ...FILE_STATUS, kept: 409, place: 409, tight: 409 }
const fail = (why: Why) => new StoreError(FREE_PAGE_REASONS[why], STATUS[why])

// 답에 싣는 것. 이름은 싣지 않는다 — 화면이 제가 보낸 이름을 안다
export type KeptPage = { id: string; seen: string; order: number; deleted?: string }
export const FREE_PAGE_ACTIONS = ['rename', 'move', 'delete', 'restore'] as const
// before = 이 페이지의 앞에 놓는다 (null = 맨 끝)
export type FreePageChange = { action: 'rename'; label: string } | { action: 'move'; before: string | null } | { action: 'delete' } | { action: 'restore' }

const keptOf = ({ def, seen }: FreePageOne): KeptPage => ({ id: def.id, seen, order: def.order, ...(def.deleted !== undefined && { deleted: def.deleted }) })

// livePersona = 지금 있는 페르소나인가. 주인이 없어진 페이지는 없는 페이지다 (FP12)
export function freePageStoreOf(dirOf: () => string | null, writable: () => boolean, own: boolean, livePersona: (id: unknown) => boolean) {
  const files = jsonStoreOf<FreePageOne>({ dirOf, writable, own, limits: FREE_PAGE_LIMITS, open: readFreePage, problems: freePageProblems, fail })
  const listOf = (owner: string): FreePageRead['pages'] => {
    const dir = dirOf()
    return dir === null ? [] : readFreePages(dir).pages.filter((p) => p.owner === owner && p.deleted === undefined)
  }
  const change = (id: string, seen: string, next: (raw: Record<string, unknown>) => Record<string, unknown>, io: Io, away = false) =>
    files.change(
      id,
      seen,
      ({ raw, def }) => {
        if (!livePersona(def.owner)) throw fail('gone')
        if ((def.deleted !== undefined) !== away) throw fail(away ? 'kept' : 'gone')
        return next(raw)
      },
      io,
    )
  const end = (owner: string) => {
    const order = orderBetween(listOf(owner).at(-1)?.order ?? null, null)
    if (order === null) throw fail('tight')
    return order
  }
  // 이웃 둘의 사이가 없어졌으면 그 페르소나의 것을 지금 차례대로 다시 매긴다. 뒤의 것부터 모두보다 큰 수로 — 어디서 끊겨도 보이는 차례가 같고 파일마다 온전하다 (FP15)
  const respace = (list: FreePageRead['pages'], io: Io) => {
    const top = Math.ceil(list.at(-1)!.order)
    if (!Number.isSafeInteger(top + list.length + 1)) throw fail('tight')
    for (const [i, p] of [...list.entries()].reverse()) change(p.id, p.seen, (raw) => ({ ...raw, order: top + 1 + i }), io)
  }
  const move = (id: string, seen: string, before: string | null, io: Io): FreePageOne => {
    // 옮길 것을 먼저 본다: 틀렸거나 바뀐 것이면 다른 파일도 건드리지 않게
    const dir = dirOf()
    const one = dir === null ? 'none' : readFreePage(dir, id)
    if (typeof one === 'string') return change(id, seen, (raw) => raw, io) // 까닭은 저장하는 쪽이 낸다
    if (one.seen !== seen) throw fail('changed')
    const between = () => {
      const rest = listOf(one.def.owner).filter((p) => p.id !== id)
      const at = before === null ? rest.length : rest.findIndex((p) => p.id === before)
      if (at < 0) throw fail('place')
      return orderBetween(rest[at - 1]?.order ?? null, rest[at]?.order ?? null)
    }
    let order = between()
    let now = seen
    if (order === null) {
      const all = listOf(one.def.owner)
      if (!all.some((p) => p.id === id)) throw fail('gone')
      respace(all, io)
      order = between()
      now = listOf(one.def.owner).find((p) => p.id === id)?.seen ?? seen
    }
    if (order === null) throw fail('tight')
    return change(id, now, (raw) => ({ ...raw, order }), io)
  }
  return {
    // owner는 부르는 쪽이 지금 있는 페르소나인지 본 것
    create: ({ owner, label }: { owner: string; label: string }, io: Io = REAL_IO, newId = () => randomId('b', 8)): KeptPage => keptOf(files.create(newId, (id) => ({ id, owner, label, order: end(owner) }), io)),
    change(id: string, seen: string, c: FreePageChange, io: Io = REAL_IO): KeptPage {
      if (c.action === 'move') return keptOf(move(id, seen, c.before, io))
      if (c.action === 'rename') return keptOf(change(id, seen, (raw) => ({ ...raw, label: c.label }), io))
      if (c.action === 'delete') return keptOf(change(id, seen, (raw) => ({ ...raw, deleted: new Date().toISOString() }), io))
      return keptOf(change(id, seen, ({ deleted: _, ...raw }) => ({ ...raw, order: end(raw.owner as string) }), io, true))
    },
  }
}
export type FreePageStore = ReturnType<typeof freePageStoreOf>
