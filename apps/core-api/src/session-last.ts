// 세션의 마지막 글 하나: 커맨드 센터의 탭이 읽는다 (docs/plan/plan-command-center.md, 조건은 docs/security/security-vscode-relay.md 13절).
// 모든 페이지에 뜨는 글이라 기록 화면보다 좁다: 누가 썼는지 확실한 글만, 가린 뒤에 자르고, 파일 끝만 읽고, 기억하지 않는다
import type { FileHandle } from 'node:fs/promises'
import { hasBadChar } from '@madeleine/db/links'
import { cutBeforeMask, maskSecrets } from '@madeleine/db/secrets'
import type { Road } from '@madeleine/gate'
import { FLAGS, MAX_PART, openSession, sameId, type SessionLine, type SessionPart, type SessionSource, sessionFile, TAIL_BYTES, toLine } from './sessions.ts'

export interface LastWords {
  who: 'human' | 'assistant'
  ts: string | null
  text: string // 한 줄
}

const LAST_MAX = 200 // 글자(코드 포인트)

// 사람이나 어시스턴트가 쓰지 않은 글의 머리: 명령 · 셸 · 시스템이 끼운 것
export const MADE = /^\s*<(?:command-|bash-|local-command-|system-reminder|task-notification)/
export const PASTE_TAGS = /^[^\S\n]*<\/?pasted_content id="[0-9A-Za-z_-]+">[^\S\n]*$/gm

// 보이지 않는 글자. 빈칸 · 줄바꿈 갈래는 아래에서 한 칸으로 접으므로 여기서 빼지 않는다 (U+FEFF는 빈칸이 아니다)
const unseen = (ch: string) => !/[^\S\uFEFF]/.test(ch) && (hasBadChar(ch) || /\p{Cs}/u.test(ch))

// 보이지 않는 글자를 뺀 바로 다음이 가림이다: 끼어 있으면 토큰이 꼴을 잃어 지나치거나 뒤쪽 조각이 남고, 먼저 자르거나 줄을 이으면 토큰의 앞부분이 꼴을 잃고 남는다
function clean(p: SessionPart): string {
  const raw = p.text ?? ''
  const seen = Array.from(raw.slice(0, MAX_PART), (ch) => (unseen(ch) ? '' : ch)).join('')
  let text = maskSecrets(seen).text
  if (raw.length > MAX_PART) text = text.replace(/(?<!\S)\S+$/, '') // 긴 조각이 잘린 자리의 낱말은 토큰의 앞부분일 수 있다
  return text.replace(PASTE_TAGS, '').replace(/\s+/g, ' ')
}

function wordsOf(o: Record<string, unknown>, line: SessionLine): LastWords | null {
  if (FLAGS.some((f) => o[f])) return null
  const sure = line.type === 'assistant' || line.queued === 'human' || (line.type === 'user' && (o.origin as { kind?: unknown } | null | undefined)?.kind === 'human')
  if (!sure || line.parts.some((p) => p.kind === 'tool_result')) return null
  const said = line.parts.filter((p) => p.kind === 'text' && !MADE.test(p.text ?? ''))
  // 자르기 바로 앞에 한 번 더: 꼬리표를 빼고 조각을 이은 뒤에 생긴 꼴
  const chars = Array.from(maskSecrets(said.map(clean).join(' ').replace(/ +/g, ' ').trim()).text)
  if (chars.length === 0) return null
  const text = chars.length > LAST_MAX ? `${chars.slice(0, cutBeforeMask(chars, LAST_MAX)).join('').trimEnd()}…` : chars.join('')
  const at = Date.parse(line.ts ?? '')
  return { who: line.type === 'assistant' ? 'assistant' : 'human', ts: Number.isNaN(at) ? null : new Date(at).toISOString(), text }
}

// 열린 파일의 끝 TAIL_BYTES 안에서만 찾는다. 없으면 null (그 앞에 있을 수 있다)
export async function lastWords(fh: FileHandle): Promise<LastWords | null> {
  const { size } = await fh.stat()
  const start = Math.max(0, size - TAIL_BYTES)
  const buf = Buffer.alloc(size - start)
  const { bytesRead } = await fh.read(buf, 0, buf.length, start)
  const tail = buf.subarray(0, bytesRead)
  const from = start > 0 ? tail.indexOf(10) + 1 : 0 // 앞이 잘린 줄
  const to = tail.lastIndexOf(10) // 뒤는 쓰는 중인 줄
  if (to < from) return null
  let last: LastWords | null = null
  const seen = new Map<string, boolean>() // 기록 읽기(readSession)와 같은 규칙: 도중 글과 user 줄이 같은 id면 먼저 온 것만
  for (const raw of tail.subarray(from, to).toString('utf-8').split('\n')) {
    let o: unknown
    try {
      o = JSON.parse(raw)
    } catch {
      continue
    }
    if (!o || typeof o !== 'object') continue
    const line = toLine(0, o as Record<string, unknown>)
    if (!line) continue
    const same = sameId(o as Record<string, unknown>)
    if (same) {
      const before = seen.get(same.id)
      if (before !== undefined && before !== same.queued) continue
      seen.set(same.id, same.queued)
    }
    last = wordsOf(o as Record<string, unknown>, line) ?? last
  }
  return last
}

const LAST_PATH = /^\/api\/agents\/sessions\/[^/]+\/[^/]+\/last$/
export const isLastRoute = (method: string, path: string) => method === 'GET' && LAST_PATH.test(path)
export const LAST_READ_REASON = '세션의 마지막 글은 이 화면에서 연 것만 받는다 (Sec-Fetch-Site: same-origin)'
export const LAST_OFF_REASON = '이 사이트는 세션의 마지막 글을 열지 않는다' // 여는 때는 session-source.ts가 정한다
export const lastDenyReason = (open: boolean, secFetchSite: string | undefined) => (secFetchSite !== 'same-origin' ? LAST_READ_REASON : open ? null : LAST_OFF_REASON)

export function mountLastWords(app: Road, source: SessionSource, open: () => boolean) {
  const head = { 'Cache-Control': 'no-store' }
  app.get('/agents/sessions/:root/:id/last', async (c) => {
    if (!open()) return c.json({ detail: LAST_OFF_REASON }, 403, head)
    if (source.kind === 'off') return c.json({ detail: '꺼져 있음' }, 404, head)
    try {
      const { projects, roots } = await source.places()
      const file = await sessionFile(projects, roots, c.req.param('root'), c.req.param('id'))
      if (Array.isArray(file)) return c.json({ detail: file[1] }, file[0], head)
      const fh = await openSession(file)
      if (!fh) return c.json({ detail: '파일이 아님' }, 400, head)
      try {
        return c.json(await lastWords(fh), 200, head)
      } finally {
        await fh.close().catch(() => {})
      }
    } catch {
      // 경로 · 글이 든 오류 글은 내보내지 않는다
      return c.json({ detail: '읽지 못함' }, 500, head)
    }
  })
}
