import type { PictureFacts } from '../model/types'

// 스레드의 그림 하나 (GET만, apps/core-api/src/session-media). 열쇠 머리가 붙어야 해서 <img src>가 아니라 fetch로 받는다
export interface PicturePlace {
  line: number
  part: number
  n: number
  mark: string
}
type Big = Partial<Pick<PictureFacts, 'size' | 'w' | 'h'>> // 가로세로는 그것이 한도를 넘었을 때만
export type PictureAnswer =
  | { state: 'ok'; blob: Blob; facts: PictureFacts }
  | { state: 'same' } // 들고 있는 판 그대로
  | { state: 'gone' | 'broken' | 'moved' | 'failed' } // moved = 기록이 바뀌었다 · failed = 서버가 읽지 못했다
  | ({ state: 'big' } & Big)

// 이 형식만 blob: 주소로 만든다 — blob:은 우리 출처로 열리므로 글 파일(HTML · SVG)이 섞이면 안 된다 (docs/security/security-thread-media.md TM8)
const TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif'])
const BY_STATUS: Record<number, 'gone' | 'moved' | 'broken'> = { 404: 'gone', 409: 'moved', 422: 'broken' }

// have = 들고 있는 판. 그대로면 바이트를 다시 받지 않는다
export async function readPicture(root: string, id: string, at: PicturePlace, have: string | null, signal: AbortSignal): Promise<PictureAnswer> {
  const path = `/api/agents/sessions/${encodeURIComponent(root)}/${encodeURIComponent(id)}/media/${at.line}/${at.part}/${at.n}?mark=${encodeURIComponent(at.mark)}`
  const r = await fetch(path, { cache: 'no-store', signal, headers: have === null ? undefined : { 'If-None-Match': `"${have}"` } })
  if (r.status === 304) return { state: 'same' }
  if (r.status === 413) return { state: 'big', ...(await r.json().then(({ size, w, h }: Big) => ({ size, w, h }), () => ({}))) }
  if (!r.ok) return { state: BY_STATUS[r.status] ?? 'failed' }
  if (!TYPES.has(r.headers.get('content-type') ?? '')) return { state: 'broken' }
  const facts = JSON.parse(r.headers.get('x-picture') ?? 'null') as PictureFacts | null
  return facts ? { state: 'ok', blob: await r.blob(), facts } : { state: 'failed' }
}
