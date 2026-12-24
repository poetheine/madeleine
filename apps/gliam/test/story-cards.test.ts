// 카드의 순수 함수 (이슈 #177, docs/plan/plan-storyline.md 10절): 글 → 형 · 장면 → 형 · 묶기 · 거르기 · 정렬 · 화살표 키. 책 · 세트는 지어낸 것
import { describe, expect, it } from 'vitest'
import type { CharacterSet } from '../src/entities/character-set'
import type { ManifestGroup, ManifestPost } from '../src/entities/manifest'
import { writerPath } from '../src/shared/lens'
import { lanesOf, step, byHappened } from '../src/widgets/story-cards/model/lanes'
import { postItems, sceneItems } from '../src/widgets/story-cards/model/items'

const post = (key: string, over: Partial<ManifestPost> = {}): ManifestPost => ({ key, title: `글 ${key}`, episode: null, file: null, authorship: 'author', ...over })
const group = (title: string | null, posts: ManifestPost[], over: Partial<ManifestGroup> = {}): ManifestGroup => ({ title, kind: 'magazine', slug: title, url: null, include: true, posts, ...over })
const brunch = (no: number, published: string | null) => ({ no, url: 'https://brunch.example/x', published, fileName: null, fixed: false })
const names = (lanes: { label: string; items: { id: string }[] }[]) => lanes.map((l) => [l.label, l.items.map((i) => i.id).join()])

describe('글 → 카드', () => {
  const groups = [
    group('섬', [post('a', { brunch: brunch(7, '2026-01-02T03:04:05Z'), description: '메모' }), post('b')]),
    group('밖', [post('c')], { include: false }),
    group(null, [post('d', { title: null })], { kind: 'none', slug: null }),
    group(null, [post('e')], { slug: null }),
  ]
  it('적힌 것만 옮기고 없는 칸은 비운다', () => {
    expect(postItems('책', groups)[0]).toEqual({ id: 'a', title: '글 a', summary: '메모', group: { id: '섬', label: '섬' }, status: '발행', read: 1, when: { order: null, date: '2026-01-02T03:04:05Z' }, threads: [], to: writerPath(`/books/${encodeURIComponent('책')}/posts/brunch/7`) })
    expect(postItems('책', groups)[3]).toEqual({ id: 'd', title: '', summary: '', group: null, status: '미발행', read: 4, when: { order: null, date: null }, threads: [], to: writerPath(`/books/${encodeURIComponent('책')}/posts/key/d`) })
  })
  it('책에 넣을 묶음만 거른다', () => {
    expect(postItems('책', groups, false).map((i) => [i.id, i.read])).toEqual([['a', 1], ['b', 2], ['d', 3], ['e', 4]])
  })
  it('묶음: 이름 없는 묶음은 서로 다르고, 묶이지 않은 글은 맨 뒤', () => {
    expect(names(lanesOf(postItems('책', groups), (i) => i.group, '묶음 없음'))).toEqual([['섬', 'a,b'], ['밖', 'c'], ['(이름 없음)', 'e'], ['묶음 없음', 'd']])
  })
})

describe('장면 → 카드', () => {
  const scene = (order: number, place = '') => ({ id: `s${order}`, order, title: `장면 ${order}`, when: '', place, present: [] })
  const set = { places: [{ id: 'port', name: '포구' }], characters: [], facts: [], scenes: [scene(3, 'port'), scene(1), scene(2, 'gone')] } as unknown as CharacterSet
  it('일어난 차례로 잇고 장소로 묶는다. 모르는 장소는 적힌 글 그대로', () => {
    const items = byHappened(sceneItems(set, '섬', 'b'))
    expect(items.map((i) => i.id)).toEqual(['1', '2', '3'])
    expect(items[2]).toEqual({ id: '3', title: '장면 3', summary: '', group: { id: 'port', label: '포구' }, status: null, read: 1, when: { order: 3, date: null }, threads: [], to: `${writerPath(`/books/b/set/${encodeURIComponent('섬')}`)}?scene=3` })
    expect(names(lanesOf(items, (i) => i.group, '장소가 적히지 않음'))).toEqual([['gone', '2'], ['포구', '3'], ['장소가 적히지 않음', '1']])
  })
  it('차례를 모르는 것은 받은 차례로 맨 뒤', () => {
    const [a, b, c] = sceneItems(set, '섬')
    expect(byHappened([{ ...a, when: { order: null, date: null } }, { ...b, when: { order: null, date: null } }, c]).map((i) => i.id)).toEqual(['2', '3', '1'])
  })
})

describe('묶기', () => {
  it('묶을 값이 하나도 없으면 머리 없는 묶음 하나, 아무것도 없으면 빈 목록', () => {
    const items = postItems('b', [group('섬', [post('a'), post('b')])])
    expect(names(lanesOf(items, () => null, '없음'))).toEqual([['', 'a,b']])
    expect(lanesOf([], () => null, '없음')).toEqual([])
  })
})

describe('화살표 키', () => {
  // 셋씩 두 줄, 그 아래 다음 묶음의 두 칸. 둘째 카드는 소수 픽셀만큼 어긋났다
  const boxes = [[0, 0], [100, 0.5], [200, 0], [0, 50], [100, 50], [200, 50], [0, 130], [100, 130]].map(([left, top]) => ({ left, top, width: 90, height: 40 }))
  it.each([
    ['ArrowRight', 0, 1], ['ArrowRight', 2, 3], ['ArrowRight', 7, 7], ['ArrowLeft', 0, 0], ['ArrowLeft', 3, 2],
    ['ArrowDown', 1, 4], ['ArrowDown', 5, 7], ['ArrowDown', 7, 7], ['ArrowUp', 7, 4], ['ArrowUp', 4, 1], ['ArrowUp', 1, 1],
    ['Home', 5, 0], ['End', 1, 7], ['Tab', 3, 3],
  ])('%s: %i → %i', (key, at, to) => expect(step(key, at, boxes)).toBe(to))
})
