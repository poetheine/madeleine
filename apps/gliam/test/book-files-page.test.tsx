// @vitest-environment jsdom
// 책과 세트를 만드는 단추 · 만든 파일의 안내 · 다시 들인 결과를 실제로 그려 본다 (이슈 #162, docs/security/security-first-book.md FB1 · FB11 · FB17). 응답은 지어낸 것
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Link, MemoryRouter, Route, Routes } from 'react-router'
import { PUBLIC } from '@madeleine/db/user-folder'
import { MockProvider } from '@madeleine/foundry/lib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BooksProvider, PLACE_LABELS } from '../src/entities/book'
import type { ManifestPost } from '../src/entities/manifest'
import { BookMainPage } from '../src/pages/book-main'
import { BooksPage } from '../src/pages/books'
import { columnsFor } from '../src/pages/book/ui/BookPage'
import { writerPath } from '../src/shared/lens'

const SECRET = 'canary-q7z'
const line = (id: string) => ({ id, title: `${SECRET} ${id}`, status: 'seed', version: '0.1.0', path: `books/${id}`, manifest: 'manifest.json', hasDashboard: false, hasManifest: true, importedAt: null, fresh: true, pendingEdits: 0, differs: 0 })
const PLACES = [{ name: 'given', root: `~/${SECRET}/w`, state: 'ok' }, { name: 'shelf', root: `~/${SECRET}/shelf`, state: 'ok' }]
const CLOSED = '개발 사이트에서는 만들지 않는다'
const MANIFEST = { title: SECRET, groups: [] }
const MADE = { id: 'a', made: [`~/.madeleine/writing/books/${SECRET}/manifest.json`, `~/.madeleine/sets/${SECRET}/세트.md`], imported: false, detail: '목록에서 빠진 책에 고침이 있다' }

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let root: Root | null = null
let asked: string[] = []
let books: object
let answers: Record<string, () => Response>
const say = (body: object, status = 200) => () => new Response(JSON.stringify(body), { status })
beforeEach(() => {
  localStorage.clear()
  asked = []
  answers = {}
  books = { root: '~/w', source: 'mock', books: [line('a'), line('b'), line('c')], places: PLACES }
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${path}`
    asked.push(`${key} ${init?.body ?? ''}`.trim())
    return (answers[key] ?? say(path === '/api/books' ? books : path === '/api/sets' ? { from: 'none', dropped: 0, sets: [] } : MANIFEST))()
  })
})
afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})
async function draw(path: string, { seed, state }: { seed?: number; state?: object } = {}) {
  const at = document.body.appendChild(document.createElement('div'))
  root = createRoot(at)
  await act(async () =>
    root!.render(
      <MockProvider forceSeed={seed}>
        <MemoryRouter initialEntries={[{ pathname: writerPath(path), state }]}>
          <BooksProvider>
            <Link to={writerPath('/books/b')}>옆 책으로</Link>
            <Routes>
              <Route path={writerPath('/books')} element={<BooksPage />} />
              <Route path={writerPath('/books/:bookId')} element={<BookMainPage />} />
            </Routes>
          </BooksProvider>
        </MemoryRouter>
      </MockProvider>,
    ),
  )
  await vi.waitFor(() => {
    if (at.textContent!.includes('불러오는 중')) throw new Error('아직')
  })
  const buttons = () => [...at.querySelectorAll('button')]
  const press = async (name: string) => act(async () => buttons().find((b) => b.textContent === name)!.click())
  return { at, press, names: () => buttons().map((b) => b.textContent), text: () => at.textContent! }
}
const MAKERS = ['예시 책 만들기', '책 더하기', '이 책의 세트 만들기', '파일에서 다시 들이기']

describe('단추는 늘 보인다 (FB3)', () => {
  const makers = (at: HTMLElement) => [...at.querySelectorAll('button')].filter((b) => MAKERS.includes(b.textContent!))
  it('어느 판에서나 목록에 셋, 책 화면에 둘. 개발 사이트면 눌리지 않고 까닭이 단추의 설명이 된다', async () => {
    for (const closed of [undefined, CLOSED])
      for (const [path, names] of [['/books', ['예시 책 만들기', '책 더하기', '파일에서 다시 들이기']], ['/books/a', ['이 책의 세트 만들기', '파일에서 다시 들이기']]] as const) {
        books = { ...books, closed }
        const p = await draw(path)
        expect(makers(p.at).map((b) => b.textContent).sort()).toEqual([...names])
        for (const b of makers(p.at)) {
          expect([b.textContent, b.getAttribute('aria-disabled') === 'true']).toEqual([b.textContent, !!closed])
          if (closed) expect(document.getElementById(b.getAttribute('aria-describedby')!)!.textContent).toContain(CLOSED)
          if (closed) await act(async () => b.click())
        }
        expect([asked.filter((a) => a.startsWith('POST')), closed ? p.at.querySelectorAll('input[type=text]').length : 0, p.text().includes(CLOSED)]).toEqual([[], 0, !!closed])
        await act(async () => root?.unmount())
      }
  })
  it('예시 책이 이미 있으면 여는 단추다. 개발 사이트에서도 눌리고, 만들지도 안내하지도 않는다', async () => {
    for (const closed of [undefined, CLOSED]) {
      books = { ...books, closed, example: 'b' }
      const p = await draw('/books')
      expect(p.names().includes('예시 책 만들기')).toBe(false)
      await p.press('예시 책 열기')
      await until(() => expect(p.at.querySelector('h2')!.textContent).toContain(`${SECRET} b`))
      expect([asked.filter((a) => a.startsWith('POST')), p.text().includes('이미 있던 책'), p.text().includes('파일을 만들었다')]).toEqual([[], false, false])
      await act(async () => root?.unmount())
    }
  })
  it('자리 · 어디서 정해졌나 · 가려진 책 · 읽지 못한 자리가 보인다', async () => {
    books = { ...books, from: 'config', settings: '~/.madeleine/config.json', places: PLACES, books: [{ ...line('a'), place: 'given', clash: true }, { ...line('b'), place: 'shelf' }] }
    const p = await draw('/books')
    for (const text of [`원고 폴더${PLACE_LABELS.shelf}의 같은 id가 가려짐`, PUBLIC ? '앱이 만든 책이 놓이는 자리는' : 'Spring(샘)은', '설정에서 · 새 파일을 만들지 않는다', '~/.madeleine/config.json', '책을 치우려면', 'git과 DB 백업에 들어가지 않는다']) expect([text, p.text().includes(text)]).toEqual([text, true])
    await act(async () => root?.unmount())
    expect((await draw('/books/a')).text()).toContain(`${PLACE_LABELS.shelf}의 같은 id의 책이 가려졌다`)
    await act(async () => root?.unmount())
    books = { ...books, books: [line('b')], places: [{ ...PLACES[0], state: 'bad' }, PLACES[1]] }
    const q = await draw('/books')
    expect([q.text().includes('원고 폴더의 책 목록을 읽지 못했다'), q.text().includes(`${SECRET} b`)]).toEqual([true, true])
  })
})

it('예시 책을 만들면 그 책으로 가고, 만든 파일과 멈춘 까닭이 보인다. 닫으면 사라진다', async () => {
  books = { ...books, books: [] }
  const p = await draw('/books')
  answers['POST /api/books/example'] = () => ((books = { ...books, books: [{ ...line('a'), hasManifest: false, fresh: null }] }), say(MADE, 201)())
  await p.press('예시 책 만들기')
  await vi.waitFor(() => expect(p.text()).toContain('파일을 만들었다'))
  expect([p.text().includes(MADE.made[0]), p.text().includes(MADE.detail), p.text().includes('치우려면'), asked.filter((a) => a.startsWith('POST'))]).toEqual([true, true, true, ['POST /api/books/example {}']])
  await p.press('닫기')
  expect(p.text()).not.toContain('파일을 만들었다')
})

describe('파일에서 다시 들이기', () => {
  it('하나씩 차례로. 하나가 멈춰도 이어 가고, 목록을 다시 읽어도 결과가 남는다', async () => {
    const p = await draw('/books')
    answers['POST /api/books/a/import'] = say({ detail: '꼴이 틀렸다', why: 'file' }, 409)
    for (const id of ['b', 'c']) answers[`POST /api/books/${id}/import`] = say({ groups: 1, posts: 2 })
    await p.press('파일에서 다시 들이기')
    await vi.waitFor(() => expect(p.names()).toContain('닫기'))
    expect([p.text().includes('멈춤: 꼴이 틀렸다'), p.text().match(/글 2편을 들였다/g)?.length, asked.filter((a) => a.startsWith('POST'))]).toEqual([true, 2, ['a', 'b', 'c'].map((id) => `POST /api/books/${id}/import {}`)])
  })
  it('책 목록을 읽지 못해서면 거기서 끝낸다', async () => {
    const p = await draw('/books')
    answers['POST /api/books/a/import'] = say({ detail: MADE.detail, why: 'list' }, 409)
    await p.press('파일에서 다시 들이기')
    await vi.waitFor(() => expect(p.names()).toContain('닫기'))
    expect([p.text().includes(MADE.detail), asked.filter((a) => a.startsWith('POST')).length]).toEqual([true, 1])
  })
})

it('FB17 갈무리 보기: 제목 · 만든 자리 · 적던 칸 · 멈춘 까닭의 책 이름이 어디에도 없다', async () => {
  const main = await draw('/books/a', { seed: 7, state: { made: MADE } })
  expect([main.text().includes('만든 파일의 자리'), main.at.outerHTML.includes(SECRET)]).toEqual([true, false])
  await act(async () => root?.unmount())
  const p = await draw('/books', { seed: 7 })
  answers['POST /api/books/a/import'] = say({ detail: SECRET, why: 'list' }, 409)
  await p.press('파일에서 다시 들이기')
  await vi.waitFor(() => expect(p.names()).toContain('닫기'))
  await p.press('책 더하기')
  expect([p.at.querySelectorAll('input[type=text]').length, p.text().includes('갈무리 보기에서 숨김'), p.at.outerHTML.includes(SECRET)]).toEqual([0, true, false])
})

const until = (fn: () => void) => act(() => vi.waitFor(fn))
const type = (at: HTMLElement, text: string) =>
  act(async () => {
    const field = at.querySelector<HTMLInputElement>('input[type=text]')!
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, text)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
const focused = () => document.activeElement!
const capture = (at: HTMLElement) => act(async () => at.querySelector<HTMLButtonElement>('button[title^="갈무리 보기"]')!.click())

it('FB17 보인 뒤에 갈무리 보기를 켜도 남지 않는다: 들인 결과 · 멈춘 까닭 · 만든 자리 · 적던 이름', async () => {
  const p = await draw('/books')
  answers['POST /api/books/a/import'] = say({ detail: `까닭 ${SECRET}`, why: 'file' }, 409)
  answers['POST /api/books/b/import'] = say({ groups: 1, posts: 2 })
  answers['POST /api/books/c/import'] = say({ detail: MADE.detail, why: 'list' }, 409)
  await p.press('파일에서 다시 들이기')
  await until(() => expect(p.names()).toContain('닫기'))
  expect([p.text().includes(`${SECRET} a — 멈춤: 까닭 ${SECRET}`), p.text().includes(`${SECRET} b — 글 2편`)]).toEqual([true, true])
  await p.press('책 더하기')
  await type(p.at, SECRET)
  await capture(p.at)
  expect([p.text().includes('글 2편을 들였다'), p.at.outerHTML.includes(SECRET)]).toEqual([true, false])
  await capture(p.at) // 켬은 이 파일의 다음 시험까지 남는다
  await act(async () => root?.unmount())
  books = { ...books, books: [{ ...line('a'), hasManifest: false, fresh: null }] }
  const main = await draw('/books/a', { state: { made: { ...MADE, detail: SECRET } } })
  expect(main.text()).toContain(MADE.made[0])
  expect(main.text()).toContain(`들이지 못했다: ${SECRET}`)
  await capture(main.at)
  expect([main.text().includes('만든 파일의 자리'), main.at.outerHTML.includes(SECRET)]).toEqual([true, false])
  await capture(main.at)
})

it('책을 옮기면 앞 책의 결과와 적던 세트 이름이 없고, 새로 적은 세트는 옮긴 책에 생긴다', async () => {
  const p = await draw('/books/a')
  answers['POST /api/books/a/import'] = say({ groups: 1, posts: 2 })
  await p.press('파일에서 다시 들이기')
  await until(() => expect(p.text()).toContain('글 2편을 들였다'))
  await p.press('이 책의 세트 만들기')
  await type(p.at, '앞 책의 세트')
  await act(async () => p.at.querySelector('a')!.click())
  await until(() => expect(p.at.querySelector('h2')!.textContent).toContain(`${SECRET} b`))
  expect([p.text().includes('글 2편을 들였다'), p.at.querySelectorAll('input[type=text]').length, p.names().includes('이 책의 세트 만들기')]).toEqual([false, 0, true])
  answers['POST /api/books/b/sets'] = say({ id: 's', made: ['~/s/세트.md'] }, 201)
  await p.press('이 책의 세트 만들기')
  await type(p.at, '새 세트')
  await act(async () => p.at.querySelector('form')!.requestSubmit())
  await until(() => expect(p.text()).toContain('~/s/세트.md'))
  expect(asked.filter((a) => a.includes('/sets '))).toEqual(['POST /api/books/b/sets {"name":"새 세트"}'])
})

it('다시 들이기에 성공하면 "들이지 못했다"가 사라지고 만든 파일의 안내는 남는다', async () => {
  books = { ...books, books: [{ ...line('a'), hasManifest: false, fresh: null }] }
  const p = await draw('/books/a', { state: { made: MADE } })
  expect(p.text()).toContain('들이지 못했다')
  answers['POST /api/books/a/import'] = () => ((books = { ...books, books: [line('a')] }), say({ groups: 1, posts: 2 })())
  await p.press('파일에서 다시 들이기')
  await until(() => expect(p.text()).not.toContain('들이지 못했다'))
  expect([p.text().includes('글 2편을 들였다'), p.text().includes(MADE.made[0])]).toEqual([true, true])
})

it('이미 있던 예시 책이면 이미 있었다고 말하고, 만들었다고 하지 않는다', async () => {
  for (const more of [{ imported: true }, { imported: false, detail: '꼴이 틀렸다' }]) {
    books = { ...books, books: [] }
    const p = await draw('/books')
    answers['POST /api/books/example'] = () => ((books = { ...books, books: [{ ...line('a'), fresh: false }] }), say({ id: 'a', made: [], existed: true, ...more })())
    await p.press('예시 책 만들기')
    await until(() => expect(p.text()).toContain('이미 있던 책이다'))
    expect([p.text().includes('파일을 만들었다'), p.text().includes('파일은 생겼'), p.text().includes('이 파일을 고치고'), p.text().includes('꼴이 틀렸다')]).toEqual([false, false, false, !more.imported])
    await act(async () => root?.unmount())
  }
})

it('초점: 세트를 만들면 안내로, 그만두거나 닫으면 열던 단추로. 다른 닫기도 BODY로 떨어지지 않는다', async () => {
  const p = await draw('/books/a', { state: { made: { ...MADE, imported: true } } })
  await p.press('닫기')
  expect(focused().tagName).toBe('H2')
  await p.press('이 책의 세트 만들기')
  await p.press('그만두기')
  expect(focused().textContent).toBe('이 책의 세트 만들기')
  await p.press('이 책의 세트 만들기')
  await type(p.at, '새 세트')
  answers['POST /api/books/a/sets'] = say({ id: 's', made: ['~/s/세트.md'] }, 201)
  await act(async () => p.at.querySelector('form')!.requestSubmit())
  await until(() => expect(focused().getAttribute('aria-label')).toBe('만든 파일'))
  await p.press('닫기')
  expect(focused().textContent).toBe('이 책의 세트 만들기')
  answers['POST /api/books/a/import'] = say({ groups: 1, posts: 2 })
  await p.press('파일에서 다시 들이기')
  await until(() => expect(p.names()).toContain('닫기'))
  await p.press('닫기')
  expect(focused().textContent).toBe('파일에서 다시 들이기')
  await act(async () => root?.unmount())
  const list = await draw('/books')
  await list.press('책 더하기')
  await list.press('그만두기')
  expect(focused().textContent).toBe('책 더하기')
})

it('FB17 책 목록을 다시 읽는 동안에 켜도 결과에 진짜 제목이 없다', async () => {
  const p = await draw('/books')
  for (const id of ['a', 'b', 'c']) answers[`POST /api/books/${id}/import`] = say({ groups: 1, posts: 2 })
  vi.stubGlobal('fetch', ((before) => (path: string, init?: RequestInit) => (path === '/api/books' ? new Promise(() => undefined) : before(path, init)))(fetch))
  await p.press('파일에서 다시 들이기')
  await until(() => expect(p.names()).toContain('닫기'))
  expect(p.text()).toContain(`${SECRET} a — 글 2편`)
  await capture(p.at)
  expect([p.text().match(/글 2편을 들였다/g)?.length, p.at.outerHTML.includes(SECRET)]).toEqual([3, false])
  await capture(p.at)
})

describe('고친 것을 파일에 적기', () => {
  const S1 = '1'.repeat(64)
  const cell = (over: object) => ({ target: 'post:p', field: 'description', title: `글 ${SECRET}`, now: null, next: `긴 메모 ${SECRET}\n둘째 줄`, ids: [1, 2, 3], seal: S1, state: 'write', ...over })
  const LOOK = { place: 'given', file: `~/${SECRET}/m.json`, seal: S1, candidate: true, cells: [cell({}), cell({ target: 'group:g', field: 'include', now: false, next: true, ids: [4] }), cell({ target: 'post:q', field: 'checks.facts', now: 'agree', next: 'agree', ids: [5, 6], state: 'same', back: true })] }
  const start = async (place = 'given', seed?: number, over: object = {}, opener = '고친 것을 파일에 적기') => {
    books = { ...books, books: [{ ...line('a'), place, pendingEdits: 6, differs: 2, ...over }] }
    answers['GET /api/books/a/write'] = say(LOOK)
    const p = await draw('/books/a', { seed })
    await p.press(opener)
    await until(() => expect(p.at.querySelector('[aria-label="파일에 적을 것"]')).toBeTruthy())
    return p
  }
  it('어느 자리의 책이든 먼저 보이고, 확인하면 본 것의 지문만 보낸다. 적은 뒤의 말은 목록을 다시 읽어도 남는다', async () => {
    for (const place of ['given', 'shelf']) {
      const p = await start(place)
      expect(focused().getAttribute('aria-label')).toBe('파일에 적을 것')
      for (const t of ['파일에서 2칸이 바뀐다', '바뀌지 않는 칸 1', '고친 것 3번', '없음', '안 넣음', '처음 값으로 돌아왔다', 'manifest:apply', '먼저 저장하고 닫는다']) expect([t, p.text().includes(t)]).toEqual([t, true])
      expect([asked.filter((a) => a.startsWith('POST')), p.names().filter((n) => n === '이 고침 버리기').length]).toEqual([[], 2])
      answers['POST /api/books/a/write'] = () => ((books = { ...books, books: [{ ...line('a'), place }] }), say({ file: '~/x/m.json', backup: '~/b.json', place, filed: 6 })())
      await p.press('2칸을 파일에 적기')
      await until(() => expect(p.text()).toContain('파일에 적었다'))
      expect([asked.filter((a) => a.startsWith('POST')), p.text().includes('책 저장소에 바뀐 파일이 하나 있다'), p.text().includes('~/b.json'), focused().getAttribute('aria-label')]).toEqual([[`POST /api/books/a/write {"seal":"${S1}"}`], place === 'given', true, '파일에 적은 결과'])
      await act(async () => root?.unmount())
      asked = []
    }
  })
  it('그사이 바뀌었으면 까닭과 함께 새로 보이고, 적지 못하는 때는 적기 단추가 없다', async () => {
    const p = await start()
    answers['POST /api/books/a/write'] = say({ detail: '본 것과 지금이 다르다', preview: { ...LOOK, seal: undefined, stop: '파일이 바뀌었다', cells: [LOOK.cells[0]] } }, 409)
    await p.press('2칸을 파일에 적기')
    await until(() => expect(p.text()).toContain('본 것과 지금이 다르다'))
    expect([p.text().includes('적지 못한다: 파일이 바뀌었다'), p.names().some((n) => n!.endsWith('파일에 적기') && n !== '고친 것을 파일에 적기'), p.names().includes('이 고침 버리기')]).toEqual([true, false, true])
  })
  it('버리기를 묻는 중에 새 미리 보기가 오면 물음이 닫힌다', async () => {
    const p = await start()
    await p.press('이 고침 버리기')
    answers['POST /api/books/a/write'] = say({ detail: '본 것과 지금이 다르다', preview: { ...LOOK, cells: [cell({ next: '바뀐 값' }), ...LOOK.cells.slice(1)] } }, 409)
    await p.press('2칸을 파일에 적기')
    await until(() => expect(p.text()).toContain('바뀐 값'))
    expect([p.names().includes('버리기'), p.names().filter((n) => n === '이 고침 버리기').length, focused().getAttribute('aria-label')]).toEqual([false, 2, '파일에 적을 것'])
  })
  it('함께 생기는 점검을 말하고, 적었는데 들이기만 남으면 까닭과 직전 파일의 자리를 보인다', async () => {
    const was = LOOK.cells
    LOOK.cells = [cell({ field: 'checks.facts', next: 'agree', adds: 'checks.metaphor' })]
    const p = await start()
    LOOK.cells = was
    expect(p.text()).toContain('은유 점검 칸도 빈 값(null)으로 함께 생긴다')
    answers['POST /api/books/a/write'] = say({ detail: '들이기가 남았다', wrote: { file: '~/x/m.json', backup: '~/b.json', place: 'given' } }, 409)
    await p.press('1칸을 파일에 적기')
    await until(() => expect(p.text()).toContain('들이기가 남았다'))
    expect([p.text().includes('~/b.json'), p.text().includes('~/x/m.json'), p.names().includes('고친 것을 파일에 적기')]).toEqual([true, true, true])
  })
  it('버리기는 한 번 더 묻고, 그 칸의 지문과 번호만 보낸다. 초점은 BODY로 떨어지지 않는다', async () => {
    const p = await start()
    await p.press('이 고침 버리기')
    expect([focused().textContent, asked.filter((a) => a.startsWith('POST'))]).toEqual(['그대로 두기', []])
    await p.press('그대로 두기')
    await until(() => expect(focused().textContent).toBe('이 고침 버리기'))
    await p.press('이 고침 버리기')
    answers['POST /api/books/a/drop'] = say({ dropped: 3, preview: { ...LOOK, cells: LOOK.cells.slice(1) } })
    await p.press('버리기')
    await until(() => expect(p.text()).toContain('고침 하나를 버렸다'))
    expect(focused().getAttribute('aria-label')).toBe('파일에 적을 것')
    expect([asked.filter((a) => a.startsWith('POST')), p.text().includes('긴 메모')]).toEqual([[`POST /api/books/a/drop {"seal":"${S1}","ids":[1,2,3]}`], false])
    await p.press('이 고침 버리기')
    answers['POST /api/books/a/drop'] = () => ((books = { ...books, books: [{ ...line('a'), place: 'given' }] }), say({ dropped: 1, preview: { ...LOOK, seal: undefined, stop: '없다', cells: [] } })())
    await p.press('버리기')
    await until(() => expect(p.text()).toContain('남아 있지 않다'))
    await until(() => expect([p.names().includes('고친 것을 파일에 적기'), focused().textContent]).toEqual([false, '고침을 버렸다. 파일에 적을 고침이 남아 있지 않다']))
  })
  it('갈무리 보기: 값 · 제목 · 자리가 어디에도 없다 — 켠 채로 열거나, 연 뒤에 켜거나, 적은 뒤에 켜거나', async () => {
    const q = await start('given', 7)
    expect([q.text().includes('파일에 적을 고침'), q.at.outerHTML.includes(SECRET)]).toEqual([true, false])
    await act(async () => root?.unmount())
    const p = await start()
    await capture(p.at)
    expect(p.at.outerHTML.includes(SECRET)).toBe(false)
    await capture(p.at)
    answers['POST /api/books/a/write'] = say({ file: `~/${SECRET}`, backup: `~/${SECRET}`, place: 'given', filed: 6 })
    await p.press('2칸을 파일에 적기')
    await until(() => expect(p.text()).toContain('파일에 적었다'))
    await capture(p.at)
    expect(p.at.outerHTML.includes(SECRET)).toBe(false)
    await capture(p.at)
  })
})

describe('책의 안내 하나 (이슈 #247)', () => {
  const S1 = '2'.repeat(64)
  const cell = (key: string, over: object) => ({ target: `post:${key}`, field: 'description', title: `글 ${key}`, now: '파일의 값', next: '화면의 값', ids: [1], seal: S1, state: 'write', ...over })
  const set = (over: object) => (books = { ...books, books: [{ ...line('a'), place: 'given', importedAt: '2026-12-27T05:20:00Z', ...over }] })
  const note = (at: HTMLElement) => at.querySelector('.book-notice')
  it('둘 다 바뀜: “다른 칸 보기”가 첫 줄이고, 부딪힌 칸 · 사라진 글 · 되돌아온 칸이 칸마다 글로 표시된다. 적기 단추는 없다', async () => {
    set({ pendingEdits: 9, differs: 3, fresh: false })
    const cells = [cell('p', {}), cell('q', { state: 'clash' }), cell('r', { state: 'gone' }), cell('s', { state: 'file', back: true, ids: [5, 6] })]
    answers['GET /api/books/a/write'] = say({ place: 'given', file: '~/m.json', stop: '화면에서 고친 칸이 파일에서도 바뀌었다', cells })
    const p = await draw('/books/a')
    expect([p.at.querySelectorAll('.stale-note').length, note(p.at)!.querySelector('p')!.textContent, p.text().includes('화면에서 고친 3칸이 파일에 없고')]).toEqual([1, '다음: 다른 칸 보기', true])
    expect(p.names()).not.toContain('고친 것을 파일에 적기')
    await p.press('다른 칸 보기')
    await until(() => expect(focused().getAttribute('aria-label')).toBe('파일에 적을 것'))
    expect(p.text()).toContain('먼저 고를 칸 2')
    expect([...p.at.querySelectorAll('.write-back > li')].map((li) => [li.getAttribute('aria-label'), li.querySelector('.write-back__mark')?.textContent, li.textContent!.includes('이 고침 버리기')])).toEqual([
      ['글 p — 메모', undefined, true],
      ['글 q — 메모, 파일에서도 바뀜', '파일에서도 바뀜', true],
      ['글 r — 메모, 파일에 없는 글', '파일에 없는 글', true],
      ['글 s — 메모', undefined, false],
    ])
    expect([p.text().includes('메모가 필요하면 베껴 둔 뒤 버린다'), p.names().some((x) => /칸을 파일에 적기$/.test(x!)), /db:|--candidate/.test(p.text())]).toEqual([true, false, false])
    await p.press('그만두기')
    expect(focused().textContent).toBe('다른 칸 보기')
  })
  it('둘 다 바뀌었고 들인 자리가 같음: “고친 것을 파일에 적기” 한 번으로 끝난다. 달라진 글 · 파일의 다른 곳의 수 · 편집기 안내가 보이고, 갈무리 보기에서는 가린다', async () => {
    set({ pendingEdits: 1, differs: 1, fresh: false, seat: 'same' })
    const changed = [{ what: 'title', was: '옛 제목', now: '새 제목' }, { what: 'file', was: null, now: '원고/2장.md' }, { what: 'no', was: '3', now: '7' }]
    answers['GET /api/books/a/write'] = say({ place: 'given', file: '~/m.json', seal: S1, cells: [cell('p', { changed })], others: { changed: true, before: 40, after: 3, added: 2, gone: 39, retitled: 0 } })
    answers['POST /api/books/a/write'] = () => (set({}), say({ file: '~/m.json', backup: null, place: 'given', filed: 1 })())
    const p = await draw('/books/a')
    expect(note(p.at)!.textContent).toContain('적기 전에 무엇이 바뀌는지 먼저 보이고, 파일에서도 바뀐 칸이 있으면 거기서 먼저 고른다. 적으면 파일의 바뀐 곳은 그대로 두고 그 칸만 더해 함께 들인다.')
    await p.press('고친 것을 파일에 적기')
    await until(() => expect(p.names()).toContain('1칸을 파일에 적기'))
    expect([...p.at.querySelectorAll('.write-back__changed')].map((x) => x.textContent)).toEqual(['파일에서 제목이 바뀌었다: 옛 제목 → 새 제목. 같은 글인지 본다', '파일에서 원고 파일이 바뀌었다: 없음 → 원고/2장.md. 같은 글인지 본다', '파일에서 글 번호가 바뀌었다: 3 → 7. 같은 글인지 본다'])
    expect(p.text()).toContain('파일의 다른 곳도 바뀌었다. 적은 뒤 함께 들인다. 글 40편 → 3편 · 더해진 글 2 · 사라진 글 39')
    expect([p.text().includes('제목이 바뀐 글'), p.text().includes('편집기에 이 파일이 열려 있으면')]).toEqual([false, true])
    await capture(p.at)
    expect(/옛 제목|새 제목|2장/.test(p.at.outerHTML)).toBe(false)
    await capture(p.at)
    await p.press('1칸을 파일에 적기')
    await until(() => expect(note(p.at)).toBeNull())
  })
  it('다른 폴더에서 들인 화면: 적기를 권하지 않는다', async () => {
    set({ pendingEdits: 1, differs: 1, fresh: false, seat: 'other' })
    const p = await draw('/books/a')
    expect([note(p.at)!.querySelector('p')!.textContent, note(p.at)!.textContent!.includes('다른 폴더에서 들인 것이다')]).toEqual(['다음: 다른 칸 보기', true])
  })
  it('파일만 바뀜: 안내 안의 단추로 들이면 안내가 사라지고 초점은 결과로', async () => {
    set({ fresh: false })
    const p = await draw('/books/a')
    expect(note(p.at)!.textContent).toMatch(/^다음: 파일에서 다시 들이기마지막으로 들인 뒤\(2026.+\) 파일이 바뀌었다/)
    answers['POST /api/books/a/import'] = () => (set({}), say({ groups: 1, posts: 2 })())
    await act(async () => note(p.at)!.querySelector('button')!.click())
    await until(() => expect(note(p.at)).toBeNull())
    expect([p.text().includes('글 2편을 들였다'), focused().getAttribute('aria-label'), asked.filter((a) => a.startsWith('POST'))]).toEqual([true, '파일에서 다시 들인 결과', ['POST /api/books/a/import {}']])
  })
  it('멈춘 들이기의 글은 파일에 적기가 성공하면 사라지고, 버렸다는 글은 다시 들이면 사라진다 (#269)', async () => {
    const STOP = '화면에서 고친 것이 있어 멈췄다'
    const left = { pendingEdits: 1, differs: 1 }
    set(left)
    answers['GET /api/books/a/write'] = say({ place: 'given', file: '~/m.json', seal: S1, cells: [cell('p', {})] })
    answers['POST /api/books/a/import'] = say({ detail: STOP }, 409)
    answers['POST /api/books/a/write'] = say({ detail: '들이기가 남았다', wrote: { file: '~/m.json', backup: null, place: 'given' } }, 409)
    const p = await draw('/books/a')
    await p.press('파일에서 다시 들이기')
    await until(() => expect(p.text()).toContain(STOP))
    await p.press('고친 것을 파일에 적기')
    await until(() => expect(p.names()).toContain('1칸을 파일에 적기'))
    await p.press('1칸을 파일에 적기')
    await until(() => expect(p.text()).toContain('들이기가 남았다'))
    expect(p.text()).toContain(STOP) // 들이기까지 끝나지 않았으면 남는다
    answers['POST /api/books/a/write'] = () => (set({}), say({ file: '~/m.json', backup: null, place: 'given', filed: 1 })())
    await p.press('고친 것을 파일에 적기')
    await until(() => expect(p.names()).toContain('1칸을 파일에 적기'))
    await p.press('1칸을 파일에 적기')
    await until(() => expect([p.text().includes('파일에 적었다'), p.text().includes(STOP)]).toEqual([true, false]))
    await act(async () => root?.unmount())

    set(left)
    const q = await draw('/books/a')
    await q.press('고친 것을 파일에 적기')
    await until(() => expect(q.names()).toContain('이 고침 버리기'))
    await q.press('이 고침 버리기')
    answers['POST /api/books/a/drop'] = () => (set({}), say({ dropped: 1, preview: { place: 'given', file: '~/m.json', cells: [] } })())
    await q.press('버리기')
    await until(() => expect(q.text()).toContain('남아 있지 않다'))
    answers['POST /api/books/a/import'] = say({ groups: 1, posts: 2 })
    await q.press('파일에서 다시 들이기')
    await until(() => expect([q.text().includes('글 2편을 들였다'), q.text().includes('남아 있지 않다')]).toEqual([true, false]))
  })
  it('적고 나서 닫으면 안내가 이미 없다: 초점은 제목으로', async () => {
    set({ pendingEdits: 1, differs: 1 })
    answers['GET /api/books/a/write'] = say({ place: 'given', file: '~/m.json', seal: S1, cells: [cell('p', {})] })
    answers['POST /api/books/a/write'] = () => (set({}), say({ file: '~/m.json', backup: null, place: 'given', filed: 1 })())
    const p = await draw('/books/a')
    await p.press('고친 것을 파일에 적기')
    await until(() => expect(p.names()).toContain('1칸을 파일에 적기'))
    await p.press('1칸을 파일에 적기')
    await until(() => expect([note(p.at), p.text().includes('파일에 적었다')]).toEqual([null, true]))
    await p.press('닫기')
    expect(focused().tagName).toBe('H2')
  })
  it('개발 사이트에서는 안내의 단추도 눌리지 않고 까닭이 설명이 된다', async () => {
    for (const over of [{ pendingEdits: 1, differs: 1 }, { fresh: false }]) {
      set(over)
      books = { ...books, closed: CLOSED }
      const p = await draw('/books/a')
      const b = note(p.at)!.querySelector('button')!
      await act(async () => b.click())
      expect([b.getAttribute('aria-disabled'), document.getElementById(b.getAttribute('aria-describedby')!)!.textContent!.includes(CLOSED), asked.filter((a) => /POST|write/.test(a))]).toEqual(['true', true, []])
      await act(async () => root?.unmount())
    }
  })
})

describe('글 목록의 칸', () => {
  const heads = (...posts: object[]) => columnsFor('b', posts as ManifestPost[]).map((c) => c.header)
  it('제목 · 상태 · 메모는 늘, 나머지는 값이 하나라도 있을 때만', () => {
    expect([heads(), heads({ key: 'a', title: 'x', episode: null, file: null, brunch: null })]).toEqual([['제목', '상태', '메모'], ['제목', '상태', '메모']])
    expect(heads({ key: 'a' }, { key: 'b', brunch: { no: 3, published: '2026-01-01' } })).toEqual(['번호', '제목', '상태', '발행', '메모'])
    // 브런치 글을 엮는 책의 꼴: 전의 칸이 차례 그대로이고 상태만 더해진다
    expect(heads({ key: 'a', episode: 1, brunch: { no: 3, published: '2026-01-01' }, authorship: 'author', authorParts: ['도움말'], file: 'x.md', checks: { facts: null, metaphor: null } })).toEqual(['번호', '회차', '제목', '상태', '발행', '판정', '작가 부분', '원고 파일', '잠금', '점검', '메모'])
  })
  it('상태는 brunch.published로 — 발행 · 미발행', async () => {
    const at = document.body.appendChild(document.createElement('div'))
    root = createRoot(at)
    const state = columnsFor('b', []).find((c) => c.key === 'state')!
    await act(async () => root!.render(<>{[{ brunch: { no: 1, published: '2026-01-01T00:00:00Z' } }, { brunch: { no: 2, published: null } }, {}].map((p, i) => <p key={i}>{state.render(p as ManifestPost)}</p>)}</>))
    expect([...at.querySelectorAll('p')].map((p) => p.textContent)).toEqual(['발행', '미발행', '미발행'])
  })
})
