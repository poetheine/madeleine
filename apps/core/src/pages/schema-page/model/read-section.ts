import { homeLensOf } from '@schemas/home-reads'
import type { HomeSection } from '@schemas/page-schema'
import { getCount, getRows } from '@/entities/page-data'

// 홈 카드 하나의 자료 읽기 (/api/data). 세기 카드는 줄을 받지 않고 수만 묻는다.
// 거름 situation에는 이 홈의 상황 id(persona)를 채운다 — 선언에는 값이 없다.
// persona의 홈이 렌즈를 따르면 줄 · 세기 · 딸린 것 세기가 모두 그 페르소나에 보이는 것만
export async function readSection(section: HomeSection, today: string, persona: string) {
  const lens = (t: string) => homeLensOf(persona, t)
  const { table, order } = section.source
  const filter = section.source.filter?.map((f) => (f.is === 'situation' ? { ...f, value: persona } : f))
  if (section.source.show === 'count') return { rows: [], counted: [], count: (await getCount(table!, filter, today, lens(table!))).count }
  const counts = section.source.row?.counts ?? []
  const [rows, counted] = await Promise.all([
    getRows(table!, { order, filter, today, lens: lens(table!) }),
    Promise.all(
      counts.map(async (c) => {
        const [list, live] = await Promise.all([getRows(c.table, { lens: lens(c.table) }), c.alive ? getRows(c.alive.table, { lens: lens(c.alive.table) }) : undefined])
        return { list, alive: live && new Set(live.map((r) => r.id)) }
      }),
    ),
  ])
  return { rows, counted, count: rows.length }
}
