import type { PrintImage } from '@schemas/card-look'
import type { HomeCard, HomeView } from '@schemas/home-cards'
import { useRef, useState } from 'react'
import { answerHome, readHome, saveHome, undoHome, type Answer, type Reply, type Saved } from '../api/home'
import type { RawCard } from './decl'
import type { Words } from './words'
import { begin, cardIn, clashes, hiddenTitle, opsOf, rebase, untouched, type Clash, type HomeRead, type Start, type Work } from './edit'

// 고치는 한 판의 상태와 서버와의 주고받기. 끝내기 때 한 번에 저장하고, 안 되면 손댄 것을 그대로 지닌 채 까닭을 보인다
export type Session = { start: Start; work: Work; past: Work[] }
export type Trouble = { reasons: string[]; again: boolean } // again = 파일이 바뀌었을 수 있다 → 다시 읽기를 권한다

type Deps = {
  at: string // 저장하는 길 (../api/home.ts)
  words: Words
  gone?: string // 그 길이 없다고 할 때(404)의 글. 고치던 것은 그대로 지닌다 (docs/security/security-free-pages.md FP16)
  view: HomeView
  sectionsOf: (v: HomeView) => HomeCard[] // 그릴 카드 (맡지 않는 영역은 빼고)
  toCard: (raw: RawCard) => HomeCard
  maxRows: (c: HomeCard) => number | undefined
  memo: boolean // 메모 자리가 있는 판인가
  reload: () => Promise<HomeView | null> // 홈을 다시 읽는다. null = 못 읽음
}
export const seenOf = (v: HomeView) => v.seen ?? 'none'

