// @vitest-environment jsdom
// 책의 고치기 안의 책 레이블 칸과 설정의 두 묶음 (이슈 #211, docs/plan/plan-bookshelf.md 15-3절). 요청은 모두 가로챈 지어낸 답이다
import { createElement as h, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { byPosition, getLabels, getLabelSides, type Label } from '../src/entities/label'
import { LabelSettings } from '../src/widgets/label-settings'
import { BookLabels } from '../src/widgets/schema-views/expand/library/BookLabels'

type Row = Label & { scope: string | null; deletedAt: string | null }
const row = (id: number, name: string, more: Partial<Row> = {}): Row => ({ id, name, color: 'blue', description: '', position: id, scope: 'books', deletedAt: null, ...more })
let rows: Row[]
let sent: [string, unknown][]
let root: Root
let box: HTMLElement
beforeEach(() => {
  rows = [row(1, '요리', { scope: 'words' }), row(2, '요리'), row(3, '소설'), row(4, '옛것', { deletedAt: 'x' })]
  sent = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })
    const path = url.replace(/^.*portal\.labels/, '')
    if (init?.method !== 'POST') return json(path === '/usage' ? { 1: { keywords: 2, links: 1, library: 9 }, 2: { keywords: 9, links: 9, library: 3 } } : rows.filter((r) => !r.deletedAt))
    const body = JSON.parse(String(init.body)) as { name: string; scope: string }
    sent.push([path, body])
    if (path.endsWith('/restore')) return json({ row: { ...rows.find((r) => `/${r.id}/restore` === path)!, deletedAt: null }, changed: 1 })
    const same = rows.find((r) => r.scope === body.scope && r.name === body.name)
    return same ? json({ detail: '이미 있다', ...(same.deletedAt && { trashed: same.id }) }, 409) : json(row(9, body.name))
  })
  box = document.body.appendChild(document.createElement('div'))
  root = createRoot(box)
})
afterEach(() => {
  flushSync(() => root.unmount())
  box.remove()
  vi.unstubAllGlobals()
})
const show = (node: ReactNode) => flushSync(() => root.render(node))
const later = () => new Promise((r) => setTimeout(r, 20))

let picked: string[]
function Form({ start = ['2'], labels: first = rows.filter((r) => r.scope === 'books' && !r.deletedAt) as Label[] }: { start?: string[]; labels?: Label[] }) {
  const [value, setValue] = useState(start)
  const [labels, setLabels] = useState(first)
  picked = value
  return h(BookLabels, { value, labels, onChange: setValue, onAdded: (l: Label) => setLabels((all) => byPosition([...all, l])) })
}
const input = () => box.querySelector<HTMLInputElement>('.bl__name')!
const type = (text: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(), text)
  flushSync(() => input().dispatchEvent(new Event('input', { bubbles: true })))
}
const press = async (key: string, more: KeyboardEventInit = {}) => {
  let up = false
  const seen = () => (up = true)
  document.body.addEventListener('keydown', seen)
  flushSync(() => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more })))
  document.body.removeEventListener('keydown', seen)
  await later()
  return up
}
const names = () => [...box.querySelectorAll('.bl__item')].map((e) => e.textContent)

describe('쓰는 곳마다 두 목록', () => {
  it('책 레이블은 책장에만, 나머지는 키워드 · 링크에만', async () => {
    expect((await getLabels('words')).map((l) => l.id)).toEqual([1])
    expect((await getLabels('books')).map((l) => l.id)).toEqual([2, 3])
  })
  it('쓰는 곳이 비어 오면 아직 가르지 않은 것이라 양쪽에 다 보인다', async () => {
    rows = rows.map((r) => ({ ...r, scope: null }))
    const { words, books } = await getLabelSides()
    expect([words.length, books.length]).toEqual([3, 3])
  })
})

