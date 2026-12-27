// @vitest-environment jsdom
// 책과 책의 문서를 오가는 길 (이슈 #217 걸음 5, docs/spec/spec-book-reading.md 3절). 책은 지어낸 것이다 — 화면 쪽. API 쪽은 book-docs-api.test.ts
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { MockProvider } from '@madeleine/foundry/lib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BooksFixed, mockBookList, type Book, type BookList } from '../src/entities/book'
import { BookSide } from '../src/widgets/writer-side/ui/BookSide'

const ID = 'post-office'

describe('책 안의 옆 패널', () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  let root: Root | null = null
  afterEach(async () => {
    await act(async () => root?.unmount())
    document.body.innerHTML = ''
    vi.unstubAllGlobals()
  })
  async function rows(docs: Book['docs'], { id = ID, seed }: { id?: string; seed?: number } = {}) {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ from: 'file', dropped: 0, sets: [] })))
    const list: BookList = { root: '/mock', source: 'mock', books: [{ id: ID, title: '우체국 만들기', status: 'drafting', version: '1', path: 'x', hasDashboard: false, hasManifest: true, importedAt: null, fresh: true, noSet: true, pendingEdits: 0, docs }] }
    const at = document.body.appendChild(document.createElement('div'))
    root = createRoot(at)
    const router = createMemoryRouter([{ path: '*', element: <BooksFixed list={seed === undefined ? list : mockBookList(list, seed)}><BookSide bookId={id} at="main" set={undefined} /></BooksFixed> }])
    await act(async () => root!.render(<MockProvider><RouterProvider router={router} /></MockProvider>))
    return [...at.querySelectorAll<HTMLAnchorElement>('a[href^="/docs/"]')]
  }
  const said = (links: HTMLAnchorElement[]) => links.map((a) => [a.textContent, a.getAttribute('href'), a.target])
  it('지어진 것만 줄이 선다. 원문이 먼저이고 같은 창으로 간다', async () => {
    expect(said(await rows({ desk: true, draft: true }))).toEqual([['원문 ↗', `/docs/books/${ID}/draft/`, ''], ['데스크 ↗', `/docs/books/${ID}/desk/`, '']])
    expect(said(await rows({ desk: true, draft: false }))).toEqual([['데스크 ↗', `/docs/books/${ID}/desk/`, '']])
  })
  it('지어진 것이 없거나 · 칸이 없거나(개발 사이트 · 공개판) · 목록에 없는 책이면 줄이 없다', async () => {
    expect([await rows({ desk: false, draft: false }), await rows(undefined), await rows({ desk: true, draft: true }, { id: 'nobody' })]).toEqual([[], [], []])
  })
  it('갈무리 보기: 고리의 주소에 책의 이름이 없다', async () => {
    localStorage.setItem('madeleine.capture-view', JSON.stringify({ v: 1, seed: 4242 }))
    // 켬 값은 탭에 한 번 읽어 쥐고 있다 — 이 뒤로는 켬이라 이 시험이 맨 끝이다
    const holder = createRoot(document.createElement('div'))
    await act(async () => holder.render(<MockProvider>{null}</MockProvider>))
    await act(async () => void window.dispatchEvent(new Event('focus')))
    await act(async () => holder.unmount())
    const links = await rows({ desk: true, draft: true }, { seed: 4242 })
    expect(said(links).map(([, href]) => href)).toEqual(['/docs/books', '/docs/books'])
    expect(document.body.innerHTML).not.toMatch(/post-office|우체국/)
  })
})
