// @vitest-environment jsdom
// 상황에 여럿 담기 — 화면 (이슈 #196 걸음 3-1, docs/spec/spec-situations.md 5-5절 · 6절, docs/security/security-situations.md SI9 · SI11).
// 요청은 모두 가로챈 지어낸 답이다. 서버의 규칙은 situation-items.test.ts
import { createElement as h } from 'react'
import { flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PERSONAS } from '../src/app/personas'
import { SituationLens } from '../src/app/situation'
import { SituationsProvider, type Situation } from '../src/entities/situation'
import { SchemaPage } from '../src/pages/schema-page'
import { CAPTURE_KEY } from '../../../packages/foundry/src/shared/lib/capture'
import { MockProvider } from '@madeleine/foundry/lib'
import { PersonaListProvider, PersonaPrefsProvider } from '@madeleine/foundry/persona'
import { adapterNative, LigandAdapterProvider } from '@madeleine/ligand'
import keywordsPage from '../../../schemas/pages/ceo/keywords.json'
import linksPage from '../../../schemas/pages/ceo/links.json'

const [A, B, C, D] = ['s-aaaaaa', 's-bbbbbb', 's-cccccc', 's-dddddd']
const situation = (id: string, label: string, badge: string, away?: string): Situation => ({ id, label, badge, seen: '0'.repeat(64), held: { links: 0, keywords: 0 }, ...(away && { away }) })
const FOUR = [situation(A, '출간', '출'), situation(B, '이사', '집'), situation(C, '여행', '여'), situation(D, '지난 일', '지', '2026-12-01')]
const T = '2026-12-01T00:00:00.000Z'
type R = { id: number; situationIds: string[] }
const rowsOf = (n: number, links: boolean): R[] =>
  Array.from({ length: n }, (_, i) => ({ id: i + 1, ...(links ? { url: `https://site.example/${String(i + 1).padStart(3, '0')}`, label: `링크 ${i + 1}` } : { term: `낱말 ${i + 1}`, aliases: [] }), note: '', lens: [], labelIds: [], situationIds: [], createdAt: T, updatedAt: T }))

let list: Situation[]
let tables: Record<string, R[]>
let sent: { id: string; add?: string[]; remove?: string[] }[]
let refuse: { status: number; body: object } | null
let gate: Promise<void> | null
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })
beforeEach(() => {
  list = FOUR
  tables = { 'portal.links': rowsOf(5, true), 'portal.keywords': rowsOf(5, false) }
  sent = []
  refuse = null
  gate = null
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const { pathname } = new URL(url, 'http://x')
    const items = /^\/api\/situations\/([^/]+)\/items$/.exec(pathname)
    if (items) {
      const body = JSON.parse(String(init!.body)) as { add?: string[]; remove?: string[] }
      sent.push({ id: items[1], ...body })
      await gate
      if (refuse) return json(refuse.body, refuse.status)
      const done: { added: string[]; removed: string[]; had: number } = { added: [], removed: [], had: 0 }
      for (const [on, all] of [[true, body.add ?? []], [false, body.remove ?? []]] as const)
        for (const x of all) {
          const row = tables[`portal.${x.split(':')[0]}s`].find((r) => r.id === Number(x.split(':')[1]))!
          if (row.situationIds.includes(items[1]) === on) done.had += on ? 1 : 0
          else {
            row.situationIds = on ? [...row.situationIds, items[1]].sort() : row.situationIds.filter((s) => s !== items[1])
            done[on ? 'added' : 'removed'].push(x)
          }
        }
      return json(done)
    }
    if (init?.method && init.method !== 'GET') throw new Error(`쓰는 요청: ${pathname}`)
    if (pathname === '/api/situations') return json({ situations: list, problems: [] })
    if (pathname === '/api/pages') return json({ pages: [linksPage, keywordsPage], homes: [], errors: [] })
    const table = pathname.replace('/api/data/', '')
    return json(tables[table] ?? [])
  })
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  Object.assign(HTMLElement.prototype, { scrollIntoView() {} })
  window.localStorage.clear()
  window.history.replaceState(null, '', '/')
})
const roots: Root[] = []
const clear = () => {
  roots.splice(0).forEach((r) => r.unmount())
  document.body.replaceChildren()
}
afterEach(() => {
  clear()
  vi.unstubAllGlobals()
})