export function useHomeEdit({ at, words, gone, view, sectionsOf, toCard, maxRows, memo, reload }: Deps) {
  const [session, setSession] = useState<Session | null>(null)
  const [busy, setBusy] = useState(false) // 답을 기다리는 동안 — 그사이 손댄 것은 답이 오면 사라지므로 화면이 듣지 않는다
  const running = useRef(false) // 그려지기 전에 또 누른 것까지 막는다
  const [trouble, setTrouble] = useState<Trouble | null>(null)
  const [undoSeen, setUndoSeen] = useState<string | null>(null) // 마지막 저장 하나를 되돌릴 수 있을 때의 지문
  const [over, setOver] = useState<HomeRead | null>(null) // 카드가 한도를 넘친 파일 — 지우기만 된다

  const fail = (r: Extract<Reply<unknown>, { ok: false }>) => setTrouble({ reasons: gone && r.status === 404 ? [gone] : r.reasons, again: r.status === 409 })
  const run = async <T,>(job: () => Promise<T>): Promise<T | undefined> => {
    if (running.current) return
    running.current = true
    setBusy(true)
    try {
      return await job()
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  // 날것과 화면의 홈이 같은 파일에서 온 것일 때까지 (그사이 바뀌었으면 화면을 다시 읽는다)
  const readBoth = async (from: HomeView): Promise<{ view: HomeView; read: HomeRead } | null> => {
    let now = from
    for (let n = 0; n < 3; n++) {
      const r = await readHome(at)
      if (!r.ok) return fail(r), null
      if (!r.body.writable) {
        if (r.body.removeOnly) setOver(r.body)
        return setTrouble({ reasons: [r.body.why ?? '이 파일은 화면에서 고칠 수 없다'], again: false }), null
      }
      if (r.body.seen === seenOf(now)) return { view: now, read: r.body }
      const next = await reload()
      if (!next) break
      now = next
    }
    return setTrouble({ reasons: [`${words.of} 다시 읽지 못했다`], again: true }), null
  }
  const startOf = (b: { view: HomeView; read: HomeRead }) => begin(b.view, sectionsOf(b.view), b.read, maxRows, memo)
  // 새로 읽은 것 위에 손댄 것을 다시 얹는다. 지나온 걸음도 함께 옮긴다 — 거절된 것 하나를 되돌려 빠져나올 수 있게.
  // 돌려주는 것 = 나도 손대고 파일에서도 바뀐 것 (사람 말)
  const rejoin = async (from: HomeView, s: Session): Promise<string[] | null> => {
    const both = await readBoth(from)
    if (!both) return null
    const start = startOf(both)
    const move = (w: Work) => rebase(s.start, w, start, toCard, maxRows)
    const work = move(s.work)
    // 옮기고 나니 같아진 걸음은 뺀다 (눌러도 아무 일이 없는 되돌리기가 생기지 않게)
    const past = s.past.map(move).filter((w, i, all) => JSON.stringify(opsOf(start, w)) !== JSON.stringify(opsOf(start, all[i + 1] ?? work)))
    setSession({ start, work, past })
    const word = (c: Clash) => (c.what === '배치' ? '배치' : `${c.what} "${c.what === '지운' ? (s.start.shown[c.id]?.title ?? hiddenTitle(s.start, s.work, c.id, toCard)) : hiddenTitle(s.start, s.work, c.id, toCard)}"`)
    return clashes(s.start, s.work, start).map(word)
  }
  const saved = (r: Saved) => setUndoSeen(r.undo ? r.seen : null)

  return {
    session,
    busy,
    trouble,
    over,
    canUndoSave: undoSeen !== null,
    clearTrouble: () => setTrouble(null),
    // 지금 홈에 선 카드 하나 (고치는 중)
    card: (id: string) => (session ? cardIn(session.start, session.work, id, toCard) : undefined),
    hiddenTitle: (id: string) => (session ? hiddenTitle(session.start, session.work, id, toCard) : id),
    begin: (first: () => Promise<void>) =>
      run(async () => {
        setTrouble(null)
        setOver(null)
        await first()
        const both = await readBoth(view)
        if (!both) return false
        const start = startOf(both)
        setSession({ start, work: untouched(start), past: [] })
        return true
      }),
    commit: (work: Work) => setSession((s) => s && { ...s, work, past: [...s.past, s.work] }),
    stepBack: () => setSession((s) => (s?.past.length ? { ...s, work: s.past.at(-1)!, past: s.past.slice(0, -1) } : s)),
    cancel: () => {
      setSession(null)
      setTrouble(null)
    },
    // 끝내기. 돌려주는 글 = 어떻게 됐나. 안 되면 null (trouble에 까닭)
    finish: () =>
      run(async (): Promise<string | null> => {
        if (!session) return null
        setTrouble(null)
        const ops = opsOf(session.start, session.work)
        if (!ops.length) return setSession(null), '바뀐 것이 없어 저장하지 않았다'
        const r = await saveHome(at, session.start.read.seen, ops)
        if (!r.ok) return fail(r), null
        saved(r.body)
        const next = await reload()
        setSession(null)
        return [next ? '저장했다' : `저장했다. ${words.of} 다시 읽지 못했으니 새로 고친다`, !r.body.confirmed && '확인 기록은 쓰지 못해 확인 안 한 카드로 보일 수 있다'].filter(Boolean).join(' — ')
      }),
    // 그사이 파일이 바뀌었을 때: 손댄 것을 지닌 채 다시 읽는다
    readAgain: () =>
      run(async (): Promise<string | null> => {
        setTrouble(null)
        const fresh = await reload()
        if (!fresh) return setTrouble({ reasons: [`${words.of} 다시 읽지 못했다`], again: true }), null
        if (!session) return '다시 읽었다'
        const both = await rejoin(fresh, session)
        return both && `다시 읽었다. 고치던 것은 그대로다${both.length ? ` — 파일에서도 바뀐 것: ${both.join(' · ')}. 끝내면 지금 화면의 것으로 저장된다` : ''}`
      }),
    undoSave: () =>
      run(async (): Promise<string | null> => {
        if (undoSeen === null) return null
        setTrouble(null)
        const r = await undoHome(at, undoSeen)
        setUndoSeen(null)
        if (!r.ok) return fail(r), null
        await reload()
        return '마지막 저장을 되돌렸다'
      }),
    // 카드 하나의 확인. seen = 그 카드의 글을 보인 때의 지문 — 새로 읽은 지문으로 바꿔 보내지 않는다 (V1). fresh = 다시 읽은 홈 (못 읽으면 null)
    answer: (a: Answer, id: string, seen: string, pictures?: readonly PrintImage[]) =>
      run(async () => {
        const r = await answerHome(at, a, seen, id, pictures)
        const fresh = await reload()
        if (r.ok) saved(r.body)
        if (session && fresh) await rejoin(fresh, session)
        return { reasons: r.ok ? [] : gone && r.status === 404 ? [gone] : r.reasons, ok: r.ok, fresh }
      }),
    // 저장소의 기본 카드 하나 (고치는 중이 아니면 이때 읽는다)
    baseOf: async (id: string) => {
      const base = session?.start.read.base ?? (await readHome(at).then((r) => (r.ok ? r.body.base : [])))
      return base?.find((b) => b.id === id)
    },
    // 넘친 파일에서 카드 하나 지우기 (바로 저장)
    removeOver: (id: string) =>
      run(async (): Promise<string | null> => {
        if (!over) return null
        const r = await saveHome(at, over.seen, [{ op: 'card-remove', id }])
        if (!r.ok) return fail(r), null
        saved(r.body)
        await reload()
        const again = await readHome(at)
        setOver(again.ok && again.body.removeOnly ? again.body : null)
        setTrouble(again.ok && again.body.removeOnly ? { reasons: [again.body.why ?? ''], again: false } : null)
        return '지우고 저장했다'
      }),
  }
}
export type HomeEdit = ReturnType<typeof useHomeEdit>
