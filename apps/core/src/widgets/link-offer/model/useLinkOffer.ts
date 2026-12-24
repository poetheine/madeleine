import { useEffect, useRef, useState, type RefObject } from 'react'
import { addressesIn, canCapture, fitsCapture, type CaptureLook, type CaptureSaved, type CaptureUndone } from '@madeleine/db/capture'
import { announceChange } from '@/entities/page-data'
import type { Into } from '@/entities/situation'
import { ApiError, postJson } from '@madeleine/foundry/api'
import { useNear, type Over } from './useNear'

// 친 글 → 미리 보기 → 저장 → 되돌리기 (docs/security/security-link-capture.md LC2 · LC3 · LC9 · LC12).
// 주소가 하나 든 글만 이 PC의 서버로 간다. 서버의 까닭 글은 화면에 옮기지 않는다 — 아래의 고정된 글만
const ROAD = '/api/data/portal.links/capture'
const REST_MS = 300 // 손을 멈춘 뒤
const PASTED = 8 // 한 번에 이만큼 늘면 붙여 넣은 것 — 기다리지 않는다
const NOT_HERE = '지금은 링크로 저장할 수 없다. 메모로 남길 수 있다'
const NOT_SAVED = '저장됐는지 확인하지 못했다. 글은 칸에 그대로 있다'

const isLook = (v: unknown): v is CaptureLook => {
  const { plan, seal } = (v ?? {}) as Partial<CaptureLook>
  return typeof seal === 'string' && !!plan && Array.isArray(plan.labels) && Array.isArray(plan.fresh) && Array.isArray(plan.left) && Array.isArray(plan.situationIds) && 'how' in plan
}
const isSaved = (v: unknown): v is CaptureSaved => {
  const r = v as Partial<CaptureSaved> | null
  return r?.result === 'saved' ? typeof r.receipt === 'string' && typeof r.first === 'boolean' : r?.result === 'changed' && isLook(r)
}
async function ask<T>(path: string, body: object, is: (v: unknown) => v is T, signal?: AbortSignal): Promise<T> {
  const v = await postJson<unknown>(`${ROAD}${path}`, body, signal)
  if (!is(v)) throw new Error('답의 꼴이 다르다')
  return v
}

// 주소가 있는데 저장하지 않는 까닭 가운데 묻지 않고 아는 것
function stopOf(text: string, into: readonly string[]): string {
  if (addressesIn(text).length > 1) return '주소가 둘 이상이다. 한 번에 하나씩 저장한다'
  return fitsCapture(text, into) ? '' : '글이 길어 링크로 저장하지 않는다. 메모로 남긴다'
}

const UNDO_SAYS = {
  edited: '되돌리지 않았다. 그 뒤에 이 링크를 고쳤다',
  linked: '되돌리지 않았다. 이 링크가 키워드에 붙었다',
  gone: '더는 되돌릴 수 없다. 이미 되돌렸거나 때가 지났다. 링크 화면에서 볼 수 있다',
} as const
// 담기로 한 상황 가운데 담지 못하는 것이 있나 — 그사이 치워졌거나 없어졌다
const misses = ({ plan }: CaptureLook, ids: readonly string[]) => plan.how !== null && ids.some((id) => !plan.situationIds.includes(id) && !plan.was?.situationIds.includes(id))
const AWAY = '그사이 치워 둔 상황이라 담지 않는다'
const savedSay = ({ how, labels, fresh, situationIds }: CaptureLook['plan'], held: string) => {
  if (how === 'had' && situationIds.length) return labels.length + fresh.length ? `이미 저장한 링크에 레이블을 더하고 ${held}에 담았다` : `이미 저장한 링크를 ${held}에 담았다`
  const said = how === 'had' ? '이미 저장한 링크에 레이블을 더했다' : how === 'restored' ? '휴지통에서 되살렸다' : '링크로 저장했다'
  return situationIds.length ? `${said}. ${held}에 담았다` : said
}
const undoneSay = (d: CaptureUndone, held: string) =>
  d.result !== 'undone'
    ? UNDO_SAYS[d.result]
    : (d.how === 'had' ? (held ? `이번에 더한 것을 빼고 ${held}에서도 뺐다` : '이번에 더한 레이블을 뺐다') : `링크를 휴지통으로 옮겼다${held ? `. ${held}에서도 빠졌다` : ''}`) + (d.kept ? `. 새로 만든 레이블 ${d.kept}개는 남아 있다` : '')

export type Done = { text: string; receipt: string; emptied: boolean; into: readonly string[]; held: string } // emptied = 칸을 비웠다 · into = 켜 두었던 상황 · held = 이번에 담은 상황의 이름
type Props = {
  text: string // 지금 칸의 글
  composing: boolean // 한글을 짜 맞추는 중
  over?: Over // 목록의 자리를 빌려 선다. 없으면 자리를 늘 비워 둔다
  box: RefObject<HTMLElement | null>
  onEmpty: () => void // 저장했고 다 옮겼다 — 칸을 비운다
  onBack: (text: string) => void // 되돌렸다 — 글을 칸에 돌려놓는다
  onSaved?: (first: boolean) => void
  into: Into // 담을 상황 (docs/spec/spec-situations.md 4-2절)
}