const until = (ok: () => unknown) => vi.waitFor(() => expect(ok()).toBeTruthy(), { timeout: 5000, interval: 5 })
let box: HTMLElement
// at = 상황 id면 그 안, 없으면 페르소나(ceo)의 화면
async function open(name: 'links' | 'keywords', at?: string, off = false) {
  clear()
  box = document.body.appendChild(document.createElement('div'))
  const root = createRoot(box)
  roots.push(root)
  const base = at ? `/cns/${at}` : '/cns/ceo'
  const page = h(SchemaPage, { persona: 'ceo', route: name, fallback: null } as never)
  const router = createMemoryRouter([{ path: '*', element: h(SituationLens, null, page) }], { initialEntries: [`${base}/${name}`] })
  const tree = h(LigandAdapterProvider, { adapter: adapterNative, children: h(RouterProvider, { router }) })
  flushSync(() => root.render(h(MockProvider, null, h(PersonaListProvider, { value: PERSONAS }, h(PersonaPrefsProvider, null, h(SituationsProvider, { off }, tree))))))
  await until(() => box.querySelector('.kb-rows'))
}
const $ = (q: string) => box.querySelector<HTMLElement>(q)
const press = (el: Element | null, init: MouseEventInit = {}) => flushSync(() => void el!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...init })))
const listbox = () => $('.kb-rows')!
const key = (k: string, init: KeyboardEventInit = {}, on: HTMLElement = listbox()) => flushSync(() => void on.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init })))
const option = (id: number) => box.querySelector<HTMLElement>(`[id$="-row-${id}"]`)
const chosen = () => [...box.querySelectorAll('.kb-rows [role=option][aria-selected=true]')].map((o) => Number(o.id.split('-').at(-1))).sort((a, b) => a - b)
const said = () => $('.kb-pick__said')?.firstChild?.textContent?.trim() ?? ''
const choose = (id: string) => {
  const s = $('.kb-pick select') as HTMLSelectElement
  s.value = id
  flushSync(() => void s.dispatchEvent(new Event('change', { bubbles: true })))
}
const held = (table: string, id: string) => tables[table].filter((r) => r.situationIds.includes(id)).map((r) => r.id)
const begin = async () => {
  await until(() => $('[data-pick]'))
  press($('[data-pick]'))
}