describe('고치기에서 바로 만들기', () => {
  it('이름을 치면 걸러지고, 없는 이름이면 Enter로 책 레이블을 만들어 고른다. 초점은 이름 칸에 남는다', async () => {
    show(h(Form))
    input().focus()
    type('소')
    expect([names(), box.querySelector('.bl__make')?.textContent]).toEqual([['소설'], '「소」 만들기'])
    type('항해')
    await press('Enter', { isComposing: true }) // 한글을 짜는 중의 Enter
    expect(sent).toEqual([])
    await press('Enter')
    expect(sent).toEqual([['', { name: '항해', scope: 'books' }]])
    expect([picked, names(), input().value, document.activeElement === input()]).toEqual([['2', '9'], ['요리', '소설', '항해'], '', true])
  })
  it('있는 이름은 만들지 않고 고른다. 이미 골랐으면 그대로다', async () => {
    show(h(Form))
    input().focus()
    for (const name of [' 소설 ', '요리']) {
      type(name)
      expect(box.querySelector('.bl__make')).toBe(null)
      await press('Enter')
    }
    expect([picked, sent]).toEqual([['2', '3'], []])
  })
  it('휴지통에 같은 이름이 있으면 되살리기가 나오고, 되살리면 골라진다', async () => {
    show(h(Form))
    input().focus()
    type('옛것')
    await press('Enter')
    expect([picked, box.querySelector('.bl__make button')?.textContent]).toEqual([['2'], '「옛것」 되살리기'])
    await press('Enter')
    expect([sent.at(-1)![0], picked]).toEqual(['/4/restore', ['2', '4']])
  })
  it('스무 개면 만들기를 누를 수 없고 까닭이 보인다. 푸는 것은 된다', async () => {
    show(h(Form, { start: Array.from({ length: 20 }, (_, i) => String(i + 2)) }))
    input().focus()
    type('새것')
    await press('Enter')
    expect([sent, box.querySelector<HTMLButtonElement>('.bl__make button')!.disabled, box.textContent!.includes('20개까지')]).toEqual([[], true, true])
    type('')
    expect([...box.querySelectorAll<HTMLInputElement>('[type=checkbox]')].map((b) => b.disabled)).toEqual([false, false])
  })
  it('둘 이상 고르면 꽂을 선반을 고른다. 고른 것이 맨 앞으로 가고, 휴지통의 번호와 나머지 차례는 그대로다', () => {
    show(h(Form))
    const shelf = () => box.querySelector<HTMLSelectElement>('.bl__shelf select')
    expect(shelf()).toBe(null)
    flushSync(() => box.querySelectorAll<HTMLInputElement>('[type=checkbox]')[1].click())
    expect([picked, shelf()!.selectedOptions[0].text, [...shelf()!.options].map((o) => o.text)]).toEqual([['2', '3'], '요리', ['요리', '소설']])
    show(h(Form, { key: 'b', start: ['4', '2', '3'] }))
    expect(shelf()!.selectedOptions[0].text).toBe('요리') // 첫 번호는 휴지통에 있다
    flushSync(() => {
      shelf()!.value = '3'
      shelf()!.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect([picked, shelf()!.selectedOptions[0].text]).toEqual([['3', '4', '2'], '소설'])
  })
  it('첫 Esc는 친 이름만 지우고, 빈 칸의 Esc는 옆 칸으로 올라간다', async () => {
    show(h(Form))
    input().focus()
    type('항')
    expect([await press('Escape'), input().value, await press('Escape')]).toEqual([false, '', true])
  })
})

describe('설정의 두 묶음', () => {
  it('붙은 수는 제 쪽의 것만, 만들면 그 묶음의 쪽으로 보낸다', async () => {
    let count = 0
    show(h(MemoryRouter, null, h(LabelSettings, { onCount: (n: number) => (count = n) })))
    await later()
    const groups = [...box.querySelectorAll('.ls-group')]
    expect(groups.map((g) => [g.id, g.querySelector('h4')!.textContent, [...g.querySelectorAll('.ls-row__use')].map((e) => e.textContent)])).toEqual([
      ['word-labels', '키워드 · 링크', ['키워드 2 · 링크 1']],
      ['book-labels', '책', ['책 3', '책 0']],
    ])
    expect(count).toBe(3)
    for (const g of groups) {
      flushSync(() => g.querySelector<HTMLButtonElement>('.ls-btn--main')!.click())
      const name = g.querySelector<HTMLInputElement>('form input')!
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(name, '항해')
      flushSync(() => name.dispatchEvent(new Event('input', { bubbles: true })))
      flushSync(() => g.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
      await later()
    }
    expect(sent.map(([, b]) => (b as { scope: string }).scope)).toEqual(['words', 'books'])
  })
})
