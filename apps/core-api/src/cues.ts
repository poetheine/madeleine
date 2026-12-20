// GET /api/cues — Cue로 읽기 (이슈 #116 덩이 3, docs/plan/plan-cue-store.md 4-4절, docs/security/security-cue-store.md C7 ~ C10 · C14)
// ?type=keyword,link · ?persona=ceo · ?labels=1,2 → Cue[] (고친 때 최근 것부터). 읽기만 — 쓰기는 지금처럼 표마다 데이터 길.
// - server.ts의 문(Host · 읽기 전용 막이) 뒤의 보통 GET이다. 문을 길 안에만 두는 갈래(gate/assemble.ts INSIDE_ROUTES)에 넣지 않는다 (C7)
// - 물음 값이 틀리면 400, 까닭에 받은 값을 넣지 않는다 (C8 · C14 — cue.ts parseCueQuery)
// - 자리 메모도 다른 타입과 같이 두 사이트 모두에서 낸다 (plan-cue-store.md 11-6의 26 (나) — C5 · C6을 풂)
// - 렌즈 · 레이블은 보기 거르기 — 화면 scopeTo와 같은 함수 (C10, cue.ts lensShows · linkShows)
// read는 server.ts가 listCues(db, …)로, 시험은 지어낸 저장소로 넘긴다
import { parseCueQuery, type Cue, type CueQuery } from '@madeleine/db/cue'
import type { Road } from '@madeleine/gate'

export type CueReader = (q: CueQuery) => Promise<Cue[]>

export function mountCues(app: Road, read: CueReader) {
  app.get('/cues', async (c) => {
    const parsed = parseCueQuery({ type: c.req.queries('type'), persona: c.req.queries('persona'), labels: c.req.queries('labels') })
    if (!parsed.ok) return c.json({ detail: parsed.reason }, 400)
    return c.json(await read(parsed.query))
  })
}