describe.each([['links', 'portal.links', 'link'], ['keywords', 'portal.keywords', 'keyword']] as const)('여럿 고르기 — %s', (name, table, kind) => {
  it('쓰는 중인 상황이 없거나 빌드면 단추도 표시도 없다', async () => {
    list = [FOUR[3]]
    tables[table][0].situationIds = [D, 's-zzzzzz']
    await open(name)
    await until(() => option(1))
    expect([$('[data-pick]'), $('.sit-marks')]).toEqual([null, null])
    press(option(1)!.querySelector('button'))
    await until(() => $('.kb-exp'))
    expect($('.sit-checks')).toBe(null)
    list = FOUR
    await open(name, undefined, true)
    await until(() => option(1))
    expect([$('[data-pick]'), $('.sit-marks')]).toEqual([null, null])
  })
  it('글쇠만으로: 고르고 이어 고르고 담고 되돌린다. 초점은 목록에 남는다', async () => {
    await open(name, A)
    press($('[data-scope=all]'))
    await begin()
    expect([listbox().getAttribute('aria-multiselectable'), document.activeElement === listbox(), chosen()]).toEqual(['true', true, []])
    key(' ')
    key('ArrowDown', { shiftKey: true })
    key('ArrowDown', { shiftKey: true })
    expect(chosen()).toEqual([1, 2, 3])
    key('ArrowDown')
    key('ArrowDown')
    key('Enter')
    key('Enter', { repeat: true })
    expect(chosen()).toEqual([1, 2, 3, 5])
    key('ArrowUp', { shiftKey: true })
    key(' ')
    expect(chosen()).toEqual([1, 2, 3, 5])
    const go = $('[data-hold]')!
    expect([go.textContent, ($('.kb-pick select') as HTMLSelectElement).value]).toEqual(['4개 담기', A]) // 상황 안에서는 지금 상황
    go.focus()
    press(go)
    await until(() => said())
    expect([said(), sent, chosen(), document.activeElement === listbox()]).toEqual(['「출간」에 4개를 담았다', [{ id: A, add: [1, 2, 3, 5].map((n) => `${kind}:${n}`) }], [], true])
    press($('[data-undo]'))
    await until(() => said().startsWith('되돌렸다'))
    expect([sent.at(-1), held(table, A)]).toEqual([{ id: A, remove: [1, 2, 3, 5].map((n) => `${kind}:${n}`) }, []])
    key('a', { metaKey: true })
    expect(chosen()).toEqual([1, 2, 3, 4, 5])
    key('Escape')
    expect([$('.kb-pick'), listbox().hasAttribute('aria-multiselectable')]).toEqual([null, false])
  })
  it('누르기와 Shift+누르기. 이미 담긴 것은 세어 말하고, 되돌리기는 새로 담긴 것만 뺀다', async () => {
    tables[table][1].situationIds = [B]
    await open(name)
    await begin()
    expect([$('[data-hold]')!.getAttribute('aria-disabled'), ($('.kb-pick select') as HTMLSelectElement).value]).toEqual(['true', '']) // 페르소나에서 여럿이면 고르게 한다
    press(option(1)!.querySelector('button'))
    press(option(3)!.querySelector('button'), { shiftKey: true })
    expect([chosen(), $('.kb-exp')]).toEqual([[1, 2, 3], null])
    press($('[data-hold]'))
    expect(sent).toEqual([])
    choose(B)
    expect([$('[data-hold]')!.textContent, $('[data-drop]')!.textContent]).toEqual(['2개 담기', '1개 빼기'])
    press($('[data-hold]'))
    await until(() => said())
    expect([said(), held(table, B)]).toEqual(['「이사」에 2개를 담았다. 1개는 이미 담겨 있었다', [1, 2, 3]])
    press($('[data-undo]'))
    await until(() => said().startsWith('되돌렸다'))
    expect(held(table, B)).toEqual([2])
  })
  it('거르기로 안 보이게 된 것은 고른 것에서 빠지고, 다시 보여도 돌아오지 않는다', async () => {
    tables[table][0].situationIds = [A]
    await open(name, A)
    press($('[data-scope=all]'))
    await begin()
    key('a', { ctrlKey: true })
    expect(chosen().length).toBe(5)
    press($('[data-scope=held]'))
    expect(chosen()).toEqual([1])
    press($('[data-scope=all]'))
    expect(chosen()).toEqual([1])
  })
  it('거절: 하나가 휴지통이면 그 이름을 말하고 그 줄만 고른 것에서 빠진다. 치워 둔 상황이면 고른 것이 남고 담을 곳을 비운다', async () => {
    await open(name)
    await begin()
    choose(A)
    key('a', { metaKey: true })
    refuse = { status: 400, body: { detail: '하나도 바꾸지 않았다', items: [`${kind}:2`] } }
    const word = name === 'links' ? '링크 2' : '낱말 2'
    tables[table] = tables[table].filter((r) => r.id !== 2)
    press($('[data-hold]'))
    await until(() => said() && !option(2))
    expect([said(), chosen(), $('[data-undo]')]).toEqual([`「${word}」: 하나도 바꾸지 않았다`, [1, 3, 4, 5], null])
    refuse = { status: 409, body: { detail: '치워 둔 상황이다' } }
    list = list.map((s) => (s.id === A ? { ...s, away: '2026-12-23' } : s))
    press($('[data-hold]'))
    await until(() => said() === '치워 둔 상황이다' && ($('.kb-pick select') as HTMLSelectElement).value === '')
    expect([chosen(), $('[data-hold]')!.getAttribute('aria-disabled')]).toEqual([[1, 3, 4, 5], 'true'])
  })
  it('줄의 배지: 쓰는 중인 것 둘까지와 +N. 담긴 것만 볼 때 지금 상황은 뺀다', async () => {
    tables[table][0].situationIds = [A, B, C, D, 's-zzzzzz']
    await open(name, A)
    const marks = () => [...option(1)!.querySelectorAll('.sit-held')].map((m) => m.textContent)
    await until(() => option(1))
    expect(marks()).toEqual(['여여행', '집이사'])
    press($('[data-scope=all]'))
    expect(marks()).toEqual(['여여행', '집이사', '+1'])
    expect(option(1)!.querySelector('.sit-marks')!.textContent).toMatch(/^담긴 상황 .*출간$/)
  })
  it('옆 칸의 "담긴 상황": 켜면 바로 담고 끄면 뺀다. 보내는 동안 또 눌러도 한 번이다', async () => {
    await open(name, A)
    press($('[data-scope=all]'))
    press(option(2)!.querySelector('button'))
    await until(() => $('.sit-checks'))
    const boxes = () => [...box.querySelectorAll<HTMLInputElement>('.sit-checks input')]
    expect([[...box.querySelectorAll('.sit-checks label')].map((l) => l.textContent!.trim()), boxes().map((b) => b.checked)]).toEqual([['여 여행', '집 이사', '출 출간 지금 여기'], [false, false, false]])
    let go = () => undefined as void
    gate = new Promise((r) => (go = r))
    press(boxes()[2])
    press(boxes()[1])
    expect(boxes().map((b) => b.checked)).toEqual([false, false, true])
    go()
    await until(() => $('.kb-bar__said')!.textContent === '「출간」에 담았다')
    expect([sent, held(table, A)]).toEqual([[{ id: A, add: [`${kind}:2`] }], [2]])
    await until(() => boxes()[2].checked)
    press(boxes()[2])
    await until(() => $('.kb-bar__said')!.textContent === '「출간」에서 뺐다')
    expect(held(table, A)).toEqual([])
  })
  it('갈무리 보기: 이름 · 배지 · id가 문서 어디에도 없고, 고르거나 담지 못한다 (SI9)', async () => {
    list = FOUR.map((s) => ({ ...s, label: '표식이름', badge: '표식' }))
    tables[table][0].situationIds = [A, B, C]
    await open(name)
    await begin()
    window.localStorage.setItem(CAPTURE_KEY, JSON.stringify({ v: 1, seed: 7 }))
    flushSync(() => void window.dispatchEvent(new Event('focus'))) // 고르는 중에 켰다
    try {
      await until(() => !$('[data-pick]'))
      expect([$('.sit-held')!.textContent, $('.kb-pick')]).toEqual(['상상황', null])
      press(box.querySelector('.kb-rows [role=option] button'))
      await until(() => $('.kb-exp'))
      expect([/표식|s-[abcd]{6}/.exec(document.documentElement.outerHTML), $('.sit-checks')]).toEqual([null, null])
    } finally {
      window.localStorage.removeItem(CAPTURE_KEY)
      flushSync(() => void window.dispatchEvent(new Event('focus')))
    }
  })
  it('쪽을 넘겨도 남고, 200개를 넘으면 꺼진다', async () => {
    tables[table] = rowsOf(201, name === 'links')
    await open(name)
    await begin()
    choose(A)
    key(' ')
    key('PageDown')
    key(' ')
    expect([$('.kb-pick__n')!.textContent, option(1)]).toEqual(['2개 고름', null])
    key('a', { metaKey: true })
    expect([$('.kb-pick__n')!.textContent, $('.kb-pick [role=status]')!.textContent, $('[data-hold]')!.getAttribute('aria-disabled')]).toEqual(['201개 고름', '한 번에 200개까지', 'true'])
    press($('[data-hold]'))
    expect(sent).toEqual([])
    key(' ')
    press($('[data-hold]'))
    await until(() => said())
    expect([said(), sent[0].add!.length]).toEqual(['「출간」에 200개를 담았다', 200])
    press($('[data-undo]'))
    await until(() => said() === '되돌렸다 — 200개')
    expect(held(table, A)).toEqual([])
  }, 30_000)
})

it('키워드: 고르는 동안 찾기 칸의 Enter는 새 키워드를 더하지 않는다. Esc는 찾는 말부터 지운다', async () => {
  await open('keywords')
  await begin()
  const q = $('.kb-find__input') as HTMLInputElement
  const type = (v: string) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(q, v)
    flushSync(() => void q.dispatchEvent(new Event('input', { bubbles: true })))
  }
  type('없는 낱말')
  expect($('.kb-row--new')).toBe(null)
  key('Enter', {}, q) // 더하면 쓰는 요청이라 fetch가 던진다
  type('낱말 3')
  key('Enter', {}, q)
  expect(chosen()).toEqual([3])
  key('Escape', {}, q)
  expect([q.value, !!$('.kb-pick')]).toEqual(['', true])
  key('Escape', {}, q)
  expect($('.kb-pick')).toBe(null)
})
