// 제목 · 이름 하나를 받고, 거기서 id와 폴더 이름을 짓는다 (docs/security/security-first-book.md FB5 · FB6). 순수 함수다
import { cpLength, hasCueBadChar } from '@madeleine/db/cue'
import { DEVICE } from '@madeleine/db/documents'
import { MakeStop } from './stop.ts'

export const NAME_MAX = 100
export const MAKE_BODY_MAX = 4096

// 본문: 적어 둔 칸만. 모르는 칸은 400 (경로나 id를 받는 길이 되지 않게)
export function bodyOf(raw: string, contentType: string | undefined, field: 'title' | 'name' | null): string {
  const v = objectOf(raw, contentType, field === null ? [] : [field])
  return field === null ? '' : oneLine(v[field], field === 'title' ? '제목' : '이름')
}
// 본 것의 지문 (파일에 적기) · 지문과 고침 번호들 (버리기). 값 · 자리 · 칸 이름은 받지 않는다
const SEAL = /^[0-9a-f]{64}$/
export function sealOf(raw: string, contentType: string | undefined): string {
  const { seal } = objectOf(raw, contentType, ['seal'])
  if (typeof seal !== 'string' || !SEAL.test(seal)) throw new MakeStop(400, '미리 본 것의 지문이 없다')
  return seal
}
export function dropOf(raw: string, contentType: string | undefined): { seal: string; ids: number[] } {
  const { seal, ids } = objectOf(raw, contentType, ['seal', 'ids'])
  if (typeof seal !== 'string' || !SEAL.test(seal)) throw new MakeStop(400, '미리 본 것의 지문이 없다')
  if (!Array.isArray(ids) || !ids.length || !ids.every((n) => Number.isInteger(n) && n > 0 && n <= 2147483647) || new Set(ids).size !== ids.length) throw new MakeStop(400, '버릴 고침의 번호가 틀렸다')
  return { seal, ids: ids as number[] }
}
function objectOf(raw: string, contentType: string | undefined, fields: string[]): Record<string, unknown> {
  if (!/^application\/json(\s*;|$)/i.test(String(contentType ?? '').trim())) throw new MakeStop(400, '본문은 application/json')
  let v: unknown
  try {
    v = JSON.parse(raw)
  } catch {
    throw new MakeStop(400, '본문이 JSON이 아니다')
  }
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new MakeStop(400, '본문은 JSON 객체여야 한다')
  if (Object.keys(v).some((k) => !fields.includes(k))) throw new MakeStop(400, '모르는 칸이 있다')
  return v as Record<string, unknown>
}

// 나쁜 글자는 지우지 않고 거절한다 — 지우면 본 것과 다른 이름이 파일에 남는다
function oneLine(raw: unknown, what: string): string {
  if (typeof raw !== 'string') throw new MakeStop(400, `${what}을 적는다`)
  if (hasCueBadChar(raw) || /[\uD800-\uDFFF]/u.test(raw)) throw new MakeStop(400, `${what}에 쓸 수 없는 글자가 있다 (줄바꿈 · 보이지 않는 글자)`)
  const text = raw.normalize('NFC').trim()
  if (!text) throw new MakeStop(400, `${what}을 적는다`)
  if (cpLength(text) > NAME_MAX) throw new MakeStop(400, `${what}은 ${NAME_MAX}자까지`)
  return text
}

export const sameKey = (s: string) => s.normalize('NFC').toLowerCase() // 맥 · Windows의 파일 시스템은 둘을 같은 이름으로 본다

// 글자에서 이름으로: 영문 · 숫자 · 한글 음절만, 32자까지. used = 이미 있는 이름들 (sameKey를 지난 것)
export function folderName(text: string, kind: 'book' | 'set', used: ReadonlySet<string>): string {
  const plain = text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^a-z0-9가-힣]+/g, '-')
    .replace(/^-/, '')
    .slice(0, 32)
    .replace(/-$/, '')
  const base = !plain ? kind : DEVICE.test(plain) || plain in {} ? `${kind}-${plain}` : plain
  for (let n = 1; n <= 99; n++) {
    const name = n === 1 ? base : `${base}-${n}`
    if (!used.has(sameKey(name))) return name
  }
  throw new MakeStop(409, '같은 이름이 너무 많다. 다른 이름을 적는다')
}
