// 사용자 폴더의 <id>.json 하나씩 쓰기 — 상황(situation-store.ts)과 만든 페르소나(persona-store.ts)가 함께 쓴다 (docs/security/security-situations.md SI20, docs/security/security-persona-create.md PC20).
// 날것에서 시작해 맡은 칸만 바꾼다 — 다른 칸은 값 그대로. 읽히지 않거나 틀린 파일은 덮지 않는다. 파일을 없애는 일은 없다 — 지우기도 표시뿐이다.
// 쓰는 법은 홈 카드 파일과 같다 (home/store.ts swap: 임시 파일 → 지문을 다시 견줌 → 바꿔 놓기 → 되읽기). 까닭은 낱말로만 — 이름도 경로도 싣지 않는다
import { randomInt } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileText, jsonNames, NO_FILE } from '@madeleine/db'
import { ensureDir } from './common/safe-file.ts'
import { dirProblem, readyDir, REAL_IO, swap, type Io } from './home/store.ts'

export type StoreStatus = 400 | 403 | 404 | 409 | 500
export class StoreError extends Error {
  status: StoreStatus
  constructor(message: string, status: StoreStatus) {
    super(message)
    this.status = status
  }
}

export const FILE_STATUS = { closed: 403, full: 409, gone: 404, bad: 409, changed: 409, dir: 500, write: 500 } as const satisfies Record<string, StoreStatus>
export type FileWhy = keyof typeof FILE_STATUS

type Raw = Record<string, unknown>
type One = { raw: Raw; seen: string }
type Setup<T extends One> = {
  dirOf: () => string | null
  writable: () => boolean // 이 사이트가 그 자리에 써도 되나
  own: boolean // 사용자의 정해진 폴더 — 없으면 만들고 0700으로 좁혀도 되는 자리
  limits: { files: number; bytes: number }
  open: (dir: string, id: string) => T | 'none' | 'bad'
  problems: (raw: Raw, id: string) => string[]
  fail: (why: FileWhy) => StoreError
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyz0123456789'
export const randomId = (head: string, length: number) => `${head}-${Array.from({ length }, () => LETTERS[randomInt(LETTERS.length)]).join('')}`

export function jsonStoreOf<T extends One>({ dirOf, writable, own, limits, open, problems, fail }: Setup<T>) {
  const place = () => {
    const dir = dirOf()
    if (dir === null || !writable()) throw fail('closed')
    return dir
  }
  const put = (dir: string, id: string, next: Raw, expect: string, io: Io): T => {
    if (problems(next, id).length) throw fail('write')
    const why = swap(join(dir, `${id}.json`), fileText(next, limits.bytes), expect, limits.bytes, io)
    if (why) throw fail(why === 'changed' ? 'changed' : 'write')
    const now = open(dir, id)
    if (typeof now === 'string') throw fail('write')
    return now
  }
  return {
    // 폴더는 이때 처음 생긴다. 100개는 폴더의 모든 .json으로 센다 — 지운 것 · 틀린 것까지
    create(newId: () => string, make: (id: string) => Raw, io: Io = REAL_IO): T {
      const dir = place()
      if (own && ensureDir(dirname(dir), process.platform) !== 'ok') throw fail('dir')
      if (readyDir(dir, own)) throw fail('dir')
      const names = jsonNames(dir)
      if (names.length >= limits.files) throw fail('full')
      const taken = new Set(names.map((n) => n.toLowerCase()))
      let id = newId()
      for (let n = 0; taken.has(`${id}.json`); n++) {
        if (n > 20) throw fail('write')
        id = newId()
      }
      return put(dir, id, make(id), NO_FILE, io)
    },
    // seen = 읽을 때의 지문. 그사이 바뀌었으면 쓰지 않는다
    change(id: string, seen: string, next: (one: T) => Raw, io: Io = REAL_IO): T {
      const dir = place()
      if (dirProblem(dir)) throw fail('dir')
      const one = open(dir, id)
      if (one === 'none') throw fail('gone')
      if (one === 'bad') throw fail('bad')
      if (one.seen !== seen) throw fail('changed')
      return put(dir, id, next(one), seen, io)
    },
  }
}
