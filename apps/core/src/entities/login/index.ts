import { useSyncExternalStore, type ComponentType } from 'react'
import { getJson } from '@madeleine/foundry/api'

// 로그인 (이슈 #18, docs/plan/plan-login.md A3 · A4, docs/security/security-login.md LG8 · LG9): `로그인 설정` 화면과 끝나기 전의 알림이 함께 쓰는 길과 꼴.
// 비밀번호는 부르는 동안만 손에 있다. 폴더의 다른 파일처럼 기억하지 않는다
export type LoginNow = {
  set: boolean
  allowed: boolean // 이 사이트에서 정하고 나갈 수 있나 (개발 사이트는 아니다 — LG18)
  byLink: boolean // 한 번 주소로 들어온 지 10분 안: 옛 비밀번호 없이 새로 정한다
  keep: boolean
  left?: number // 짧은 로그인의 남은 초
  missed?: number // 마지막으로 들어온 것 앞의 틀린 수
  others: { made: number; used: number }[]
}

export class LoginNo extends Error {
  readonly no: string
  readonly wait: number
  constructor(no: string, detail: string, wait = 0) {
    super(detail)
    this.no = no
    this.wait = wait
  }
}
async function call<T>(path: string, body: object): Promise<T> {
  const r = await fetch(`/api/key/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' }).catch(() => null)
  const j = (await r?.json().catch(() => null)) as (T & { detail?: string; no?: string; wait?: number }) | null | undefined
  if (r?.ok && j) return j
  throw new LoginNo(j?.no ?? 'away', j?.detail ?? '앱 서버에 닿지 못했습니다. 잠시 뒤 다시 누릅니다.', j?.wait)
}

// 로그아웃을 메뉴에 낼 수 있나: 비밀번호를 정했고 이 사이트에서 나갈 수 있을 때. 마지막으로 읽은 답만 본다 — 읽지 못했으면 아니다
let leaves = false
let turn = 0
const heard = new Set<() => void>()
const setLeaves = (next: boolean) => {
  if (leaves === next) return
  leaves = next
  heard.forEach((f) => f())
}
export async function loginNow(): Promise<LoginNow> {
  const mine = ++turn
  const now = await getJson<LoginNow>('/api/key/login').catch((e: unknown) => {
    if (mine === turn) setLeaves(false)
    throw e
  })
  if (mine === turn) setLeaves(now.set && now.allowed)
  return now
}
export const useLeaves = () =>
  useSyncExternalStore(
    (f) => (heard.add(f), () => void heard.delete(f)),
    () => leaves,
  )

// 메뉴의 `로그아웃`을 누른 것. 이동에 실어 보내고 이 창의 메모리와 맞을 때 한 번만 듣는다:
// 주소만 열거나, 새로 읽거나, 뒤로 돌아오거나, 가다가 그만둔 것으로는 로그아웃되지 않는다
let pressed: string | null = null
export const markOut = () => ({ out: (pressed = crypto.randomUUID()) })
export function takeOut(state: unknown): boolean {
  const hit = pressed !== null && (state as { out?: unknown } | null)?.out === pressed
  pressed = null
  return hit
}

// others = 다른 브라우저도 모두 로그아웃한다. 답 = 로그아웃한 브라우저의 수
export const setPassword = (password: string, old: string | undefined, others: boolean) => call<{ cut: number }>('login/set', { password, old, others })
export const removePassword = (old: string | undefined, others: boolean) => call<{ cut: number }>('login/remove', { old, others })
export const logoutOthers = () => call<{ cut: number }>('logout/others', {})

// 웹 터미널이 있는 판만 주는 조각 (app/part.ts Pieces.login). 없는 판에서는 이 화면들에 터미널 말이 한 줄도 없다 — 말도 조각의 것이다
export type LoginTerms = {
  // 지금 열린 터미널을 한 번 읽는다
  read: () => Promise<TermsNow>
  Out: ComponentType<{ now: TermsNow; busy: boolean; onGo: (leave: boolean) => void; onCancel: () => void }>
  // 이 브라우저의 것을 끝낸다. 답 = 끝나지 않은 것이 있으면 그 말
  endMine: (now: TermsNow) => Promise<string | null>
  Others: ComponentType<{ now: TermsNow | null; on: boolean; onChange: (on: boolean) => void }>
  // 다른 브라우저를 로그아웃한 뒤에 부른다. 목록을 다시 읽어 그 브라우저들의 것을 끝낸다. before = 로그아웃하기 바로 앞에 읽은 것
  endOthers: (before: TermsNow) => Promise<string | null>
  Ending: ComponentType // 끝나기 전의 알림에 더하는 줄 (셸로 연 터미널)
}
// 끝내기에 쓰는 번호. known이 거짓이면 세지 못했다. off = 터미널이 꺼진 사이트 · out = 이미 로그인이 끝난 브라우저가 연 것 (others에는 없다)
export type TermsNow = { known: boolean; off?: true; mine: string[]; others: string[]; out: string[]; shells: number; busy: string; busyOthers: string }
