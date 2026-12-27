import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { getJson, isUnreachable, useReachAgain } from '@madeleine/foundry/api'
import { checkMyPersona, type MyPersonaDef } from '@schemas/my-persona-schema'

// 사용자가 만든 페르소나의 목록 (이슈 #21 걸음 2, docs/plan/plan-persona-create.md). 앱이 켜질 때 GET /api/personas를 한 번 읽는다. 지운 것은 답에 없고, 틀린 파일은 까닭만 온다
// 이름은 이 기억에만 있다 — 저장소 · 터미널에 적지 않는다. 화면에는 이것을 바로 그리지 않고 페르소나의 목록(usePersonas)을 쓴다: 갈무리 보기의 가림이 거기에 있다 (app/personas/mine.ts, docs/security/security-persona-create.md PC8)

export type MyPersona = Pick<MyPersonaDef, 'id' | 'label' | 'color' | 'deleted'> & { badge: string; seen: string } // seen = 읽을 때의 지문. 고칠 때 함께 보낸다
export type MyPersonas = {
  status: 'off' | 'loading' | 'error' | 'ready' // off = 만든 페르소나가 없는 판 · 페르소나를 쓰지 않는 페이지
  list: readonly MyPersona[]
  problems: readonly string[] // 읽지 못한 파일의 까닭
  why: string // error일 때
  reload: () => void
  edit: (change: (list: readonly MyPersona[]) => readonly MyPersona[]) => void // 만들고 고친 답으로 목록을 고친다
}
type Got = Omit<MyPersonas, 'reload' | 'edit'> & { unreachable?: boolean }

const NONE: readonly MyPersona[] = [] // 늘 같은 배열 — 읽는 중에서 빈 목록이 되어도 페르소나의 목록이 바뀌지 않게
const NONE_BAD: readonly string[] = []
const OFF: MyPersonas = { status: 'off', list: NONE, problems: NONE_BAD, why: '', reload: () => undefined, edit: () => undefined }
const LOADING: Got = { status: 'loading', list: NONE, problems: NONE_BAD, why: '' }
const MyPersonasContext = createContext<MyPersonas>(OFF)
export const useMyPersonas = () => useContext(MyPersonasContext)

const WAIT_MS = 10_000 // 답이 오지 않으면 못 읽은 것으로 — 다시 읽기가 뜨게

// 답을 믿지 않고 꼴을 본다: 전체가 틀리면 못 읽은 것이고, 줄 하나가 틀리면(이름 · 배지가 없다 · 모르는 색 · 틀린 id) 그 줄만 뺀다. 같은 id가 또 오면 앞의 것
export function listOf(answer: unknown): readonly MyPersona[] {
  const rows = (answer as { personas?: unknown } | null)?.personas
  if (!Array.isArray(rows)) throw new Error('목록의 꼴이 다르다')
  const seen = new Map<string, MyPersona>()
  for (const row of rows as (Partial<MyPersona> | null)[]) {
    const { id, label, badge, color, deleted, seen: print } = row ?? {}
    if (id === undefined || badge === undefined || seen.has(id) || checkMyPersona({ id, label, badge, color, deleted }, id).length) continue
    seen.set(id, { id, label: label!, badge, color, seen: typeof print === 'string' ? print : '', ...(deleted !== undefined && { deleted }) })
  }
  return seen.size ? [...seen.values()] : NONE
}
const problemsOf = (answer: unknown): readonly string[] => {
  const bad = (answer as { problems?: unknown }).problems
  return Array.isArray(bad) && bad.length ? bad.filter((b) => typeof b === 'string') : NONE_BAD
}
const whyOf = (e: unknown) => (e instanceof DOMException && e.name === 'TimeoutError' ? `${WAIT_MS / 1000}초 안에 답이 오지 않았다` : e instanceof Error ? e.message : String(e))

export function MyPersonasProvider({ children, off = false }: { children: ReactNode; off?: boolean }) {
  const [got, setGot] = useState<Got>(LOADING)
  const turn = useRef(0) // 나중에 부른 것의 답만 받는다
  const reload = useCallback(() => {
    const mine = ++turn.current
    setGot((now) => (now.status === 'ready' ? now : LOADING)) // 읽어 둔 것이 있으면 그대로 두고, 바뀐 것이 있을 때만 바꾼다 — 고치던 화면이 비지 않게
    getJson<unknown>('/api/personas', AbortSignal.timeout(WAIT_MS)).then((answer) => ({ list: listOf(answer), problems: problemsOf(answer) })).then(
      ({ list, problems }) => turn.current === mine && setGot((now) => (now.status === 'ready' && JSON.stringify([now.list, now.problems]) === JSON.stringify([list, problems]) ? now : { status: 'ready', list, problems, why: '' })),
      (e: unknown) => turn.current === mine && setGot((now) => (now.status === 'ready' ? now : { status: 'error', list: NONE, problems: NONE_BAD, why: whyOf(e), unreachable: isUnreachable(e) })),
    )
  }, [])
  const edit = useCallback<MyPersonas['edit']>((change) => {
    turn.current++ // 앞서 부른 답이 고친 목록을 덮지 않게
    setGot((now) => ({ ...now, list: change(now.list) }))
  }, [])
  useReachAgain(!!got.unreachable, reload)
  useEffect(() => {
    if (!off) reload()
    return () => void turn.current++
  }, [off, reload])
  const value = useMemo((): MyPersonas => (off ? OFF : { status: got.status, list: got.list, problems: got.problems, why: got.why, reload, edit }), [off, got, reload, edit])
  return <MyPersonasContext.Provider value={value}>{children}</MyPersonasContext.Provider>
}
