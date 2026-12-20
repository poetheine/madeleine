// 홈 섹션의 거름 · 차례 시험 (docs/plan/plan-persona-home.md 단위 2). 돌리는 길은 related.test.ts와 같다. 값은 목업이다
import { PgDialect } from '../../../packages/db/node_modules/drizzle-orm/pg-core/index.js'
import { getTableColumns } from '../../../packages/db/node_modules/drizzle-orm/index.js'
import { checkDay, filterWhere, parseFilters, weekOf } from '../../../packages/db/src/row-filter.ts'
import { meals } from '../../../packages/db/src/tables/parent/meals.ts'
import { shopping } from '../../../packages/db/src/tables/parent/shopping.ts'
import { countFor, fromYmd, localYmd, sortByOptions } from '../src/widgets/persona-home/model/rows'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (v: unknown) => { toBe: (x: unknown) => void; toEqual: (x: unknown) => void; toThrow: (x?: unknown) => void }

const sqlOf = (table: unknown, filters: string[], today?: string) =>
  filterWhere(getTableColumns(table as never) as never, parseFilters(filters), today).map((s) => {
    const q = new PgDialect().sqlToQuery(s as never)
    return [q.sql, q.params]
  })

describe('localYmd — 이 PC의 지역 날짜', () => {
  it('자정 앞뒤로 날이 바뀐다', () => {
    expect(localYmd(new Date(2026, 10, 24, 23, 59, 59, 999))).toBe('2026-11-24')
    expect(localYmd(new Date(2026, 10, 25, 0, 0, 0))).toBe('2026-11-25')
  })
  it('아침 9시 전 · 해 넘김 · 윤일에도 지역 날짜 그대로', () => {
    expect(localYmd(new Date(2026, 10, 25, 8, 59))).toBe('2026-11-25')
    expect(localYmd(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31')
    expect(localYmd(new Date(2027, 0, 1, 0, 0))).toBe('2027-01-01')
    expect(localYmd(fromYmd('2028-02-29'))).toBe('2028-02-29')
  })
})

describe('weekOf — 월요일부터 일요일까지', () => {
  it('월요일 · 수요일 · 일요일이 같은 주', () => {
    for (const d of ['2026-11-23', '2026-11-25', '2026-11-29']) expect(weekOf(d)).toEqual({ from: '2026-11-23', to: '2026-11-29' })
    expect(weekOf('2026-11-30').from).toBe('2026-11-30')
  })
  it('해를 넘는 주', () => {
    expect(weekOf('2027-01-01')).toEqual({ from: '2026-12-28', to: '2027-01-03' })
  })
})

describe('checkDay · parseFilters — 목록 밖은 거절', () => {
  it('없는 날짜 · 다른 꼴', () => {
    expect(checkDay('2028-02-29')).toBe('2028-02-29')
    for (const bad of [undefined, '', '2026-02-30', '2026-13-01', '2026-1-1', "2026-11-25' or 1=1", '0000-01-01']) expect(() => checkDay(bad)).toThrow()
  })
  it('없는 거름 · 다른 꼴 · 너무 많음', () => {
    expect(parseFilters(['date:today'])).toEqual([{ field: 'date', is: 'today' }])
    for (const bad of ['date', 'date:', 'date:yesterday', 'date:today;drop', 'a b:empty', ':empty', '__proto__:empty']) expect(() => parseFilters([bad])).toThrow()
    expect(() => parseFilters(Array(9).fill('date:today'))).toThrow()
  })
})

describe('filterWhere — 필드 검사와 매개 변수', () => {
  it('날짜는 매개 변수로만', () => {
    expect(sqlOf(meals, ['date:today'], '2026-11-25')).toEqual([['"parent"."meals"."date" = $1', ['2026-11-25']]])
    expect(sqlOf(meals, ['date:week'], '2026-11-25')).toEqual([['("parent"."meals"."date" >= $1 and "parent"."meals"."date" <= $2)', ['2026-11-23', '2026-11-29']]])
  })
  it('빈 날짜는 null만, 빈 글자는 빈 글도', () => {
    expect(sqlOf(shopping, ['boughtOn:empty'])).toEqual([['"parent"."shopping"."bought_on" is null', []]])
    expect(sqlOf(shopping, ['qty:empty'])).toEqual([['("parent"."shopping"."qty" is null or "parent"."shopping"."qty" = $1)', ['']]])
  })
  it('없는 필드 · 종류가 다른 필드 · 날 없이 today는 거절', () => {
    for (const f of ['nope:empty', 'constructor:empty', 'toString:empty', 'menu:today', 'menu:yes']) expect(() => sqlOf(meals, [f], '2026-11-25')).toThrow()
    expect(() => sqlOf(meals, ['date:today'])).toThrow()
  })
})

describe('sortByOptions — 끼니는 옵션 차례', () => {
  const slots = { slot: ['breakfast', 'lunch', 'dinner', 'snack'] }
  const rows = ['snack', 'dinner', 'other', 'lunch', 'breakfast', 'dinner'].map((slot, i) => ({ id: i + 1, slot }))
  it('글자 차례(breakfast · dinner · lunch)가 아니다. 목록 밖은 맨 뒤, 같으면 id', () => {
    expect(sortByOptions(rows, ['slot'], slots).map((r) => r.id)).toEqual([5, 4, 2, 6, 1, 3])
  })
  it('옵션이 없는 차례는 서버가 준 그대로', () => {
    expect(sortByOptions(rows, ['id'], slots)).toBe(rows)
  })
})

describe('countFor — 키워드 화면의 링크 수와 같은 규칙', () => {
  it('내비게이션 · 지운 링크 · 다른 키워드는 세지 않는다', () => {
    const spec = { label: '링크', table: 't', by: 'keywordId', except: { field: 'role', values: ['nav'] }, alive: { field: 'linkId', table: 'l' } }
    const list = [
      { keywordId: 1, linkId: 1, role: 'home' },
      { keywordId: 1, linkId: 2, role: 'nav' },
      { keywordId: 1, linkId: 9, role: 'saved' },
      { keywordId: 2, linkId: 1, role: 'saved' },
    ]
    expect(countFor(1, spec, list, new Set([1, 2]))).toBe(1)
    expect(countFor(3, spec, list, new Set([1, 2]))).toBe(0)
  })
})
