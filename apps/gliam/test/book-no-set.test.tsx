// @vitest-environment jsdom
// 세트를 쓰지 않는 책 (이슈 #218 걸음 1, docs/plan/plan-set-per-book.md 9절): 옆 패널 · 책의 첫 화면 · 세트 화면. 책 · 세트는 지어낸 것
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { MockProvider } from '@madeleine/foundry/lib'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { BooksProvider } from '../src/entities/book'
import { setsChanged } from '../src/entities/character-set'
import { BookMainPage } from '../src/pages/book-main'
import { SetPage } from '../src/pages/set'
import { writerPath } from '../src/shared/lens'
import { BookSide } from '../src/widgets/writer-side/ui/BookSide'

const ID = 'post-office'
const book = (over = {}) => ({ id: ID, title: '우체국 만들기', status: 'drafting', version: '0.1.0', path: `books/${ID}`, hasDashboard: false, hasManifest: true, importedAt: null, fresh: true, pendingEdits: 0, ...over })
const OTHER = { name: 'sandbar', status: 'ready', reason: '', title: '모래톱섬', books: ['wind-map'], counts: null }
const MINE = { ...OTHER, name: 'words', title: '우체국의 말', books: [ID] }
type Sets = object[] | 500 | 'wait'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let root: Root | null = null
let sets: Sets = []
let asked: string[] = []
beforeEach(() => localStorage.clear())
afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

async function draw(line: object, given: Sets, path = `/books/${ID}`) {
  sets = given
  asked = []
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url)
    if (url === '/api/sets' && sets === 'wait') return new Promise(() => undefined)
    if (url === '/api/sets' && sets === 500) return new Response('{"detail":"x"}', { status: 500 })
    const body = url === '/api/books' ? { root: '/mock', source: 'mock', books: [book(line)] } : url === '/api/sets' ? { from: 'file', dropped: 0, sets } : url.endsWith('/manifest') ? { title: '우체국 만들기', groups: [] } : []
    return new Response(JSON.stringify(body), { status: 200 })
  })
  const at = document.body.appendChild(document.createElement('div'))
  root = createRoot(at)
  const set = path.endsWith('/set') ? { view: '' } : undefined
  const router = createMemoryRouter([{ path: '*', element: <BooksProvider><nav><BookSide bookId={ID} at={set ? undefined : 'main'} set={set} /></nav><main>{set ? <SetPage /> : <BookMainPage />}</main></BooksProvider> }].map((r) => ({ ...r, path: writerPath(set ? '/books/:bookId/set' : '/books/:bookId') })), { initialEntries: [writerPath(path)] })
  await act(async () => root!.render(<MockProvider><RouterProvider router={router} /></MockProvider>))
  await vi.waitFor(() => {
    if (at.textContent!.includes('불러오는 중') && sets !== 'wait') throw new Error('아직')
  })
  return at
}
const side = (at: Element) => [...at.querySelectorAll('nav ul[aria-labelledby] > li')].map((li) => li.textContent)
const heads = (at: Element) => [...at.querySelectorAll('main .section-title')].map((h) => h.textContent)
const seen = (at: Element) => [side(at), heads(at)]
const NONE = [['메인', '글'], []]

it('세트를 쓰지 않는 책: 옆 패널의 세트도 첫 화면의 묶인 세트도 서지 않는다. 남의 세트는 세지 않는다', async () => {
  const at = await draw({ noSet: true }, [OTHER])
  expect(seen(at)).toEqual(NONE)
  expect([at.querySelector('nav')!.textContent!.includes('세트'), at.querySelector('main')!.textContent!.includes('세트'), at.querySelector('.bm-pair')!.childNodes.length]).toEqual([false, false, 0])
})
it('적지 않은 책은 지금 그대로다', async () => {
  expect(seen(await draw({}, [OTHER]))).toEqual([['메인', '글', '세트', '묶인 세트 없음'], ['묶인 세트']])
})
it('묶인 세트가 있으면 보이고, 묶으면 다시 선다. 다시 읽는 동안 사라지지 않는다', async () => {
  const at = await draw({ noSet: true }, [OTHER])
  sets = [OTHER, MINE]
  await act(async () => setsChanged())
  const shown = [['메인', '글', '세트', '우체국의 말'], ['묶인 세트']]
  await vi.waitFor(() => expect(seen(at)).toEqual(shown))
  const section = at.querySelector('main .section-title')
  sets = 'wait'
  await act(async () => setsChanged())
  expect([side(at).slice(0, 3), heads(at), at.querySelector('main .section-title') === section]).toEqual([['메인', '글', '세트'], ['묶인 세트'], true])
})
it('세트 목록을 읽는 동안은 서지 않고, 읽지 못했으면 선다', async () => {
  expect(side(await draw({ noSet: true }, 'wait'))).toEqual(NONE[0])
  await act(async () => root?.unmount())
  document.body.innerHTML = ''
  const at = await draw({ noSet: true }, 500)
  expect(seen(at)).toEqual([['메인', '글', '세트', '세트 목록을 읽지 못함'], ['묶인 세트']])
})
it('세트 화면을 주소로 바로 열면: 쓰지 않는 책은 까닭을 적고, 책 화면에 없는 단추를 가리키지 않는다', async () => {
  const text = async (line: object) => {
    const t = (await draw(line, [], `/books/${ID}/set`)).querySelector('main')!.textContent!
    await act(async () => root?.unmount())
    document.body.innerHTML = ''
    return [t.includes('이 책에 묶인 세트가 없다'), t.includes('"set": false'), t.includes('이 책의 세트 만들기')]
  }
  expect([await text({ noSet: true }), await text({})]).toEqual([[true, true, false], [true, false, true]])
})
it('갈무리 보기: 세트를 묻지 않고 덮개가 그대로 선다', async () => {
  localStorage.setItem('madeleine.capture-view', JSON.stringify({ v: 1, seed: 4242 }))
  // 켬 값은 탭에 한 번 읽어 쥐고 있다 — 초점 사건으로 다시 읽게 한다. 이 뒤로는 켬이라 이 시험이 맨 끝이다
  const holder = createRoot(document.createElement('div'))
  await act(async () => holder.render(<MockProvider>{null}</MockProvider>))
  await act(async () => void window.dispatchEvent(new Event('focus')))
  await act(async () => holder.unmount())
  const at = await draw({ noSet: true }, [MINE])
  expect(asked).not.toContain('/api/sets')
  expect([side(at).slice(0, 3), heads(at), at.innerHTML.includes('우체국의 말')]).toEqual([['메인', '글', '세트'], ['묶인 세트'], false])
})
