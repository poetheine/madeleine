import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { getJson, isUnreachable, useReachAgain } from '@madeleine/foundry/api'
import { useMock } from '@madeleine/foundry/lib'
import { byOrder, checkFreePage, type FreePageDef } from '@schemas/free-page-schema'

// 자유 페이지의 목록 (이슈 #240, docs/plan/plan-free-pages.md). 셸이 켜질 때 GET /api/free-pages를 한 번 읽는다. 치운 것은 답에 없고, 틀린 파일은 까닭만 온다.
// 이름은 이 기억에만 있다 — 저장소 · 터미널 · 창 제목에 적지 않는다. 갈무리 보기의 가림도 여기 한 곳이다: 아래로는 가린 이름만 내려간다 (docs/security/security-free-pages.md FP10)

export type MyPage = Pick<FreePageDef, 'id' | 'owner' | 'label' | 'order' | 'deleted'> & { seen: string } // seen = 읽은 파일의 지문. 고칠 때 함께 보낸다
export type FreePages = {
  status: 'off' | 'loading' | 'error' | 'ready' // off = 시안용 더미 껍데기 · 이 묶음이 없는 판
  list: readonly MyPage[] // 옆 패널의 차례
  problems: readonly string[] // 읽지 못한 파일의 까닭
  why: string // error일 때
  reload: () => void
  edit: (f: (all: readonly MyPage[]) => readonly MyPage[]) => void // 저장한 것을 목록에 바로 얹고, 이어서 다시 읽는다
  asking: 'new' | string | null // 이름을 묻는 창: 새 페이지 · 이름을 바꿀 페이지의 id (widgets/free-page-name)
  ask: (what: 'new' | string | null) => void
}
type Got = Omit<FreePages, 'reload' | 'edit' | 'asking' | 'ask'> & { unreachable?: boolean }

const NONE: readonly MyPage[] = []
const NONE_BAD: readonly string[] = []
const OFF: FreePages = { status: 'off', list: NONE, problems: NONE_BAD, why: '', reload: () => undefined, edit: () => undefined, asking: null, ask: () => undefined }
const LOADING: Got = { status: 'loading', list: NONE, problems: NONE_BAD, why: '' }
const FreePagesContext = createContext<FreePages>(OFF)
export const useFreePages = () => useContext(FreePagesContext)

const WAIT_MS = 10_000 // 답이 오지 않으면 못 읽은 것으로 — 다시 읽기가 뜨게

// 답을 믿지 않고 꼴을 본다: 전체가 틀리면 못 읽은 것이고, 줄 하나가 틀리면 그 줄만 뺀다. 같은 id가 또 오면 앞의 것
export function listOf(answer: unknown): readonly MyPage[] {
  const rows = (answer as { pages?: unknown } | null)?.pages
  if (!Array.isArray(rows)) throw new Error('목록의 꼴이 다르다')
  const seen = new Map<string, MyPage>()
  for (const row of rows as (Partial<MyPage> | null)[]) {
    const { id, owner, label, order, deleted, seen: print } = row ?? {}
    if (id === undefined || seen.has(id) || checkFreePage({ id, owner, label, order, ...(deleted !== undefined && { deleted }) }, id).length) continue
    seen.set(id, { id, owner: owner!, label: label!, order: order!, seen: typeof print === 'string' ? print : '', ...(deleted !== undefined && { deleted }) })
  }
  return [...seen.values()].sort(byOrder)
}
const problemsOf = (answer: unknown): readonly string[] => {
  const bad = (answer as { problems?: unknown }).problems
  return Array.isArray(bad) ? bad.filter((b) => typeof b === 'string') : NONE_BAD
}
const whyOf = (e: unknown) => (e instanceof DOMException && e.name === 'TimeoutError' ? `${WAIT_MS / 1000}초 안에 답이 오지 않았다` : e instanceof Error ? e.message : String(e))

export const pagesOf = <P extends MyPage>(list: readonly P[], owner: string): P[] => list.filter((p) => p.owner === owner)
// 주소의 페르소나와 주인이 다르면 없는 페이지다 (FP6)
export const freePageAt = (list: readonly MyPage[], id: string, owner: string) => pagesOf(list, owner).find((p) => p.id === id)

// 가린 이름: 그 페르소나의 몇 번째인가. 여럿이 서도 줄을 가를 수 있게
const veiled = (list: readonly MyPage[]): readonly MyPage[] => {
  const nth = new Map<string, number>()
  return list.map((p) => {
    const n = (nth.get(p.owner) ?? 0) + 1
    nth.set(p.owner, n)
    return { ...p, label: `페이지 ${n}` }
  })
}

export function FreePagesProvider({ children, off = false }: { children: ReactNode; off?: boolean }) {
  const { on } = useMock()
  const [got, setGot] = useState<Got>(LOADING)
  const turn = useRef(0) // 나중에 부른 것의 답만 받는다
  const reload = useCallback(() => {
    const mine = ++turn.current
    setGot((now) => (now.status === 'ready' ? now : LOADING))
    getJson<unknown>('/api/free-pages', AbortSignal.timeout(WAIT_MS)).then((answer) => ({ list: listOf(answer), problems: problemsOf(answer) })).then(
      ({ list, problems }) => turn.current === mine && setGot({ status: 'ready', list, problems, why: '' }),
      (e: unknown) => turn.current === mine && setGot((now) => (now.status === 'ready' ? now : { status: 'error', list: NONE, problems: NONE_BAD, why: whyOf(e), unreachable: isUnreachable(e) })),
    )
  }, [])
  const edit = useCallback<FreePages['edit']>(
    (f) => {
      setGot((now) => (now.status === 'ready' ? { ...now, list: [...f(now.list)].sort(byOrder) } : now))
      reload() // 앞서 부른 답이 고친 목록을 덮지 않게도 한다
    },
    [reload],
  )
  const [asking, ask] = useState<FreePages['asking']>(null)
  useReachAgain(!!got.unreachable, reload)
  useEffect(() => {
    if (!off) reload()
    return () => void turn.current++
  }, [off, reload])
  const value = useMemo((): FreePages => {
    if (off) return OFF
    const { status, list, problems, why } = got
    const acts = { reload, edit, asking, ask }
    return on ? { status, list: veiled(list), problems: NONE_BAD, why: '', ...acts } : { status, list, problems, why, ...acts }
  }, [off, on, got, reload, edit, asking])
  return <FreePagesContext.Provider value={value}>{children}</FreePagesContext.Provider>
}
