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

// 카드에서 누른 것을 보내는 중인 문서 (model/checks.ts). 문서마다 하나씩이고, 읽는 쪽은 다 보낸 뒤를 읽는다
const writing = new Map<string, Promise<unknown>>()
export async function inTurn<T>(name: string, work: () => Promise<T>): Promise<T> {
  while (writing.has(name)) await writing.get(name)
  const run = work()
  writing.set(name, run.catch(() => {}))
  try {
    return await run
  } finally {
    writing.delete(name)
  }
}

export async function getDocument(name: string, signal?: AbortSignal): Promise<DocView> {
  while (writing.has(name)) await writing.get(name)
  const a = await ask(name, { headers: { Accept: 'application/json' }, signal })
  if (a.status !== 200 || !isView(a.body)) throw new Error(whyOf(a))
  return a.body
}

// changed = 본 것과 지금 파일이 다르다 (now = 지금). 저장되지 않았다. sure = 저장되지 않은 것이 분명하다 (아니면 적혔는지 모른다)
export type DocPutResult = { state: 'saved'; saved: DocSaved } | { state: 'changed'; now: DocView } | { state: 'failed'; why: string; sure: boolean }
export async function putDocument(name: string, text: string, base: string | null): Promise<DocPutResult> {
  let a: Answer
  try {
    a = await ask(name, { method: 'PUT', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify({ text, base }) })
  } catch {
    return { state: 'failed', why: 'API에 닿지 못했다', sure: false }
  }
  const { print, editedAt, now } = a.body
  if (a.status === 200 && typeof print === 'string' && typeof editedAt === 'string') return { state: 'saved', saved: { print, editedAt } }
  if (a.status === 409 && isView(now)) return { state: 'changed', now }
  return { state: 'failed', why: a.status === 200 ? '저장되었는지 알 수 없는 답이 왔다' : whyOf(a), sure: a.status === 404 || (a.status >= 400 && typeof a.body.detail === 'string') }
}
