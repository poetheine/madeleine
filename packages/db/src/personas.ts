// 내 페르소나 고름 읽기 · 쓰기 (docs/spec/spec-persona-admin.md 3절)
import { and, asc, eq, notInArray, sql } from 'drizzle-orm'
import { isMyPersonaId } from '../../../schemas/my-persona-schema.ts'
import type { Exec } from './client.ts'
import { EditError } from './edit-error.ts'
import { personaPrefs } from './tables/portal/personas.ts'

export type PersonaPref = { id: string; enabled: boolean; position: number; isDefault: boolean }

export async function listPersonaPrefs(db: Exec): Promise<PersonaPref[]> {
  const rows = await db.select().from(personaPrefs).orderBy(asc(personaPrefs.position))
  return rows.map(({ id, enabled, position, isDefault }) => ({ id, enabled, position, isDefault }))
}

// 켬을 보고 하는 일은 하나씩 차례로 한다: 켬 저장과 지우기(core-api의 personas.ts)가 엇갈리면 켜진 채 지워질 수 있다 (PC22). 두 길은 같은 프로세스에 있다. 이 안에서 다시 부르지 않는다
let last: Promise<unknown> = Promise.resolve()
export function personaTurn<T>(work: () => Promise<T>): Promise<T> {
  const mine = last.then(work)
  last = mine.catch(() => undefined)
  return mine
}

// 전체 목록을 한 번에 (켬 · 순서 · 기본). 하나는 꼭 켜져 있어야 하고, 기본은 하나까지 · 켜진 것이어야 한다
// made = 지금 있는 만든 페르소나의 id. 주면 그 밖의 만든 페르소나를 받지 않는다: 옛 목록을 든 창이 그사이 지운 것을 켜 두면 되돌릴 때 켜진 채 돌아온다 (PC22)
export async function savePersonaPrefs(db: Exec, input: unknown, made?: () => readonly string[]): Promise<PersonaPref[]> {
  if (!Array.isArray(input) || input.length === 0) throw new EditError(400, '본문은 [{ id, enabled, position, isDefault }] 목록')
  const seen = new Set<string>()
  const list: PersonaPref[] = input.map((x, i) => {
    if (typeof x !== 'object' || x === null) throw new EditError(400, `${i}번째가 객체가 아니다`)
    const { id, enabled, position, isDefault = false } = x as Record<string, unknown>
    if (typeof id !== 'string' || !/^[a-z0-9-]{1,40}$/.test(id)) throw new EditError(400, `${i}번째 id가 맞지 않다`)
    if (seen.has(id)) throw new EditError(400, `id "${id}"가 두 번`)
    seen.add(id)
    if (typeof enabled !== 'boolean') throw new EditError(400, `${id}: enabled는 참 · 거짓`)
    if (!Number.isInteger(position)) throw new EditError(400, `${id}: position은 정수`)
    if (typeof isDefault !== 'boolean') throw new EditError(400, `${id}: isDefault는 참 · 거짓`)
    return { id, enabled, position: position as number, isDefault }
  })
  if (!list.some((p) => p.enabled)) throw new EditError(400, '페르소나 하나는 켜져 있어야 한다')
  const defaults = list.filter((p) => p.isDefault)
  if (defaults.length > 1) throw new EditError(400, '기본 페르소나는 하나만')
  if (defaults[0] && !defaults[0].enabled) throw new EditError(400, `기본 페르소나(${defaults[0].id})는 켜져 있어야 한다`)
  return personaTurn(async () => {
    if (made && list.some((p) => isMyPersonaId(p.id))) {
      const here = made()
      if (list.some((p) => isMyPersonaId(p.id) && !here.includes(p.id))) throw new EditError(409, '그사이 지운 페르소나가 있다. 저장하지 않았다')
    }
    await db.transaction(async (tx) => {
      // 보낸 목록에 없는 줄(화면이 모르는 페르소나)이 기본이었으면 푼다 — 기본이 둘 남지 않게. 그 줄의 켬과 순서는 그대로 (docs/security/security-persona-create.md PC14)
      if (defaults[0]) await tx.update(personaPrefs).set({ isDefault: false, updatedAt: sql`now()` }).where(and(eq(personaPrefs.isDefault, true), notInArray(personaPrefs.id, [...seen])))
      for (const p of list)
        await tx
          .insert(personaPrefs)
          .values(p)
          .onConflictDoUpdate({ target: personaPrefs.id, set: { enabled: p.enabled, position: p.position, isDefault: p.isDefault, updatedAt: sql`now()` } })
    })
    return listPersonaPrefs(db)
  })
}
