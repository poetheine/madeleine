import type { ReactNode } from 'react'
import { matchPath } from 'react-router'
import { SLOT } from '@madeleine/foundry/part'
import { useRememberPersona } from '@madeleine/foundry/persona'
import { ASSEMBLY, pathsOf } from './assembly'

// 셸 안의 화면을 같은 주소에 `?only=<값>`을 붙여 셸 없이 여는 것. 이 값을 받는 화면은 선언(alone)에 적은 것뿐이고, 모르는 값이면 셸 안으로 연다.
// 주소는 누구나 지어 건넬 수 있다 — 이 값은 셸이 있고 없고만 정한다
const ALONE = ASSEMBLY.screens.flatMap((s) => (s.alone ? pathsOf(s).map((path) => ({ path, ...s.alone! })) : []))

export function aloneAt(base: string, pathname: string, search: string): ReactNode {
  const only = new URLSearchParams(search).get('only')
  return only === null ? null : ALONE.find((a) => a.only === only && matchPath(a.path.replace(SLOT, base), pathname))?.element ?? null
}

// 셸(App.tsx PersonaFrame)과 같이 주소의 페르소나를 "지금 페르소나"로 적는다
export function Alone({ children }: { children: ReactNode }) {
  useRememberPersona()
  return <>{children}</>
}
