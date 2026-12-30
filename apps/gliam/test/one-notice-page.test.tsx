// @vitest-environment jsdom
// 한 화면이 따로 읽는 여럿 (이슈 #209, docs/plan/plan-notice-pages.md 5절): 서버에 닿지 못하면 안내 하나 · 다시 닿아 보기는 모두 · 하나만 못 읽으면 그 칸에 한 줄 · 읽지 못한 것을 "없다"고 하지 않는다. 응답은 지어낸 것
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, Route, RouterProvider, Routes } from 'react-router'
import { installKey, keyBlocked } from '@madeleine/foundry/api'
import { MockProvider } from '@madeleine/foundry/lib'
import { NO_CELLS } from '@madeleine/foundry/ui'
import { adapterNative, LigandAdapterProvider } from '@madeleine/ligand'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BooksProvider } from '../src/entities/book'
import { useSets } from '../src/entities/character-set'
import { BookPage } from '../src/pages/book'
import { BookMainPage } from '../src/pages/book-main'
import { BooksPage } from '../src/pages/books'
import { PostPage } from '../src/pages/post'
import { SetPage } from '../src/pages/set'
import { writerPath } from '../src/shared/lens'
import { WriterStatus } from '../src/widgets/writer-status'

vi.mock('@madeleine/db', () => import('../../../packages/db/src/writing.ts'))

const BOOKS = '/api/books'
const SETS = '/api/sets'
const MANIFEST = '/api/books/mock-book/manifest'
const DASHBOARD = '/api/books/mock-book/dashboard'
const ANSWERS: Record<string, unknown> = {
  [BOOKS]: { root: '/mock', source: 'mock', books: [{ id: 'mock-book', title: '지어낸 책', status: 'drafting', version: '0.1.0', path: 'books/mock-book', manifest: 'm.json', hasDashboard: true, hasManifest: true, importedAt: null, fresh: true, pendingEdits: 0 }] },
  [SETS]: { from: 'file', dropped: 0, sets: ['one', 'two'].map((name) => ({ name, status: 'ready', reason: '', title: `지어낸 세트 ${name}`, books: ['mock-book'], counts: null })) },
  [MANIFEST]: { title: '지어낸 책', groups: [{ title: '지어낸 묶음', kind: 'magazine', slug: 'a', url: null, include: true, posts: [{ key: 'p-1', title: '지어낸 글', episode: null, file: null, authorship: 'author', checks: null, brunch: null }] }] },
  [DASHBOARD]: { state: 'none' },
  '/api/sets/one': { name: 'one', notes: 0, warnings: [], write: false, set: { title: '지어낸 세트 one', books: ['mock-book'], characters: [], places: [], scenes: [], facts: [], relations: [], interviews: [] } },
}
type How = 'cut' | 'proxy' | 500 | 401
let bad: (path: string) => How | undefined = () => undefined
let asked: string[] = []
let router: ReturnType<typeof createMemoryRouter>

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let root: Root | null = null
afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

// 옆 패널도 세트 목록을 따로 읽는다 (widgets/writer-side)
const Side = () => <aside>{useSets().state.status}</aside>
// 글 화면은 떠나기를 묻는다 → 데이터 라우터가 있어야 한다
const App = () => (
  <BooksProvider>
    <Side />
    <footer>
      <WriterStatus />
    </footer>
    <main>
      <Routes>
        <Route path={writerPath('/books')} element={<BooksPage />} />
        <Route path={writerPath('/books/:bookId')} element={<BookMainPage />} />
        <Route path={writerPath('/books/:bookId/posts')} element={<BookPage />} />
        <Route path={writerPath('/books/:bookId/posts/:source/:id')} element={<PostPage />} />
        <Route path={writerPath('/books/:bookId/set')} element={<SetPage />} />
        <Route path={writerPath('/books/:bookId/set/:name')} element={<SetPage />} />
      </Routes>
    </main>
  </BooksProvider>
)
const settle = () => vi.waitFor(() => expect(document.body.textContent).not.toMatch(/불러오는 중|loading/))
async function draw(path: string) {
  asked = []
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url)
    const how = bad(url)
    if (how === 'cut') throw new TypeError('Failed to fetch')
    if (how) return new Response(how === 'proxy' ? '' : '{"detail":"지어낸 까닭"}', { status: how === 401 ? 401 : 500 })
    return new Response(JSON.stringify(ANSWERS[url]), { status: url in ANSWERS ? 200 : 404 })
  })
  root = createRoot(document.body.appendChild(document.createElement('div')))
  await act(async () =>
    root!.render(
      <MockProvider>
        <LigandAdapterProvider adapter={adapterNative}>
          <RouterProvider router={(router = createMemoryRouter([{ path: '*', element: <App /> }], { initialEntries: [writerPath(path)] }))} />
        </LigandAdapterProvider>
      </MockProvider>,
    ),
  )
  await settle()
}
const main = () => document.querySelector('main')!
const notices = () => main().querySelectorAll('[data-notice="api-down"]').length
// 폼 부품은 이 시험에 싣지 않는다 (NO_CELLS) — 그 한 줄은 자료의 것이 아니다
const failed = () => [...main().querySelectorAll('.error, .stale-note')].map((e) => e.textContent!).filter((text) => text !== NO_CELLS)
const again = async () => {
  asked = []
  await act(async () => main().querySelector<HTMLButtonElement>('.notice__action--main')!.click())
  await settle()
}
const LIES = /없음|없다|두면 여기에/

