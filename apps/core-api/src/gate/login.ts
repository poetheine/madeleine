// 로그인 비밀번호로 들어오기 · 정하기 · 바꾸기 · 지우기 (이슈 #18, docs/security/security-login.md). 자리를 주고 거두는 일은 key.ts가 한다.
// 비밀번호 길만 쉰다 (LG6): 들어와 있는 자리 · 한 번 주소 · 에이전트 열쇠는 여기의 셈을 보지 않는다
import { rmSync } from 'node:fs'
import { loginFile, type KeyStore } from './key-store.ts'
import type { Came, KeyAsk, KeyGate, LetIn } from './key.ts'
import { hashPassword, matches, passwordDeny, readPassword, writePassword, type Password } from './password.ts'

// ── 쉬기 (LG4) ── 잇달아 다섯 번까지 바로, 그 뒤 틀릴 때마다. 셈은 사이트에 하나이고 메모리에만 있다: 다시 켜면 0
export const FREE_TRIES = 5
const REST_S = [30, 60, 120, 240, 480, 900]
export const restMs = (misses: number) => (misses < FREE_TRIES ? 0 : REST_S[Math.min(misses - FREE_TRIES, REST_S.length - 1)] * 1000)

// ask = 옛 비밀번호를 함께 내야 하는데 오지 않았다. 틀린 것이 아니라 세지 않는다
export type No = { no: 'wrong' | 'busy' | 'none' | 'ask' | 'gone' } | { no: 'rest'; wait: number } | { no: 'weak'; why: string }
export type LoginGate = ReturnType<typeof loginGate>

export function loginGate({ gate, store, now = Date.now, hash = hashPassword, same = matches }: { gate: KeyGate; store: KeyStore; now?: () => number; hash?: typeof hashPassword; same?: typeof matches }) {
  let misses = 0
  let until = 0
  let before = 0 // 마지막으로 맞기 전에 틀린 수
  let quiet = 0 // misses 가운데 쉬기에는 세고 알리지 않을 수: 들어와 있는 자리에서 틀린 것 (LG32) · 지운 비밀번호에 틀린 것
  let running = false // 해시는 한 번에 하나 (LG5). 줄을 세우지 않는다
  const kept = () => readPassword(store.dir, store.site, store.book().epoch)

  async function alone<T>(work: () => Promise<T>): Promise<T | No> {
    if (running) return { no: 'busy' }
    running = true
    try {
      return await work()
    } finally {
      running = false
    }
  }
  // 맞는지 본다. 도는 중이면 세지 않고, 쉬는 중이면 맞는 것도 받지 않는다
  // seated = 들어와 있는 자리의 바꾸기 · 지우기다. 로그인 길에서 틀린 수는 거기서 맞아도 그대로 알린다
  async function prove(text: unknown, record: Password, seated = false): Promise<No | null> {
    const t = now()
    if (t < until) return { no: 'rest', wait: Math.ceil((until - t) / 1000) }
    // 해시를 돌리기 전에 먼저 센다
    misses++
    until = t + restMs(misses)
    let ok = false
    try {
      ok = typeof text === 'string' && [...text].length <= 1024 && (await same(text, record))
    } catch (e) {
      misses-- // 보지 못했다 — 틀린 것이 아니다
      until = 0
      throw e
    }
    if (ok) {
      before = misses - 1 - quiet + (seated ? before : 0)
      misses = until = quiet = 0
      return null
    }
    if (seated) quiet++
    const wait = restMs(misses)
    until = wait && now() + wait
    return wait ? { no: 'rest', wait: wait / 1000 } : { no: 'wrong' }
  }
  // 해시가 도는 사이 비밀번호가 바뀌거나 물렸으면 그만둔다. 책의 잠금 안에서 부른다
  const still = (epoch: string, record: Password | null) => readPassword(store.dir, store.site, epoch)?.hash === record?.hash

  // 비밀번호를 고친다. next = 새 비밀번호, null = 지우기
  const change = (ask: KeyAsk, old: unknown, next: string | null, others: boolean) =>
    alone(async (): Promise<No | { cut: number }> => {
      const mine = gate.seatIn(ask)
      if (mine === null) return { no: 'gone' }
      const record = kept()
      if (!record && next === null) return { no: 'none' }
      const why = next === null ? null : passwordDeny(next)
      if (why) return { no: 'weak', why }
      const opened = gate.byLink(mine)
      if (record && !opened) {
        if (typeof old !== 'string' || !old) return { no: 'ask' }
        const no = await prove(old, record, true)
        if (no) return no
      }
      const made = next === null ? null : await hash(next)
      let done = false
      const cut = gate.dropOthers(mine, others, (book) => {
        if (!still(book.epoch, record)) return false
        if (made) writePassword(store.dir, store.site, { v: 1, epoch: book.epoch, ...made, made: now() })
        else rmSync(loginFile(store.dir, store.site), { force: true })
        return (done = true)
      })
      if (!done || cut === null) return { no: 'gone' }
      if (!made) [before, quiet] = [0, misses] // 지웠으면 그 비밀번호에 틀린 것을 더 알리지 않는다
      if (opened) gate.byLink(mine, true) // 한 번 쓰면 끝난다. 처음 정한 것도 그 한 번이다
      return { cut }
    })

  return {
    // 정했나. 읽지 못하면 아니다 — 폼 대신 한 번 주소의 안내가 선다
    isSet(): boolean {
      try {
        return kept() !== null
      } catch {
        return false
      }
    },
    before: () => before,
    enter: (text: unknown, came: Came): Promise<No | LetIn> =>
      alone(async (): Promise<No | LetIn> => {
        const record = kept()
        if (!record) return { no: 'none' }
        const no = await prove(text, record)
        if (no) return no
        return gate.letIn(came, (book) => still(book.epoch, record)) ?? { no: 'gone' }
      }),
    set: (ask: KeyAsk, old: unknown, next: unknown, others: boolean) => change(ask, old, typeof next === 'string' ? next : '', others),
    remove: (ask: KeyAsk, old: unknown, others: boolean) => change(ask, old, null, others),
  }
}
