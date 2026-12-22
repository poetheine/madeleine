import { startTransition, useCallback, useEffect, useRef, useState } from 'react'
import { countLines, readSessionPage } from '../api/sessions'
import { maskLine, type ViewLine } from '../model/flow'
import { append, appendNew, MAX_LINES, PAGE_LINES, type Mode, type SessionWindow } from '../model/window'
import { READ_TIMEOUT_MS } from './follow'

// 한 세션의 "읽은 창": 쪽(대화 줄 200개) 단위로 앞뒤로 늘리고, MAX_LINES를 넘으면 반대쪽을 버린다.
// 31MB 세션(대화 줄 약 4,000개)을 끝까지 이어 읽어도 화면에 들고 있는 줄은 MAX_LINES개까지 — 버린 쪽은 "앞 쪽 읽기"로 다시 받는다.
// API는 파일의 줄 번호(from)부터 앞으로만 읽는다. 그래서
//  - 뒤로 늘리기: 지금 창의 첫 줄 번호보다 조금 앞(어림한 폭)에서 읽어 그 줄 번호 앞까지만 쓴다. 모자라면 next를 따라 마저 읽는다
//  - 끝에서부터: 먼저 파일의 줄 수를 묻고(countLines — 싸다), 끝에서 어림한 폭만큼 앞에서 읽는다
// 받은 글은 곧바로 가린다(maskLine). 브라우저 저장소에 담지 않는다

type Busy = null | 'first' | 'forward' | 'backward' | 'tail'
export type QuietResult = 'new' | 'none' | 'skip' | 'fail'

// 대화 줄 하나에 파일 줄이 몇 개쯤인가 (처음 어림: 31MB 세션에서 13,417줄 중 대화 3,937 → 3.4). 읽으면서 고친다
const START_RATIO = 3.5