describe('닿지 못함: 안내 하나, 다시 닿으면 모두', () => {
  for (const [path, reads, shows] of [
    ['/books', [BOOKS, SETS], '지어낸 책'],
    ['/books/mock-book', [BOOKS, DASHBOARD, MANIFEST, SETS], '지어낸 세트 one'],
    ['/books/mock-book/set', [BOOKS, SETS], '지어낸 세트 one'],
  ] as const)
    for (const how of ['cut', 'proxy'] as const)
      it(`${path} (${how})`, async () => {
        bad = () => how
        await draw(path)
        expect([notices(), failed(), LIES.test(main().textContent!)]).toEqual([1, [], false])
        expect(document.querySelector('footer')!.textContent).toContain('writing: 읽지 못함')
        bad = () => undefined
        await again()
        expect([notices(), failed(), main().textContent!.includes(shows)]).toEqual([0, [], true])
        // 겹쳐 묻지 않는다: 세트 목록만 두 번 (화면과 옆 패널이 따로 읽는다)
        expect([...asked].sort()).toEqual([...reads, SETS].sort())
        expect(document.querySelector('aside')!.textContent).toBe('ready') // 옆 패널의 세트 목록도 함께 돌아온다
      })
})

describe('하나만 못 읽음: 그 칸에 한 줄, 나머지는 그대로', () => {
  for (const [path, one, line, stays] of [
    ['/books/mock-book', BOOKS, '책 목록을 불러오지 못함', '지어낸 세트 one'],
    ['/books/mock-book', MANIFEST, '글 목록을 불러오지 못함', '지어낸 세트 one'],
    ['/books/mock-book', DASHBOARD, '진척 자료를 불러오지 못했다', '지어낸 묶음'],
    ['/books/mock-book', SETS, '세트 목록을 불러오지 못함', '지어낸 묶음'],
    ['/books', SETS, '불러오지 못함', '지어낸 책'],
    ['/books', BOOKS, '책 목록을 불러오지 못함', '지어낸 세트 one'],
    ['/books/mock-book/posts', BOOKS, '책 목록을 불러오지 못함', '지어낸 글'],
    ['/books/mock-book/set', BOOKS, '책 목록을 불러오지 못함', '지어낸 세트 one'],
    ['/books/mock-book/set/one', BOOKS, '책 목록을 불러오지 못함', '지어낸 세트 one'],
    ['/books/mock-book/set/one', '/api/sets/one', '세트를 불러오지 못함', ''],
    ['/books/mock-book/posts/key/p-1', BOOKS, '책 목록을 불러오지 못함', 'mock-book'],
    ['/books/mock-book/posts/key/p-1', MANIFEST, '글 목록을 불러오지 못함', '지어낸 책'],
    ['/books/mock-book/posts', MANIFEST, '글 목록을 불러오지 못함', '지어낸 책'],
  ] as const)
    for (const how of ['cut', 500] as const)
      it(`${path} ← ${one} (${how})`, async () => {
        bad = (url) => (url === one ? how : undefined)
        await draw(path)
        expect([notices(), failed().length]).toEqual([0, 1])
        expect(failed()[0]).toContain(line)
        expect(main().textContent).toContain(stays)
        expect(main().textContent).not.toContain('두면 여기에')
      })
})

