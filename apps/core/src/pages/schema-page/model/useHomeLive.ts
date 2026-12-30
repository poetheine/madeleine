import { NOW, UNREAD_CARDS, type HomeView } from '@schemas/home-cards'
import { HOME_ROW_TABLES } from '@schemas/home-reads'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { announceChange, getPages } from '@/entities/page-data'
import { listenHome } from '@/shared/home-stream'
import { goesBy, keepRead, onlyGoes } from './home-goes'

// 켜 둔 홈이 스스로 따라온다 (docs/spec/spec-home-live.md 5절, docs/security/security-home-live.md HL6 · HL8 · HL11 · HL15).
// 알림은 "다시 읽어라"일 뿐이다: 부르는 것은 GET /api/pages와 카드의 읽기이고, 실패해도 되풀이하지 않는다. 받아들이기 · 봤음은 사람이 누른다
const UP = ['pointerup', 'pointercancel', 'dragend', 'contextmenu', 'blur'] as const
// 지금 갈아 끼우면 안 되는 까닭. edit = 고치는 중 (답을 기다리는 때는 빼고)
export type Wait = 'edit' | 'busy' | null
const GATHER = 300 // ms. 잇달아 온 알림을 한 번으로

// 답에는 표시(unread)만 온다. 상황 파일이면 까닭을 덧붙이지 않는다 — 이름이 실리지 않게 (SI5)
const keptWhy = (view: HomeView, what: string) => {
  const KEPT = `보던 ${what} 그대로 둔다`
  const cards = view.problems?.find((m) => m.startsWith(UNREAD_CARDS))
  return cards === undefined ? `상황 파일을 읽지 못해 ${KEPT}` : `내 카드 파일을 읽지 못해 ${KEPT}${cards.slice(UNREAD_CARDS.length)}`
}

// 흐름에서 온 글에서 아는 표의 이름만 (HL12). 꼴이 틀렸으면 없는 것과 같다
function rowsIn(data: string): string[] {
  try {
    const { tables } = JSON.parse(data) as { tables?: unknown }
    return Array.isArray(tables) ? HOME_ROW_TABLES.filter((t) => tables.includes(t)) : []
  } catch {
    return []
  }
}

