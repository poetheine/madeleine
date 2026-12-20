// 문서 길 (docs/spec/spec-document-card.md 3절 · docs/security/security-documents.md DC1 · DC2 · DC6 · DC7):
//   GET /api/documents/<이름> — 글 · 지문 · 고친 때. 없으면 { state: 'none' }, 못 읽으면 { state: 'unreadable', why }
//   PUT /api/documents/<이름> — { text, base }. 본 것과 지금이 다르면 409와 지금의 상태(now)
// 문은 ../parts/documents.ts: 쓰는 사이트의 화면에서 온 것만. 개발 사이트에는 폴더의 자리를 주지 않는다.
// 답과 터미널에 절대 경로를 싣지 않고, 터미널에는 문서의 이름도 남기지 않는다. 글이 실리는 것은 GET의 답과 409의 now뿐이다
import { DOC_BODY_MAX, DOC_NAME_HINT, isDocName, parseDocPut } from '@madeleine/db/documents'
import { codeOf, MakeStop, type Mine } from '@madeleine/db/safe-files'
import { readCapped, type Ask, type PartSite, type Road } from '@madeleine/gate'
import { readDocument, saveDocument } from './store.ts'

const PATH = /^\/api\/documents\/([^/]+)$/
export const isDocumentRoute = (method: string, path: string) => (method === 'GET' || method === 'PUT') && isDocName(PATH.exec(path)?.[1])

export const DOC_OFF_REASON = '이 사이트는 문서를 열지 않는다 (쓰는 사이트만)'
export const DOC_READ_REASON = '문서는 이 화면에서 연 것만 받는다 (Sec-Fetch-Site: same-origin)'

// mine이 없으면 닫힌 것
export type DocumentSetup = { mine: Mine | undefined }
export const documentSetupOf = (site: Pick<PartSite, 'id'>, make: () => Mine): DocumentSetup => ({ mine: site.id === 'author' ? make() : undefined })

export function documentDenyReason({ mine }: DocumentSetup, site: PartSite, ask: Ask): string | null {
  if (!mine) return DOC_OFF_REASON
  if (ask.method !== 'GET') return site.pressed(ask)
  return ask.secFetchSite === 'same-origin' ? null : DOC_READ_REASON
}

const NO_STORE = { 'Cache-Control': 'no-store' }
const failed = (what: string, e: unknown) => `${what}${/^[A-Z0-9]{2,20}$/.test(codeOf(e)) ? ` (${codeOf(e)})` : ''}`

export function mountDocuments(road: Road, { mine }: DocumentSetup) {
  road.get('/documents/:name', (c) => {
    if (!mine) return c.json({ detail: DOC_OFF_REASON }, 403, NO_STORE)
    const name = c.req.param('name')
    if (!isDocName(name)) return c.json({ detail: `문서의 이름은 ${DOC_NAME_HINT}` }, 404, NO_STORE)
    try {
      return c.json(readDocument(mine, name), 200, NO_STORE)
    } catch (e) {
      return c.json({ detail: failed('문서를 읽지 못했다', e) }, 500, NO_STORE)
    }
  })

  road.put('/documents/:name', async (c) => {
    if (!mine) return c.json({ detail: DOC_OFF_REASON }, 403, NO_STORE)
    const name = c.req.param('name')
    if (!isDocName(name)) return c.json({ detail: `문서의 이름은 ${DOC_NAME_HINT}` }, 404, NO_STORE)
    if (!/^application\/json\s*(;|$)/i.test(c.req.header('content-type') ?? '')) return c.json({ detail: 'application/json만 받는다' }, 415, NO_STORE)
    const raw = await readCapped(c.req.raw, DOC_BODY_MAX)
    if (raw === null) return c.json({ detail: '본문이 너무 크다' }, 413, NO_STORE)
    let body: unknown
    try {
      body = JSON.parse(raw)
    } catch {
      return c.json({ detail: '본문이 JSON이 아니다' }, 400, NO_STORE)
    }
    const put = parseDocPut(body)
    if (!put.ok) return c.json({ detail: put.why }, put.status, NO_STORE)
    // 여기부터 답까지 기다리지 않는다 — 다른 저장이 끼어들지 못한다
    try {
      const r = saveDocument(mine, name, put.value)
      return r.state === 'saved' ? c.json(r.now, 200, NO_STORE) : c.json({ detail: '연 뒤에 파일이 바뀌었다. 덮지 않았다', now: r.now }, 409, NO_STORE)
    } catch (e) {
      if (e instanceof MakeStop) return c.json({ detail: e.message }, e.status as 409, NO_STORE)
      return c.json({ detail: failed('문서를 저장하지 못했다', e) }, 500, NO_STORE)
    }
  })
}
