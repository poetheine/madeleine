// 자유 페이지의 정의 파일의 꼴과 검사 (이슈 #240, docs/plan/plan-free-pages.md 5절, docs/security/security-free-pages.md FP2 · FP3). 의존 없는 순수 TS
// 파일 하나 = 페이지 하나: 사용자 폴더의 free-pages/<id>.json (읽는 일은 packages/db/src/free-page-file.ts). 카드는 그 곁의 free-pages/<id>/<주인>.json — 모양은 홈 카드 파일과 같다
// 파일이 정하는 것은 이름 · 주인 · 차례뿐이다. 화면 · 자료 · 주소는 코드가 정한다. 까닭 글에는 파일에 적힌 글을 싣지 않는다 — 칸의 자리까지만
// 사람 · 에이전트가 읽는 설명은 schemas/free-page.schema.json. id의 꼴(isFreePageId)은 메모와 갈무리 보기도 보므로 my-persona-schema.ts에 있다
import { isFreePageId, isPersonaId } from './my-persona-schema.ts'
import type { HomePageSchema } from './page-schema.ts'
import { isMoment, situationTextProblem } from './situation-schema.ts'

export const FREE_PAGE_KEYS = ['$schema', 'id', 'owner', 'label', 'order', 'deleted'] as const
// 치운 것과 틀린 것까지 센다. 완전히 지우는 길이 없어 만든 페르소나의 100보다 넉넉히
export const FREE_PAGE_LIMITS = { files: 300, bytes: 16 * 1024 } as const

export type FreePageDef = {
  id: string
  owner: string // 이 페이지가 속한 페르소나. 카드가 읽는 자료는 이 페르소나의 것이다
  label: string
  order: number // 옆 패널의 차례. 작은 것이 위
  deleted?: string // 치운 때 (ISO, UTC). 없으면 치우지 않은 것
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

// 글 하나의 까닭. id = 파일 이름의 것 (꼴을 이미 지난 것). owner는 꼴로만 본다 — 페르소나 폴더를 열지 않는다
export function checkFreePage(raw: unknown, id: string): string[] {
  if (!isObj(raw)) return ['{ }로 감싼 글이어야 한다']
  const bad: string[] = []
  const unknown = Object.keys(raw).filter((k) => !(FREE_PAGE_KEYS as readonly string[]).includes(k)).length
  if (unknown) bad.push(`모르는 칸 ${unknown}개 — 쓸 수 있는 것: ${FREE_PAGE_KEYS.join(' · ')}`)
  if (raw.$schema !== undefined && typeof raw.$schema !== 'string') bad.push('$schema는 글자여야 한다')
  if (!isFreePageId(raw.id)) bad.push('id: b- + 소문자나 숫자 여덟 자여야 한다')
  else if (raw.id !== id) bad.push('id가 파일 이름과 다르다')
  if (!isPersonaId(raw.owner)) bad.push('owner: 페르소나의 id여야 한다')
  const label = situationTextProblem(raw.label, 'label')
  if (label) bad.push(label)
  if (typeof raw.order !== 'number' || !Number.isFinite(raw.order)) bad.push('order: 수여야 한다')
  if (raw.deleted !== undefined && !isMoment(raw.deleted)) bad.push('deleted: UTC의 때여야 한다 (예: 2026-12-23T09:00:00Z)')
  return bad
}

// 검사를 지난 글 → 정의. 글은 NFC로 (풀어 쓴 한글도 같은 글)
export function toFreePage(raw: Record<string, unknown>): FreePageDef {
  const def: FreePageDef = { id: raw.id as string, owner: raw.owner as string, label: (raw.label as string).normalize('NFC'), order: raw.order as number }
  if (raw.deleted !== undefined) def.deleted = raw.deleted as string
  return def
}

// 차례: order가 작은 것부터, 같으면 id로
export const byOrder = (a: Pick<FreePageDef, 'order' | 'id'>, b: Pick<FreePageDef, 'order' | 'id'>) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

// 두 이웃 사이의 차례. null = 그쪽에 아무것도 없다. 사이가 없거나 수의 끝이면 null
export function orderBetween(before: number | null, after: number | null): number | null {
  const mid = before === null ? (after === null ? 1 : after - 1) : after === null ? before + 1 : before + (after - before) / 2
  return Number.isFinite(mid) && (before === null || mid > before) && (after === null || mid < after) ? mid : null
}

// 카드가 겹칠 빈 판. persona는 주인이고 페이지 id는 판의 이름일 뿐이다 (FP6). id가 <페르소나>.home이 아니어서 카드의 검사가 홈이 아닌 줄 안다 (FP7). 이름은 싣지 않는다 (FP8)
export const freePageBoard = ({ id, owner }: Pick<FreePageDef, 'id' | 'owner'>): HomePageSchema => ({ id, persona: owner, route: '', title: '페이지', view: 'home', sections: [] })