// protect: 끝에 새 줄을 붙일 때 버리면 안 되는 첫 줄 번호 (위를 읽는 중이면 보이는 첫 줄, 따라가는 중이면 null)
export function useSessionWindow(root: string, id: string, mode: Mode, protect: () => number | null) {
  const keep = useRef(protect)
  keep.current = protect
  const [win, setWin] = useState<SessionWindow | null>(null)
  const [busy, setBusy] = useState<Busy>('first')
  const [error, setError] = useState<string | null>(null)
  const [timing, setTiming] = useState<{ what: Busy; ms: number } | null>(null)
  const ratio = useRef(START_RATIO)
  const abort = useRef<AbortController | null>(null)
  // 가장 나중에 정한 창: 화면에 그려지기(미룬 갱신) 전에도 다음 읽기가 이것을 본다
  const latest = useRef<SessionWindow | null>(null)
  const busyRef = useRef<Busy | 'quiet'>('first')
  const loads = useRef(0)

  // 창 바꾸기 + 바쁨 풀기를 한 번의 미룰 수 있는 갱신으로 — 200줄을 그리는 동안 화면이 한 덩어리로 멈추지 않게 (React가 그리기를 잘게 나눈다).
  // 바쁨 표시는 새 창이 그려질 때 함께 풀린다 (그 사이 단추가 옛 창을 보고 눌리지 않게)
  const commit = (next: SessionWindow | null, what: Busy, ms: number) => {
    latest.current = next
    startTransition(() => {
      setWin(next)
      setTiming({ what, ms })
      setBusy(null)
    })
  }

  const learn = (fileLines: number, talkLines: number) => {
    if (fileLines > 50 && talkLines > 5) ratio.current = Math.min(20, Math.max(1, fileLines / talkLines))
  }

  // job은 새 창을 돌려준다 (바꿀 것이 없으면 undefined)
  const run = useCallback(async (what: Exclude<Busy, null>, job: (signal: AbortSignal) => Promise<SessionWindow | undefined>) => {
    // 저절로 잇는 중(quiet)이면 그것을 거두고 사람이 부탁한 읽기가 먼저
    if (busyRef.current && busyRef.current !== 'quiet' && what !== 'first') return
    abort.current?.abort()
    const ac = new AbortController()
    abort.current = ac
    busyRef.current = what
    setBusy(what)
    setError(null)
    const t0 = performance.now()
    let done = false
    try {
      const next = await job(ac.signal)
      if (!ac.signal.aborted && next) {
        commit(next, what, performance.now() - t0)
        done = true
      }
    } catch (e) {
      if (!ac.signal.aborted) setError(e instanceof Error ? e.message : '읽지 못함')
    } finally {
      if (abort.current === ac) {
        busyRef.current = null
        if (!done) setBusy(null)
      }
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // [from, before) 사이의 대화 줄을 읽는다 (before가 없으면 한 쪽만). before가 있으면 next를 따라 before까지 채운다
  const readRange = async (from: number, before: number | null, signal: AbortSignal) => {
    const out: ViewLine[] = []
    let at = from
    for (;;) {
      const page = await readSessionPage(root, id, at, before === null ? PAGE_LINES : 500, signal)
      for (const l of page.lines) if (before === null || l.line < before) out.push(maskLine(l))
      if (before === null) return { lines: out, next: page.next, end: page.end }
      if (page.next === null || page.next >= before) return { lines: out, next: page.next, end: page.end }
      at = page.next
    }
  }

  const open = (how: Mode) =>
    run('first', async (signal) => {
      if (how === 'start') {
        const r = await readRange(0, null, signal)
        return { lines: r.lines, head: 0, next: r.next, end: r.end, dropped: { front: 0, back: 0 }, added: 0, load: ++loads.current, mode: how }
      }
      // 끝에서부터: 줄 수 → 끝에서 어림 폭 앞부터 그 줄 수까지. 대화 줄이 반 쪽도 안 되면 더 앞으로
      // (그 뒤에 새로 쓰인 줄은 "새 줄 확인"으로 받는다)
      const total = await countLines(root, id, signal)
      let span = Math.ceil(PAGE_LINES * ratio.current)
      let lines: ViewLine[] = []
      let head = 0
      for (;;) {
        head = Math.max(0, total - span)
        lines = (await readRange(head, total, signal)).lines
        learn(total - head, lines.length)
        if (lines.length >= PAGE_LINES / 2 || head === 0) break
        span *= 3
      }
      if (lines.length > MAX_LINES) {
        lines = lines.slice(-MAX_LINES)
        head = lines[0].line
      }
      return { lines, head, next: null, end: total, dropped: { front: 0, back: 0 }, added: 0, load: ++loads.current, mode: how }
    })

  // 처음 쪽
  useEffect(() => {
    latest.current = null
    setWin(null)
    ratio.current = START_RATIO
    void open(mode)
    return () => abort.current?.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [root, id, mode, run])

  // 다음 쪽 (아래로)
  const forward = useCallback(() => {
    const w = latest.current
    if (!w || w.next === null) return
    const from = w.next
    void run('forward', async (signal) => {
      const r = await readRange(from, null, signal)
      const cur = latest.current
      if (!cur || cur.next !== from) return undefined
      return append(cur, r.lines, r.next, r.end)
    })
  }, [run, root, id]) // eslint-disable-line react-hooks/exhaustive-deps

  // 앞 쪽 (위로): head 앞의 대화 줄을 한 쪽쯤
  const backward = useCallback(() => {
    const w = latest.current
    if (!w || w.head === 0) return
    const head = w.head
    void run('backward', async (signal) => {
      let span = Math.ceil(PAGE_LINES * ratio.current)
      let from = Math.max(0, head - span)
      let lines = (await readRange(from, head, signal)).lines
      // 너무 적게 왔으면(도구 결과가 줄 수를 잡아먹은 구간) 더 앞에서 마저
      while (lines.length < PAGE_LINES / 2 && from > 0) {
        span *= 3
        const from2 = Math.max(0, head - span)
        lines = (await readRange(from2, from, signal)).lines.concat(lines)
        from = from2
      }
      learn(head - from, lines.length)
      const cur = latest.current
      if (!cur || cur.head !== head) return undefined
      let all = lines.concat(cur.lines)
      let next = cur.next
      let end = cur.end
      let back = cur.dropped.back
      if (all.length > MAX_LINES) {
        const cut = all.length - MAX_LINES
        all = all.slice(0, MAX_LINES)
        next = all[all.length - 1].line + 1
        end = null
        back += cut
      }
      return { ...cur, lines: all, head: from, next, end, dropped: { front: cur.dropped.front, back } }
    })
  }, [run, root, id]) // eslint-disable-line react-hooks/exhaustive-deps

  // 끝까지 읽은 뒤 새로 쓰인 줄 (지금 도는 세션)
  const refreshTail = useCallback(() => {
    const w = latest.current
    if (!w || w.next !== null || w.end === null) return
    const from = w.end
    void run('tail', async (signal) => {
      const r = await readRange(from, null, signal)
      const cur = latest.current
      if (!cur || cur.end !== from) return undefined
      return appendNew(cur, r.lines, r.next, r.end, keep.current())
    })
  }, [run, root, id]) // eslint-disable-line react-hooks/exhaustive-deps

  // 저절로 잇기: 같은 읽기를 조용히 (바쁨 · 오류를 화면에 띄우지 않는다). 다른 읽기가 도는 중이면 건너뛴다
  const readQuiet = useCallback(async (): Promise<QuietResult> => {
    const w = latest.current
    if (busyRef.current || !w || w.next !== null || w.end === null) return 'skip'
    const from = w.end
    const ac = new AbortController()
    abort.current = ac
    busyRef.current = 'quiet'
    const limit = window.setTimeout(() => ac.abort('timeout'), READ_TIMEOUT_MS)
    try {
      // 쉬는 동안 많이 쌓였으면 창 하나만큼까지 이어 읽는다
      const lines: ViewLine[] = []
      let at = from
      let r: Awaited<ReturnType<typeof readRange>>
      for (;;) {
        r = await readRange(at, null, ac.signal)
        lines.push(...r.lines)
        if (r.next === null || lines.length >= MAX_LINES) break
        at = r.next
      }
      const cur = latest.current
      if (ac.signal.aborted || !cur || cur.end !== from) return 'skip'
      if (lines.length === 0 && r.end === from) return 'none'
      const next = appendNew(cur, lines, r.next, r.end, keep.current())
      latest.current = next
      setError(null)
      startTransition(() => setWin(next))
      return 'new'
    } catch {
      return ac.signal.aborted && ac.signal.reason !== 'timeout' ? 'skip' : 'fail'
    } finally {
      window.clearTimeout(limit)
      if (abort.current === ac) busyRef.current = null
    }
  }, [root, id]) // eslint-disable-line react-hooks/exhaustive-deps

  // 끝을 다시 연다 (붙이지 못한 새 줄이 남았을 때 "새 글"을 누르면)
  const reopenEnd = useCallback(() => {
    void open('end')
  }, [run, root, id]) // eslint-disable-line react-hooks/exhaustive-deps

  return { win, busy, error, timing, forward, backward, refreshTail, readQuiet, reopenEnd }
}
