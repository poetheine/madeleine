// 쪽 나누기의 셈 시험 (docs/plan/plan-keyword-link-ui.md 6절, 걸음 1). 돌리는 길은 related.test.ts와 같다
import { keepOrder, keepPageSize, pageAfterResize, pageButtons, pageHolding, pageOf, pageSizeKey, readPageSize } from '../src/widgets/schema-views/paging'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (v: unknown) => { toBe: (x: unknown) => void; toEqual: (x: unknown) => void }

const IDS = Array.from({ length: 120 }, (_, i) => i + 1)
const where = (page: number, size: number, all = IDS) => {
  const p = pageOf(all, page, size)
  return [p.page, p.pages, p.from, p.to, p.items.length]
}

describe('쪽 셈', () => {
  it('처음 · 가운데 · 남는 끝', () => {
    expect(where(1, 30)).toEqual([1, 4, 1, 30, 30])
    expect(where(3, 50)).toEqual([3, 3, 101, 120, 20])
    expect(pageOf(IDS, 2, 100).items[0]).toBe(101)
  })
  it('딱 나누어떨어지면 빈 쪽이 없다 · 한 쪽뿐 · 비어 있음', () => {
    expect(where(1, 30, IDS.slice(0, 30))).toEqual([1, 1, 1, 30, 30])
    expect(where(1, 30, [])).toEqual([1, 1, 0, 0, 0])
  })
  it('지워서 쪽이 비면 앞 쪽으로, 0 아래는 1쪽', () => {
    expect(where(2, 30, IDS.slice(0, 30))).toEqual([1, 1, 1, 30, 30])
    expect(where(9, 30)).toEqual([4, 4, 91, 120, 30])
    expect(where(0, 30)[0]).toBe(1)
  })
})

describe('열 줄이 있는 쪽', () => {
  it('경계의 줄', () => {
    expect([1, 30, 31, 100, 120].map((id) => pageHolding(IDS, id, 30))).toEqual([1, 1, 2, 4, 4])
  })
  it('없는 줄 · 빈 목록', () => {
    expect(pageHolding(IDS, 999, 30)).toBe(null)
    expect(pageHolding([], 1, 30)).toBe(null)
  })
})

describe('크기를 바꾸면', () => {
  it('지금 보던 첫 줄이 남는다', () => {
    expect(pageAfterResize(IDS, pageOf(IDS, 4, 30), null, 50)).toBe(2) // 91번째 → 51 ~ 100
    expect(pageAfterResize(IDS, pageOf(IDS, 2, 50), null, 30)).toBe(2) // 51번째 → 31 ~ 60
    expect(pageAfterResize(IDS, pageOf(IDS, 2, 100), null, 30)).toBe(4)
  })
  it('펼친 줄이 있으면 그 줄이, 목록 밖이면 첫 줄이', () => {
    expect(pageAfterResize(IDS, pageOf(IDS, 4, 30), 100, 50)).toBe(2)
    expect(pageAfterResize(IDS, pageOf(IDS, 1, 30), 110, 50)).toBe(3)
    expect(pageAfterResize(IDS, pageOf(IDS, 2, 30), 999, 50)).toBe(1)
  })
  it('비어 있으면 1쪽', () => expect(pageAfterResize([], pageOf([], 1, 30), null, 50)).toBe(1))
})

describe('쪽 단추', () => {
  it('처음 · 끝 · 앞뒤 하나, 사이는 0', () => {
    expect(pageButtons(1, 1)).toEqual([1])
    for (const page of [1, 2, 4]) expect(pageButtons(page, 4)).toEqual([1, 2, 3, 4]) // 하나만 비면 채운다
    expect(pageButtons(10, 20)).toEqual([1, 0, 9, 10, 11, 0, 20])
  })
})

describe('다시 읽은 줄의 차례', () => {
  const row = (id: number, term = '') => ({ id, term })
  it('고쳐서 맨 앞으로 온 줄도 제자리, 값은 새것', () => {
    expect(keepOrder([row(1), row(2), row(3)], [row(3, '새 이름'), row(1), row(2)])).toEqual([row(1), row(2), row(3, '새 이름')])
  })
  it('새 줄은 맨 앞에 온 차례로, 지운 줄은 빠진다', () => {
    expect(keepOrder([row(1), row(2), row(3)], [row(9), row(8), row(3), row(1)]).map((r) => r.id)).toEqual([9, 8, 1, 3])
  })
})

describe('크기의 기억', () => {
  it('표마다 수 하나, 다른 값은 처음 값', () => {
    const data: Record<string, string> = {}
    const area = () => ({ getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) })
    expect(readPageSize(area, 'a')).toBe(30)
    keepPageSize(area, 'a', 50)
    expect(data).toEqual({ [pageSizeKey('a')]: '50' })
    expect([readPageSize(area, 'a'), readPageSize(area, 'b')]).toEqual([50, 30])
    for (const bad of ['', '31', '-50', 'x', '1e9', '{}']) {
      data[pageSizeKey('a')] = bad
      expect(readPageSize(area, 'a')).toBe(30)
    }
  })
  it('저장소가 막혀도 던지지 않는다', () => {
    const blocked = () => {
      throw new Error('막힘')
    }
    keepPageSize(blocked, 'a', 50)
    expect(readPageSize(blocked, 'a')).toBe(30)
  })
})