it('책 메인: 세트 이름을 적다가 서버에 닿지 못해도 적던 이름이 남고, 그만두면 빈 칸으로 시작한다', async () => {
  const press = (name: string) => act(async () => [...main().querySelectorAll('button')].find((b) => b.textContent === name)!.click())
  const field = () => main().querySelector<HTMLInputElement>('.bm-more input')
  bad = () => undefined
  await draw('/books/mock-book')
  await press('이 책의 세트 만들기')
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field(), '적던 이름')
    field()!.dispatchEvent(new Event('input', { bubbles: true }))
  })
  bad = () => 'cut'
  await press('새로 보기')
  await settle()
  // 안내가 서는 동안 칸은 감추기만 한다
  expect([notices(), field()!.closest('.reads')!.hasAttribute('hidden')]).toEqual([1, true])
  bad = () => undefined
  await again()
  expect([notices(), field()?.value, field()!.closest('[hidden]'), asked.length > 0]).toEqual([0, '적던 이름', null, true])
  await press('그만두기')
  await press('이 책의 세트 만들기')
  expect(field()!.value).toBe('')
})

// 앱을 켜 둔 채 서버가 멈춘 뒤 다른 화면으로 간다: 전에 읽어 둔 책 목록은 살아 있다는 증거가 아니다
describe('답한 뒤 끊고 옮겨 가기', () => {
  for (const [path, reads] of [
    ['/books/mock-book', [MANIFEST, DASHBOARD, SETS]],
    ['/books/mock-book/posts', [MANIFEST]],
    ['/books/mock-book/posts/key/p-1', [MANIFEST]],
    ['/books/mock-book/set', [SETS]],
    ['/books/mock-book/set/one', ['/api/sets/one']],
  ] as const)
    it(path, async () => {
      bad = () => undefined
      await draw('/books')
      bad = () => 'cut'
      asked = []
      await act(async () => router.navigate(writerPath(path)))
      await settle()
      expect([notices(), failed(), LIES.test(main().textContent!)]).toEqual([1, [], false])
      expect([...asked].sort()).toEqual([...reads].sort())
      bad = () => undefined
      await again()
      expect([notices(), failed()]).toEqual([0, []])
      expect([...asked].sort()).toEqual([...reads].sort()) // 닿지 못한 것만, 한 번씩
    })
})

it('세트 화면의 "새로 보기"는 책 목록도 읽는다', async () => {
  for (const [path, reads] of [
    ['/books/mock-book/set', [BOOKS, SETS, SETS]],
    ['/books/mock-book/set/one', [BOOKS, '/api/sets/one']],
  ] as const) {
    bad = () => undefined
    await draw(path)
    asked = []
    await act(async () => [...main().querySelectorAll('button')].find((b) => b.textContent === '새로 보기')!.click())
    await settle()
    expect([path, [...asked].sort()]).toEqual([path, [...reads].sort()])
    await act(async () => root!.unmount())
    root = null
    document.body.innerHTML = ''
  }
})

it('갈무리 보기: 못 읽은 칸의 한 줄에 까닭 글을 싣지 않는다. 모두 닿지 못하면 안내 하나', async () => {
  // 켬 값은 탭에 한 번 읽어 쥐고 있다 (foundry mock.tsx) — 초점 사건으로 다시 읽게 한다
  const resync = () => act(async () => void window.dispatchEvent(new Event('focus')))
  bad = (url) => (url === MANIFEST ? 500 : undefined)
  await draw('/books/mock-book')
  expect(failed()).toEqual(['글 목록을 불러오지 못함: Error: 지어낸 까닭'])
  localStorage.setItem('madeleine.capture-view', JSON.stringify({ v: 1, seed: 4242 }))
  await resync()
  await settle()
  expect([notices(), failed()]).toEqual([0, ['글 목록을 불러오지 못함']])
  bad = () => 'cut'
  await act(async () => [...main().querySelectorAll('button')].find((b) => b.textContent === '새로 보기')!.click())
  await settle()
  expect([notices(), failed()]).toEqual([1, []])
  localStorage.clear()
  await resync()
})

// 열쇠는 창에 한 번 걸면 풀리지 않는다 → 이 파일의 마지막
it('401: 여럿 읽는 화면도 아무 글이 없다 (열쇠 판이 맡는다)', async () => {
  bad = () => undefined
  await draw('/books')
  installKey({ onMissing: () => undefined })
  bad = () => 401
  for (const path of ['/books/mock-book', '/books/mock-book/posts', '/books/mock-book/set']) {
    await act(async () => router.navigate(writerPath(path)))
    await settle()
    expect([path, keyBlocked(), notices(), failed(), LIES.test(main().textContent!)]).toEqual([path, true, 0, [], false])
  }
})