// page = 화면을 열 때 읽은 홈 (없으면 아직 안 읽었다) · on = 내 홈을 그리고 있나 (예시가 아니다) · free = 홈이 아닌 판(자유 페이지)을 다시 읽는 법 — 없으면 page.persona의 홈을 읽는다
export function useHomeLive(page: HomeView | undefined, on: boolean, free?: () => Promise<HomeView | null>) {
  // 다시 읽은 홈. 화면을 "읽는 중"으로 비우지 않고 그 자리에서 바꾼다 (메모 칸 · 자료 줄이 이어지게). of = 어느 page 위에 얹었나
  const [fresh, setFresh] = useState<{ of: HomeView; view: HomeView } | null>(null)
  const [kept, setKept] = useState<{ of: HomeView; why: string } | null>(null) // 못 읽은 답이라 갈아 끼우지 않았다
  const [news, setNews] = useState<{ say: boolean } | null>(null)
  const view = fresh && fresh.of === page ? fresh.view : page
  const now = useRef({ page, view, free })
  now.current = { page, view, free }
  const asked = useRef(0)
  const wait = useRef<Wait>(null)
  const pressed = useRef(false) // 누르고 있다. 누르는 순간 줄이 밀리면 다른 것이 눌린다 (HL15)
  const [outside, setOutside] = useState(false) // 고치는 사이에 밖에서 홈이 바뀌었다 (6절)
  const due = useRef({ home: false, look: false, rows: new Set<string>() }) // 아직 읽지 않은 알림. look = 고치는 사이에 견주어 볼 것이 있다
  const timer = useRef<number | undefined>(undefined)

  // 홈을 다시 읽는다. null = 못 읽음 · 그사이 새로 물었다 · 다른 홈이 되었다
  const read = useCallback(async () => {
    const of = now.current.page
    if (!of) return null
    const turn = ++asked.current
    const got = await (now.current.free?.() ?? getPages(of.persona).then((r) => r.homes?.find((h) => h.id === of.id) ?? null)).catch(() => null)
    return got && turn === asked.current && now.current.page === of ? { of, got } : null
  }, [])
  const take = useCallback(({ of, got: answer }: { of: HomeView; got: HomeView }, live: boolean): HomeView | null => {
    const seen = now.current.view!
    const got = keepRead(answer, seen)
    if (got.unread && !seen.unread) {
      const why = keptWhy(got, now.current.free ? '페이지를' : '홈을')
      setKept((k) => (k?.of === of && k.why === why ? k : { of, why }))
      return null
    }
    setKept(null)
    setOutside(false)
    if (JSON.stringify(got) === JSON.stringify(seen)) return got // 내 저장의 메아리도 여기서 끝난다
    now.current = { ...now.current, page: of, view: got }
    setFresh({ of, view: got })
    if (live) setNews({ say: !onlyGoes(got, seen) }) // 줄이 바뀌어 갈 곳만 달라진 것은 말하지 않는다
    return got
  }, [])

  // 화면이 스스로 부르는 다시 읽기 (저장 · 받아들이기 뒤)
  const reload = useCallback(async () => {
    const { home } = due.current
    due.current.home = due.current.look = false // 이 읽기가 앞의 알림까지 읽는다. 읽는 사이에 온 것은 남는다
    const r = await read()
    const got = r && take(r, false)
    if (!got) due.current.home ||= home
    return got
  }, [read, take])

  const pull = useRef(async () => {})
  const soon = useCallback(() => {
    timer.current ??= window.setTimeout(() => {
      timer.current = undefined
      void pull.current()
    }, GATHER)
  }, [])
  const catchUp = useCallback(() => {
    const { home, look, rows } = due.current
    if (wait.current === 'edit' ? look : wait.current === null && (home || rows.size)) soon()
  }, [soon])
  pull.current = async () => {
    if (document.hidden || pressed.current) return
    if (wait.current) {
      // 고치는 중에는 갈아 끼우지 않고 달라졌는지만 본다: 다른 홈의 알림이나 내 저장의 메아리로 "바뀌었다"고 하지 않게
      if (wait.current !== 'edit' || !due.current.look) return
      due.current.look = false
      const r = await read()
      if (wait.current !== 'edit') return void (due.current.look = true)
      const seen = now.current.view
      if (r && seen && !r.got.unread) setOutside(!onlyGoes(keepRead(r.got, seen), seen))
      return
    }
    const { home, rows } = due.current
    due.current = { home: false, look: false, rows: new Set() }
    for (const t of rows) announceChange(t) // 듣는 카드가 저마다 제 표만 다시 읽는다. 이 탭에서만 울린다
    if (home) announceChange(NOW) // "지금" 카드의 파일도 이 알림으로 온다. 그 카드가 없으면 듣는 이가 없다
    if (!home && !(now.current.view && goesBy(now.current.view, rows))) return
    const r = await read()
    if (!r) return
    if (wait.current || pressed.current) {
      due.current.home = due.current.look = true // 읽는 사이에 고치기나 확인 창을 열었다
      return catchUp()
    }
    take(r, true)
  }
  const onWait = useCallback(
    (w: Wait) => {
      wait.current = w
      if (w === null) setOutside(false)
      catchUp()
    },
    [catchUp],
  )

  const listening = !!page && on
  useEffect(() => {
    if (!listening) return
    let first = true // 막 읽은 홈이라 처음 붙을 때는 줄을 다시 읽지 않는다
    const tell = (rows: readonly string[] | null) => {
      if (rows === null) due.current.home = due.current.look = true
      else rows.forEach((t) => due.current.rows.add(t))
      if (rows === null || rows.length) soon()
    }
    const stop = listenHome({
      onEvent: (name, data) => name !== 'sessions' && tell(name === 'home' ? null : rowsIn(data)), // sessions는 띠의 것
      // 붙을 때마다 알림이 온 것으로 친다: 끊긴 사이의 것을 놓치지 않게
      onOpen: () => {
        tell(null)
        if (!first) tell(HOME_ROW_TABLES)
        first = false
      },
      onError: () => void (first = false),
    })
    document.addEventListener('visibilitychange', catchUp)
    const down = (e: PointerEvent) => void (pressed.current = e.button === 0)
    const up = (e: Event) => {
      if (e.type === 'blur' && e.target !== window) return // 글 칸이 초점을 잃은 것
      pressed.current = false
      catchUp()
    }
    window.addEventListener('pointerdown', down, true)
    for (const e of UP) window.addEventListener(e, up, true)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', catchUp)
      window.removeEventListener('pointerdown', down, true)
      for (const e of UP) window.removeEventListener(e, up, true)
      pressed.current = false
      window.clearTimeout(timer.current)
      timer.current = undefined
      due.current = { home: false, look: false, rows: new Set() }
      asked.current++ // 떠난 뒤에 온 답은 버린다
    }
  }, [listening, soon, catchUp])

  const why = kept && kept.of === page ? kept.why : null
  const shown = useMemo(() => (view && why !== null ? { ...view, problems: [why, ...(view.problems ?? [])] } : view), [view, why])
  return { shown, reload, news, onWait, outside }
}
