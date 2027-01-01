// 책장 보기의 셈 (이슈 #254 · #211 걸음 3, docs/plan/plan-view-switch.md 9절 조건 6, docs/plan/plan-bookshelf.md 3-3 · 4-4절). 책 · 레이블은 지어낸 것이다. 돌리는 길은 related.test.ts 머리 글과 같다
import { describe, expect, it } from 'vitest'
import type { Label } from '../src/entities/label'
import { ART } from '../src/widgets/schema-views/expand/library/Faces'
import { ARTS, CLOTHS, contrast, inkOn, lookOf } from '../src/widgets/schema-views/expand/library/look'
import { booksIn, hasLeft, labelsInOrder, nameOf, rowsOf, type Row } from '../src/widgets/schema-views/expand/library/rows'
import { byTitle, toBook, type Book } from '../src/widgets/schema-views/expand/libraryRows'

const book = (id: number, title: string, more: Partial<Book> = {}): Book => ({ ...toBook({ id, title, status: 'read' }, []), ...more })
const label = (id: number, name: string): Label => ({ id, name, color: 'blue', description: '', position: id })
const names = (rows: Row[]) => rows.map((r) => [r.label?.name ?? null, booksIn([r]).map((b) => b.id)])
const LABELS = [label(1, '의자'), label(2, '바다'), label(3, '셈')]

describe('선반', () => {
  it('레이블마다 하나, 책이 많은 레이블부터. 책 없는 레이블의 선반은 없다', () => {
    const books = byTitle([book(1, '가', { labelIds: [1] }), book(2, '나', { labelIds: [2] }), book(3, '다', { labelIds: [2] })])
    expect(names(rowsOf(books, LABELS))).toEqual([['바다', [2, 3]], ['의자', [1]]])
  })
  it('권수가 같으면 이름의 차례', () => {
    expect(names(rowsOf([book(1, '가', { labelIds: [1] }), book(2, '나', { labelIds: [2] })], LABELS)).map(([n]) => n)).toEqual(['바다', '의자'])
  })
  it('레이블이 여럿인 책은 붙인 첫 레이블의 선반에만. 책을 더해 선반의 차례가 바뀌어도 옮겨 가지 않는다', () => {
    const books = [book(1, '가', { labelIds: [1, 2] }), book(2, '나', { labelIds: [2] }), book(3, '다', { labelIds: [2, 1] }), book(4, '라', { labelIds: [2] })]
    expect(names(rowsOf(books, LABELS))).toEqual([['바다', [2, 3, 4]], ['의자', [1]]])
    const more = [5, 6, 7].map((id) => book(id, `책 ${id}`, { labelIds: [1] }))
    expect(names(rowsOf([...books, ...more], LABELS))).toEqual([['의자', [1, 5, 6, 7]], ['바다', [2, 3, 4]]])
  })
  it('첫 레이블이 휴지통에 있으면 살아 있는 다음 것의 선반에', () => {
    expect(names(rowsOf([book(1, '가', { labelIds: [9, 3, 1] })], LABELS))).toEqual([['셈', [1]]])
    expect(labelsInOrder([9, 3, 1], LABELS).map((l) => l.id)).toEqual([3, 1])
  })
  it('레이블이 없거나 휴지통으로 간 레이블뿐이면 맨 끝의 아직 자리 없음', () => {
    expect(names(rowsOf([book(1, '가', { labelIds: [99] }), book(2, '나'), book(3, '다', { labelIds: [3] })], LABELS))).toEqual([['셈', [3]], [null, [1, 2]]])
    expect(names(rowsOf([book(1, '가'), book(2, '나')], []))).toEqual([[null, [1, 2]]])
    expect(rowsOf([], LABELS)).toEqual([])
  })
  it('읽는 중인 책은 선반의 끝에, 나머지는 제목 차례 그대로', () => {
    expect(names(rowsOf([book(1, '가', { reading: true }), book(2, '나'), book(3, '다', { reading: true }), book(4, '라')], []))).toEqual([[null, [2, 4, 1, 3]]])
  })
  it.each([3, 45, 1000])('%i권: 책마다 한 번만 서고 모두 더하면 그대로다', (n) => {
    const books = Array.from({ length: n }, (_, i) => book(i + 1, `책 ${i}`, { reading: i % 7 === 0, labelIds: [i % 4, (i * 3) % 5].filter(Boolean) }))
    const ids = booksIn(rowsOf(books, LABELS)).map((b) => b.id)
    expect([ids.length, new Set(ids).size]).toEqual([n, n])
  })
})

describe('책의 모습', () => {
  it('같은 책은 늘 같은 모습. 빈칸 · 대소문자는 가리지 않고, 다른 칸은 두께에만 든다', () => {
    const at = lookOf(book(1, 'Mock 의자', { author: '서단추' }))
    expect(lookOf(book(9, 'mock  의 자', { author: ' 서단추', note: '글', place: '칸', labelIds: [3] }))).toEqual(at)
    expect({ ...lookOf(book(1, 'Mock 의자', { author: '서단추', pages: 700 })), t: at.t }).toEqual(at)
    expect(lookOf(book(1, 'Mock 의자', { author: '문고리' }))).not.toEqual(at)
  })
  it('쪽수를 모르면 보통 두께, 얇고 두꺼운 끝이 있다', () => {
    const t = (pages: number | null) => lookOf(book(1, '가', { pages })).t
    expect([t(null), t(0), t(1), t(100000)]).toEqual([t(280), t(280), 24, 56])
  })
  it('어느 바탕이든 글자의 대비가 4.5를 넘는다', () => {
    for (const [bg, a] of CLOTHS) for (const c of [bg, a]) expect(contrast(c, inkOn(c))).toBeGreaterThan(4.5)
  })
  it('무늬의 수가 맞다', () => expect(ART.length).toBe(ARTS))
})

describe('읽히는 이름', () => {
  it('기댐 · 가름끈 · 흐림을 글로 말한다', () => {
    expect(nameOf(book(1, '난로', { author: '서단추', finished: '2026-05-16', note: '글' }), true)).toBe('난로, 서단추, 2026년 5월 16일 다 읽음, 남긴 기록 있음')
    expect(nameOf(book(1, '난로', { reading: true, page: 43, pages: 100 }), false)).toBe('난로, 읽는 중 43%, 찾는 책이 아님')
    expect([nameOf(book(1, '난로', { reading: true }), true), nameOf(book(1, '난로'), true)]).toEqual(['난로, 읽는 중', '난로, 다 읽음'])
    expect([hasLeft(book(1, '가')), hasLeft(book(1, '가', { noteUrl: 'https://example.com/' }))]).toEqual([false, true])
  })
})
