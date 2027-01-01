// @vitest-environment jsdom
// 그린 책등에 적을 것과 무늬 (이슈 #211, docs/plan/plan-book-info.md 2 · 3절 · 10절 걸음 1). 책은 지어낸 것이다. 돌리는 길은 related.test.ts 머리 글과 같다
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lookOf } from '../src/widgets/schema-views/expand/library/look'
import { Spine, type SpineBook } from '../src/widgets/schema-views/expand/library/Faces'
import { SpineLegend, Spines } from '../src/widgets/schema-views/expand/library/Spines'
import { toBook } from '../src/widgets/schema-views/expand/libraryRows'
import { keepSpineLook, readSpineLook, setSpineLook, SPINE_ART_KEY, SPINE_TEXT_KEY, type SpineLook } from '../src/widgets/schema-views/expand/library/spineLook'
import { LibrarySettings } from '../src/widgets/library-settings'

const FIRST: SpineLook = { text: 'author', art: false }
const store = (kept: Record<string, string> = {}) => ({ kept, area: () => ({ getItem: (k: string) => kept[k] ?? null, setItem: (k: string, v: string) => void (kept[k] = v) }) })
const blocked = () => {
  throw new Error('막힘')
}

let box: HTMLDivElement
let root: Root
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  setSpineLook(FIRST)
  localStorage.clear()
  box = document.body.appendChild(document.createElement('div'))
  root = createRoot(box)
})
afterEach(() => {
  act(() => root.unmount())
  box.remove()
  vi.restoreAllMocks()
})

describe('이 브라우저의 기억', () => {
  it('처음 값은 제목과 지은이 · 무늬 없음. 모르는 낱말과 막힌 저장소도 처음 값', () => {
    expect(readSpineLook(store().area)).toEqual(FIRST)
    expect(readSpineLook(store({ [SPINE_TEXT_KEY]: 'translator', [SPINE_ART_KEY]: '1' }).area)).toEqual(FIRST)
    expect(readSpineLook(blocked)).toEqual(FIRST)
  })
  it('바뀐 칸만 낱말 하나로 적고 그대로 읽는다', () => {
    const s = store()
    expect(keepSpineLook(s.area, { art: true })).toBe(true)
    expect(s.kept).toEqual({ [SPINE_ART_KEY]: 'on' })
    keepSpineLook(s.area, { text: 'title' })
    expect(readSpineLook(s.area)).toEqual({ text: 'title', art: true })
  })
  it('막혔으면 못 적었다고 답한다', () => expect(keepSpineLook(blocked, { text: 'title' })).toBe(false))
})

describe('책등', () => {
  const draw = (book: SpineBook, look: SpineLook) => {
    act(() => root.render(h(Spine, { book, look })))
    const el = box.querySelector<HTMLElement>('.bs-spine')!
    return { texts: [...el.querySelectorAll('span')].map((s) => s.textContent), svg: !!el.querySelector('svg'), size: [el.style.getPropertyValue('--h'), el.style.getPropertyValue('--t')], lines: el.dataset.lines, solid: 'solid' in el.dataset }
  }
  const books = Array.from({ length: 40 }, (_, i) => ({ title: `지어낸 책 ${i}`, author: '서단추', publisher: '빈배', pages: 100 + i * 13 }))
  it('단색이면 어느 책에나 지은이가 있고 그림이 없다. 제목만이면 제목만', () => {
    for (const b of books) {
      expect(draw(b, FIRST)).toMatchObject({ texts: [b.title, '서단추'], svg: false, lines: '2', solid: true })
      expect(draw(b, { text: 'title', art: false })).toMatchObject({ texts: [b.title], svg: false, lines: '1' })
    }
  })
  it('지은이를 적지 않은 책은 제목만 서고 빈 줄이 없다', () => expect(draw({ ...books[0], author: '' }, FIRST)).toMatchObject({ texts: [books[0].title], lines: '1' }))
  it('제목과 출판사: 지은이 자리에 출판사가 서고, 적지 않은 책은 제목만', () => {
    expect(draw(books[0], { text: 'publisher', art: false })).toMatchObject({ texts: [books[0].title, '빈배'], lines: '2' })
    expect(draw({ ...books[0], publisher: '' }, { text: 'publisher', art: false })).toMatchObject({ texts: [books[0].title], lines: '1' })
  })
  it('무늬를 넣으면 지은이는 색 면인 무늬에만', () => {
    for (const b of books) expect(draw(b, { text: 'author', art: true })).toMatchObject({ texts: lookOf(b).art < 4 ? [b.title, '서단추'] : [b.title], svg: true, solid: false })
  })
  it('무엇을 골라도 폭과 높이가 같다', () => {
    for (const b of books) expect(new Set((['title', 'author', 'publisher'] as const).flatMap((text) => [true, false].map((art) => String(draw(b, { text, art }).size)))).size).toBe(1)
  })
})

