// @vitest-environment jsdom
// 세트의 장면 카드를 실제로 그려 본다 (이슈 #177, docs/plan/plan-storyline.md 10절). 세트는 지어낸 "모래톱섬" (fixtures/mock-set.mjs)
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { MockProvider } from '@madeleine/foundry/lib'
import { afterEach, expect, it, vi } from 'vitest'
import { buildSet } from '../api/sets/read'
import { BooksProvider } from '../src/entities/book'
import type { CharacterSet } from '../src/entities/character-set'
import { SetPage } from '../src/pages/set'
import { writerPath } from '../src/shared/lens'
import { buildMockSet } from './fixtures/mock-set.mjs'

vi.mock('@madeleine/db', () => import('../../../packages/db/src/writing.ts'))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const set = buildSet('mock-set', [...(buildMockSet() as Map<string, string>)].filter(([k]) => k.endsWith('.md') && !k.startsWith('.')).map(([path, text]) => ({ path, text }))).set as CharacterSet
let root: Root | null = null
afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

async function draw(path: string) {
  Element.prototype.scrollIntoView = () => undefined
  const asked: string[] = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    asked.push(init?.method ?? 'GET')
    return new Response(JSON.stringify(url === '/api/books' ? { root: '', source: '', books: [] } : { name: 'mock-set', set, notes: 24, warnings: [], write: { enabled: false, reason: '' }, files: [] }))
  })
  const at = document.body.appendChild(document.createElement('div'))
  const router = createMemoryRouter(['/set/:name/:view', '/set/:name'].map((p) => ({ path: writerPath(p), element: <SetPage /> })), { initialEntries: [writerPath(`/set/mock-set${path}`)] })
  root = createRoot(at)
  await act(async () =>
    root!.render(
      <MockProvider>
        <BooksProvider>
          <RouterProvider router={router} />
        </BooksProvider>
      </MockProvider>,
    ),
  )
  await vi.waitFor(() => {
    if (!at.querySelector('.view-links')) throw new Error('아직')
  })
  const click = (el?: Element | null) => act(async () => (el as HTMLElement).click())
  const link = (name: string) => [...at.querySelectorAll('a')].find((a) => a.textContent === name)
  return { at, asked, router, click, link, cards: () => [...at.querySelectorAll('.sc-card')], where: () => router.state.location.pathname + router.state.location.search }
}
const known = (at: Element, within: string) => Object.fromEntries([...at.querySelectorAll(`${within} [data-known]`)].map((e) => [`${e.getAttribute('data-who')}/${e.getAttribute('data-order') ?? ''}`, e.getAttribute('data-known')]))

it('카드의 수 = 장면의 수, 곁 칸의 아는 것의 수 = 표의 수', async () => {
  const p = await draw('/cards')
  expect([p.cards().length, p.at.querySelector('.sc-side')]).toEqual([set.scenes.length, null])
  const seen: Record<string, string | null> = {}
  for (const [i, s] of set.scenes.entries()) {
    await p.click(p.cards()[i])
    const here = known(p.at, '.sc-side')
    expect(Object.keys(here).length).toBe(s.present.length)
    for (const [k, n] of Object.entries(here)) seen[`${k}${s.order}`] = n
  }
  await p.click(p.link('표'))
  expect(known(p.at, '.cs-matrix')).toMatchObject(seen)
  expect(new Set(Object.values(seen)).size).toBeGreaterThan(1) // 모두 같은 수라서 맞은 것이 아니다
  expect(p.asked.every((m) => m === 'GET')).toBe(true)
})

it('고른 장면이 무대와 핫시팅으로 따라가고, 카드로 돌아와도 열려 있다. 장소로 묶은 것은 다른 장면을 골라도 남는다', async () => {
  const p = await draw('/cards?by=place')
  const card = (order: number) => p.cards().find((c) => c.textContent!.includes(`장면 ${order} `))
  await p.click(card(2))
  await p.click(card(3))
  expect(p.where()).toMatch(/cards\?by=place&scene=3&who=/)
  await p.click(p.link('무대로'))
  expect(p.at.querySelector('.cs-board')!.getAttribute('aria-label')).toBe('장면 3 무대')
  await p.click(p.link('카드'))
  expect(p.at.querySelector('.sc-side h3')!.textContent).toBe(set.scenes[2].title)
  await p.click(p.link('핫시팅으로'))
  expect(p.where()).toMatch(/hotseat\?scene=3&who=/)
  expect(p.at.querySelector('.set-page')!.textContent).toContain(set.scenes[2].title)
})