export function useLinkOffer({ text, composing, over, box, onEmpty, onBack, onSaved, into }: Props) {
  const [seen, setSeen] = useState<(CaptureLook & { text: string; into: string }) | null>(null)
  const [say, setSay] = useState('') // 방금 일어난 일 한 줄. 글이 바뀌면 지운다
  const [done, setDone] = useState<Done | null>(null)
  const [lost, setLost] = useState('') // 되돌렸는데 칸에 새 글이 있어 넣지 못한 앞의 글 — 안내에 보인다
  const [busy, setBusy] = useState(false)
  const now = useRef(text)
  const before = useRef('')
  const working = useRef(false) // 겹친 누름
  const alive = useRef(true)
  now.current = text

  useEffect(() => {
    alive.current = true
    return () => void (alive.current = false)
  }, [])

  const near = useNear(over, box, () => setDone(null))
  const has = near && addressesIn(text).length > 0
  const stop = has ? stopOf(text, into.ids) : ''
  const settled = done !== null && !done.emptied && done.text === text // 저장했지만 옮기지 못한 글이 있어 칸에 남긴 때
  const asks = has && !stop && !composing && !settled
  const picked = into.ids.join()
  const holding = useRef(into)
  holding.current = into
  const body = (sent: string) => (picked ? { text: sent, situationIds: picked.split(',') } : { text: sent })
  useEffect(() => {
    const pasted = text.length - before.current.length >= PASTED || text === before.current // 글은 그대로이고 담을 상황만 바꿨다
    before.current = text
    if (!asks || (seen?.text === text && seen.into === picked)) return
    const cut = new AbortController()
    const timer = window.setTimeout(
      () => {
        ask('/look', body(text), isLook, cut.signal).then(
          (look) => {
            if (cut.signal.aborted) return
            setSeen({ ...look, text, into: picked })
            if (!misses(look, holding.current.ids)) return
            setSay(AWAY)
            holding.current.reload()
          },
          () => !cut.signal.aborted && setSay(NOT_HERE),
        )
      },
      pasted ? 0 : REST_MS,
    )
    return () => {
      window.clearTimeout(timer)
      cut.abort()
    }
  }, [text, asks, seen, picked]) // eslint-disable-line react-hooks/exhaustive-deps -- body는 picked로

  const said = useRef(text)
  useEffect(() => {
    if (said.current === text) return
    said.current = text
    setSay('')
    setLost('')
    // 빌린 자리는 글을 치기 시작하면, 비워 둔 자리는 다음 주소를 치면 걷는다
    if (over || addressesIn(text).length > 0) setDone((d) => (d && d.text !== text ? null : d))
  }, [text, !!over])
  // 화면이 스스로 글을 바꿀 때: 방금 한 말이 지워지지 않게
  const change = (next: string, to: () => void) => {
    said.current = next
    to()
  }

  const offer = asks && seen?.text === text ? seen : null // 지금 글의 답만 그린다. 담을 상황을 막 바꿨으면 앞의 답을 둔 채(초점이 사라지지 않게) 저장만 막는다
  const waits = offer !== null && offer.into !== picked

  async function once<T>(job: () => Promise<T>): Promise<T | undefined> {
    if (working.current) return
    working.current = true
    setBusy(true)
    try {
      return await job()
    } finally {
      working.current = false
      if (alive.current) setBusy(false)
    }
  }

  // 된 일: saved · changed(다시 보고 누른다) · failed
  const save = () =>
    once(async (): Promise<'saved' | 'changed' | 'failed'> => {
      if (!offer || waits || !canCapture(offer.plan)) return 'failed'
      const { text: sent, seal, plan } = offer
      const got = await ask('', { ...body(sent), seal }, isSaved).catch((e: unknown) => (e instanceof ApiError ? '링크로 저장하지 못했다. 글은 칸에 그대로 있다' : NOT_SAVED))
      if (typeof got !== 'string' && got.result === 'saved') announceChange('portal.links')
      if (!alive.current) return 'failed'
      if (typeof got === 'string') {
        setSay(got)
        return 'failed'
      }
      if (got.result === 'changed') {
        setSeen({ plan: got.plan, seal: got.seal, text: sent, into: picked })
        const away = misses(got, into.ids)
        if (away) into.reload()
        setSay(`그사이 ${away ? '치워 둔 상황이' : '바뀐 것이'} 있어 저장하지 않았다. 다시 보고 누른다`)
        return 'changed'
      }
      const emptied = plan.left.length === 0 && now.current === sent
      setSeen(null)
      const held = into.namesOf(plan.situationIds)
      setDone({ text: sent, receipt: got.receipt, emptied, into: into.ids, held })
      setSay(savedSay(plan, held))
      if (emptied) into.set(null)
      if (emptied) change('', onEmpty)
      onSaved?.(got.first)
      return 'saved'
    })

  const undo = () =>
    once(async () => {
      if (!done) return
      const got = await ask('/undo', { receipt: done.receipt }, (v): v is CaptureUndone => typeof (v as CaptureUndone | null)?.result === 'string').catch(() => null)
      if (!got || got.result === 'undone' || got.result === 'gone') announceChange('portal.links')
      if (!alive.current) return
      if (!got) return setSay('되돌렸는지 확인하지 못했다. 되돌리기를 다시 누르거나 링크 화면에서 본다')
      setDone(null)
      setSeen(null)
      // gone: 되돌리기는 됐는데 답만 끊겼을 수 있다 — 친 글은 어느 쪽이든 돌려준다
      const back = (got.result === 'undone' || got.result === 'gone') && done.emptied
      setSay(undoneSay(got, done.held) + (back && now.current !== '' ? '. 칸에 새 글이 있어 앞의 글은 아래에 둔다' : ''))
      if (back && now.current !== '') setLost(done.text)
      if (back && now.current === '') {
        into.set(done.into)
        change(done.text, () => onBack(done.text))
      }
    })

  return { offer, waits, stop: settled ? '' : stop, say: near || done ? say : '', lost: near || done ? lost : '', done, busy, save, undo }
}