describe('책 아래의 표시와 범례', () => {
  const book = (id: number, more: object = {}) => toBook({ id, title: `지어낸 책 ${id}`, author: '', status: 'read', ...more }, [])
  const legend = (books: ReturnType<typeof book>[]) => {
    act(() => root.render(h(SpineLegend, { books })))
    return [...box.querySelectorAll('.legend li')].map((li) => li.textContent)
  }
  it('책장에 있는 표시의 뜻만. 하나도 없으면 범례가 없다', () => {
    const [plain, reading, left] = [book(1), book(2, { status: 'reading' }), book(3, { note: '글' })]
    expect([legend([plain, reading, left]), legend([plain, reading]), legend([left])]).toEqual([['읽는 중', '남긴 기록 있음'], ['읽는 중'], ['남긴 기록 있음']])
    expect([legend([plain]), box.innerHTML]).toEqual([[], ''])
  })
  it('책 아래에는 글이 없고, %는 단추의 이름에 있다', () => {
    const both = book(1, { status: 'reading', page: 43, pages: 100, note: '글' })
    const none = () => undefined
    act(() => root.render(h(Spines, { base: 'x', rows: [{ label: null, books: [both] }], hits: new Set([1]), marked: false, openId: null, stop: 1, lit: undefined, onPick: none, onLight: none, onMove: none })))
    const place = box.querySelector('.bs-place')!
    expect([place.querySelectorAll('.bs-reading').length, place.querySelectorAll('.bs-ribbon').length, place.textContent]).toEqual([1, 1, '지어낸 책 1'])
    expect(place.querySelector('button')!.getAttribute('aria-label')).toBe('지어낸 책 1, 읽는 중 43%, 남긴 기록 있음')
  })
})

describe('북엔드', () => {
  const [a, b] = ['의자', '바다'].map((name, i) => ({ id: i + 1, name, color: 'blue' as const, description: '', position: i }))
  const book = (id: number, labelIds: number[]) => toBook({ id, title: `지어낸 책 ${id}`, author: '', status: 'read' }, labelIds)
  it('단추 하나씩이고, 다른 선반의 책까지 센 권수와 눌림을 글로 알린다. 화살표는 북엔드끼리, Tab은 한 곳에만', () => {
    const lights: unknown[] = []
    const none = () => undefined
    const rows = [{ label: a, books: [book(1, [1]), book(2, [1, 2])] }, { label: b, books: [book(3, [2])] }, { label: null, books: [book(4, [])] }]
    act(() => root.render(h(Spines, { base: 'x', rows, hits: new Set([2, 3]), marked: true, openId: null, stop: 3, lit: 2, onPick: none, onLight: (r) => lights.push(r.label?.id ?? null), onMove: none })))
    const ends = [...box.querySelectorAll<HTMLButtonElement>('h3 > button.bs-end')]
    expect(ends.map((e) => [e.getAttribute('aria-label'), e.getAttribute('aria-pressed'), e.tabIndex])).toEqual([['의자, 2권', 'false', -1], ['바다, 2권', 'true', 0], ['아직 자리 없음, 1권', 'false', -1]])
    ends[1].focus()
    const press = (key: string) => (act(() => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))), ends.indexOf(document.activeElement as HTMLButtonElement))
    expect(['ArrowRight', 'ArrowRight', 'Home', 'ArrowLeft', 'End'].map(press)).toEqual([2, 2, 0, 0, 2])
    act(() => ends[2].click())
    act(() => ends[0].click())
    expect(lights).toEqual([null, 1])
  })
})

describe('설정의 칸', () => {
  const input = (name: string) => [...box.querySelectorAll('label')].find((l) => l.textContent!.trim() === name)!.querySelector('input')!
  const checked = () => [...box.querySelectorAll('label')].filter((l) => l.querySelector('input')!.checked).map((l) => l.textContent!.trim())
  beforeEach(() => act(() => root.render(h(LibrarySettings))))
  it('고를 것은 넷뿐이고 처음 값이 골라져 있다', () => {
    expect([...box.querySelectorAll('label')].map((l) => l.textContent!.trim())).toEqual(['제목만', '제목과 지은이', '제목과 출판사', '무늬 넣기'])
    expect(checked()).toEqual(['제목과 지은이'])
    expect(box.textContent).not.toMatch(/예스24|열쇠|ISBN/)
  })
  it('고르면 견본이 바로 바뀌고 기억한다', () => {
    act(() => input('제목만').click())
    act(() => input('무늬 넣기').click())
    expect(checked()).toEqual(['제목만', '무늬 넣기'])
    expect([box.querySelectorAll('.bs-spine__author').length, box.querySelectorAll('.bs-spine svg').length]).toEqual([0, 8])
    expect([localStorage.getItem(SPINE_TEXT_KEY), localStorage.getItem(SPINE_ART_KEY)]).toEqual(['title', 'on'])
    expect(box.querySelector('[role=status]')!.textContent).toBe('')
  })
  it('저장이 막히면 말하고, 이 화면에서는 바뀐다. 다시 되면 말이 사라진다', () => {
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked)
    act(() => input('제목만').click())
    expect(checked()).toEqual(['제목만'])
    expect(box.querySelector('[role=status]')!.textContent).toMatch(/저장하지 못했다/)
    set.mockRestore()
    act(() => input('제목과 지은이').click())
    expect(box.querySelector('[role=status]')!.textContent).toBe('')
  })
  it('다른 창에서 바꾼 것을 따른다', () => {
    localStorage.setItem(SPINE_TEXT_KEY, 'title')
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: SPINE_TEXT_KEY })))
    expect(checked()).toEqual(['제목만'])
  })
})
