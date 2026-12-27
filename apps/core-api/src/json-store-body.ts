// 상황 · 만든 페르소나를 쓰는 길의 본문과 답 (situations.ts · personas.ts). 본문은 application/json · 16KB · 아는 칸만. 까닭에 받은 글을 싣지 않는다
import { EditError, situationTextProblem } from '@madeleine/db'
import { readCapped } from '@madeleine/gate'
import type { Context } from 'hono'
import { StoreError } from './json-store.ts'

export const NO_STORE = { 'Cache-Control': 'no-store' }

const BODY_MAX = 16 * 1024
export class BodyError extends Error {
  status: 400 | 413 | 415
  constructor(status: 400 | 413 | 415, message: string) {
    super(message)
    this.status = status
  }
}
export async function bodyOf(c: Context): Promise<unknown> {
  if (!/^application\/json\s*(;|$)/i.test(c.req.header('content-type') ?? '')) throw new BodyError(415, 'application/json만 받는다')
  const raw = await readCapped(c.req.raw, BODY_MAX)
  if (raw === null) throw new BodyError(413, '본문이 너무 크다 (16KB까지)')
  try {
    return JSON.parse(raw)
  } catch {
    throw new BodyError(400, '본문이 JSON이 아니다')
  }
}

export type Body = Record<string, unknown>
export function only(body: Body, keys: readonly string[]) {
  if (Object.keys(body).some((k) => !keys.includes(k))) throw new EditError(400, `받는 칸은 ${keys.join(' · ')}뿐이다`)
}
// 이름 · 배지. 앞뒤 빈칸을 떼고 NFC로
export function textOf(body: Body, key: 'label' | 'badge'): string {
  const v = body[key]
  const text = typeof v === 'string' ? v.trim().normalize('NFC') : v
  if (situationTextProblem(text, key)) throw new EditError(400, `${key === 'label' ? '이름을' : '배지를'} 쓸 수 없다: ${key === 'label' ? '한 글자에서 40자까지' : '보이는 글자 두 자까지'}, 보이지 않는 글자는 받지 않는다`)
  return text as string
}
// 배지를 고칠 때: 적지 않음 = 있던 그대로 · null = 뺀다 (이름의 첫 글자를 보인다)
export const badgeOf = (body: Body): { badge?: string | null } => (body.badge === undefined ? {} : { badge: body.badge === null ? null : textOf(body, 'badge') })
export function seenOf(body: Body): string {
  if (typeof body.seen !== 'string') throw new EditError(400, 'seen이 없다')
  return body.seen
}

export async function answerWrite(c: Context, status: 200 | 201, run: (body: Body) => object | Promise<object>) {
  const refuse = (detail: string, code: StoreError['status'] | BodyError['status']) => c.json({ detail }, code, NO_STORE)
  try {
    const body = await bodyOf(c)
    if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new EditError(400, '본문은 { … } 꼴이어야 한다')
    return c.json(await run(body as Body), status, NO_STORE)
  } catch (e) {
    if (e instanceof StoreError || e instanceof BodyError) return refuse(e.message, e.status)
    if (e instanceof EditError) return refuse(e.message, 400)
    return refuse('저장하지 못했다', 500) // 오류 글에는 경로 · 질의가 실릴 수 있다
  }
}
