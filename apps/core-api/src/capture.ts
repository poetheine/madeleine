// 친 주소를 링크로 저장하는 길 셋 (이슈 #127 · #145, docs/security/security-link-capture.md LC1 · LC9 · LC12):
// 앞의 둘은 situationIds를 함께 받을 수 있다 — 담을 상황 (#196, docs/security/security-situations.md SI14). 담을 것도 계획과 봉인에 들어 본 것과 저장되는 것이 같다
//   POST /api/data/portal.links/capture/look { text } — 이렇게 저장된다 + 봉인. 아무것도 바꾸지 않는다 (글을 주소에 싣지 않으려 POST다)
//   POST /api/data/portal.links/capture { text, seal } — 저장. 본 것과 다르면 아무것도 바꾸지 않고 새 계획을 준다
//   POST /api/data/portal.links/capture/undo { receipt } — 방금 한 저장을 되돌린다
// 친 글 · 주소 · 레이블 이름을 오류 답과 터미널에 싣지 않는다 — 길 안에서 모든 오류를 잡아 고정 낱말만 낸다
import { randomUUID } from 'node:crypto'
import { CAPTURE_BODY_MAX, lookCapture, NO_SITUATIONS, parseSituationIds, saveCapture, undoCapture, type CaptureTrace, type Db, type SituationStates } from '@madeleine/db'
import type { Road } from '@madeleine/gate'
import type { Context } from 'hono'
import { errorDetail } from './error-detail.ts'
import { readCapped } from './gate/read-capped.ts'

const KEEP = 20
const KEEP_MS = 10 * 60_000
const SEAL = /^[0-9a-f]{64}$/

type Receipt = { id: string; trace: CaptureTrace; at: number }
// 영수증 → 되돌릴 것. 서버의 기억에만 있어 껐다 켜면 없어진다
export function receipts(now: () => number = Date.now) {
  let kept: Receipt[] = []
  const add = (r: Receipt) => void (kept = [...kept, r].sort((a, b) => a.at - b.at).slice(-KEEP))
  return {
    give(trace: CaptureTrace): string {
      const id = randomUUID()
      add({ id, trace, at: now() })
      return id
    },
    // 한 번 꺼내면 버린다
    take(id: string): Receipt | null {
      const hit = kept.find((r) => r.id === id)
      kept = kept.filter((r) => r !== hit)
      return hit && now() - hit.at < KEEP_MS ? hit : null
    },
    // 되돌리다 오류가 났으면 도로 넣는다. 때는 처음 준 때 그대로
    back: add,
  }
}

export function mountCapture(road: Road, db: Db, states: SituationStates = NO_SITUATIONS, book = receipts()) {
  const answer = (c: Context, body: object, status: 200 | 400 | 413 | 500 = 200) => c.json(body, status, { 'Cache-Control': 'no-store' })

  // 본문 = 적은 칸만, 모두 글. into면 situationIds도
  const open =
    <K extends string>(keys: readonly K[], run: (body: Record<K, string>, ids: string[]) => Promise<object>, into = false) =>
    async (c: Context) => {
      const raw = await readCapped(c.req.raw, CAPTURE_BODY_MAX)
      if (raw === null) return answer(c, { detail: '글이 너무 길다' }, 413)
      let body: unknown = null
      try {
        body = JSON.parse(raw)
      } catch {
        // 아래에서 400
      }
      let ids: string[] = []
      if (into && typeof body === 'object' && body !== null && Object.hasOwn(body, 'situationIds')) {
        const { situationIds, ...rest } = body as Record<string, unknown>
        try {
          ids = parseSituationIds(situationIds)
        } catch (e) {
          return answer(c, { detail: (e as Error).message }, 400)
        }
        body = rest
      }
      const isBody = (v: unknown): v is Record<K, string> => typeof v === 'object' && v !== null && !Array.isArray(v) && Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k) && typeof (v as Record<string, unknown>)[k] === 'string')
      if (!isBody(body)) return answer(c, { detail: `본문은 { ${keys.join(', ')} }` }, 400)
      try {
        return answer(c, await run(body, ids))
      } catch (e) {
        console.error(`링크 저장 길: ${errorDetail(e)}`)
        return answer(c, { detail: '링크로 저장하는 일이 되지 않았다' }, 500)
      }
    }

  road.post('/data/portal.links/capture/look', open(['text'], ({ text }, ids) => lookCapture(db, text, { ids, states }), true))
  road.post(
    '/data/portal.links/capture',
    open(['text', 'seal'], async ({ text, seal }, ids) => {
      const done = await saveCapture(db, text, SEAL.test(seal) ? seal : '', { ids, states })
      return done.result === 'saved' ? { result: 'saved', first: done.first, receipt: book.give(done.trace) } : done
    }, true),
  )
  road.post(
    '/data/portal.links/capture/undo',
    open(['receipt'], async ({ receipt }) => {
      const hit = book.take(receipt)
      if (!hit) return { result: 'gone' }
      return undoCapture(db, hit.trace).catch((e: unknown) => {
        book.back(hit)
        throw e
      })
    }),
  )
}
