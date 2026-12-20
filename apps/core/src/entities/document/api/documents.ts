import type { DocSaved, DocView } from '@madeleine/db/documents'

// 문서 하나를 읽고 저장한다. 글이 오가는 길은 여기뿐이다. 오류 글에 글이나 주소를 싣지 않는다
const at = (name: string) => `/api/documents/${encodeURIComponent(name)}`
type Answer = { status: number; body: Record<string, unknown> }

async function ask(name: string, init: RequestInit): Promise<Answer> {
  const r = await fetch(at(name), { cache: 'no-store', ...init })
  const body: unknown = await r.json().catch(() => null)
  return { status: r.status, body: typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {} }
}
const whyOf = ({ status, body }: Answer) => (status === 404 ? 'API가 아직 문서를 모른다. API를 다시 켜면 열린다' : typeof body.detail === 'string' ? body.detail : `API가 ${status}로 답했다`)
const isView = (v: unknown): v is DocView => {
  const o = v as { state?: unknown; text?: unknown; print?: unknown } | null
  return o?.state === 'none' || o?.state === 'unreadable' || (o?.state === 'ready' && typeof o.text === 'string' && typeof o.print === 'string')
}

export async function getDocument(name: string, signal?: AbortSignal): Promise<DocView> {
  const a = await ask(name, { headers: { Accept: 'application/json' }, signal })
  if (a.status !== 200 || !isView(a.body)) throw new Error(whyOf(a))
  return a.body
}

// changed = 본 것과 지금 파일이 다르다 (now = 지금). 저장되지 않았다
export type DocPutResult = { state: 'saved'; saved: DocSaved } | { state: 'changed'; now: DocView } | { state: 'failed'; why: string }
export async function putDocument(name: string, text: string, base: string | null): Promise<DocPutResult> {
  let a: Answer
  try {
    a = await ask(name, { method: 'PUT', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify({ text, base }) })
  } catch {
    return { state: 'failed', why: 'API에 닿지 못했다' }
  }
  const { print, editedAt, now } = a.body
  if (a.status === 200 && typeof print === 'string' && typeof editedAt === 'string') return { state: 'saved', saved: { print, editedAt } }
  if (a.status === 409 && isView(now)) return { state: 'changed', now }
  return { state: 'failed', why: a.status === 200 ? '저장되었는지 알 수 없는 답이 왔다' : whyOf(a) }
}
