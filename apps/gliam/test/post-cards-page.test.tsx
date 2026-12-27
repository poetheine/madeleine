// @vitest-environment jsdom
// 글 카드와 곁 칸의 메모를 실제로 그려 본다 (이슈 #177, docs/plan/plan-storyline.md 10절). 책 · 답은 지어낸 것
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { adapterNative, LigandAdapterProvider, type LigandAdapter } from '@madeleine/ligand'
import { MockProvider } from '@madeleine/foundry/lib'
import { CellsProvider } from '@madeleine/foundry/ui'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BooksProvider } from '../src/entities/book'
import type { ManifestPost } from '../src/entities/manifest'
import { PostCardsPage } from '../src/pages/book'
import { writerPath } from '../src/shared/lens'

vi.mock('@madeleine/db', () => import('../../../packages/db/src/writing.ts'))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const post = (key: string, over: Partial<ManifestPost> = {}): ManifestPost => ({ key, title: `글 ${key}`, episode: 1, file: null, authorship: 'author', checks: { facts: null, metaphor: null }, description: null, ...over })
const GROUPS = [
  { title: '섬의 편지', kind: 'magazine', slug: 'island', url: null, include: true, posts: [post('a'), post('b', { description: '있던 메모', checks: { facts: 'agree', metaphor: 'hold' } }), post('e', { description: '' })] },
  { title: '안 넣은 묶음', kind: 'magazine', slug: 'out', url: null, include: false, posts: [post('c')] },
]
const BOOK = { id: 'wind', title: '바람의 지도', status: 'drafting', version: '0.1.0', path: 'books/wind', hasDashboard: false, hasManifest: true, importedAt: null, fresh: true, pendingEdits: 0 }
const HERE = writerPath('/books/wind/posts/cards')

// 기본 어댑터의 칸은 늦게 온다 → 시험은 바로 그리는 칸으로 (앱은 다 받은 뒤에 연다)
const CELLS = { ...adapterNative, cells: { textarea: ({ value, onChange }: { value?: unknown; onChange?: (v: string) => void }) => <textarea value={String(value ?? '')} onChange={(e) => onChange?.(e.target.value)} /> } } as unknown as LigandAdapter

let root: Root | null = null
let sent: { path: string; body: unknown }[] = []
let lists = 0 // 책 목록을 읽은 횟수
let answer: (n: number) => Response | Promise<Response>
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
beforeEach(() => {
  localStorage.clear()
  sent = []
  lists = 0
  answer = () => json({ changed: 1 })
  Element.prototype.scrollIntoView = () => undefined
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    if (init?.method && init.method !== 'GET') {
      sent.push({ path: `${init.method} ${path}`, body: JSON.parse(String(init.body)) })
      return answer(sent.length)
    }
    if (path === '/api/books') lists++
    return json(path === '/api/books' ? { root: '/mock', source: 'mock', books: [BOOK] } : { title: '바람의 지도', groups })
  })
})
let groups: unknown = GROUPS
afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  groups = GROUPS
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

// 저장의 답이 온 바로 뒤의 누름은 받지 않는다 (PostMemo의 ECHO_MS) → 사람이 읽고 누르는 만큼 기다린다
const rest = () => act(async () => void (await new Promise((go) => setTimeout(go, 650))))
// 답을 손에 쥐고 있다가 준다
function held() {
  let give!: (r: Response) => void
  answer = () => new Promise<Response>((go) => (give = go))
  return (r: Response) => act(async () => give(r))
}

async function draw(query = '') {
  const at = document.body.appendChild(document.createElement('div'))
  const router = createMemoryRouter([{ path: writerPath('/books/:bookId/posts/cards'), element: <PostCardsPage /> }, { path: '*', element: <p>다른 화면</p> }], { initialEntries: [`${HERE}${query}`] })
  root = createRoot(at)
  await act(async () =>
    root!.render(
      <MockProvider>
        <LigandAdapterProvider adapter={adapterNative}>
          <CellsProvider value={async () => CELLS}>
            <BooksProvider>
              <RouterProvider router={router} />
            </BooksProvider>
          </CellsProvider>
        </LigandAdapterProvider>
      </MockProvider>,
    ),
  )
  await vi.waitFor(() => {
    if (at.textContent!.includes('불러오는 중')) throw new Error('아직')
  })
  const cards = () => [...at.querySelectorAll<HTMLButtonElement>('.sc-card')]
  const button = (name: string) => [...at.querySelectorAll<HTMLElement>('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === name)
  const click = (el?: HTMLElement) => act(async () => (el!.focus(), el!.click()))
  const area = () => at.querySelector('textarea')
  const type = (text: string) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(area(), text)
      area()!.dispatchEvent(new Event('input', { bubbles: true }))
    })
  return { at, router, cards, button, click, area, type, side: () => at.querySelector('.sc-side'), where: () => router.state.location.pathname + router.state.location.search, text: () => at.textContent! }
}

describe('카드', () => {
  it('책에 넣을 묶음의 글만 서고, 주소의 거르기와 고른 카드가 그대로 열린다', async () => {
    const p = await draw()
    expect([p.cards().length, p.side()]).toEqual([3, null])
    const q = await draw('?all=1&by=check&card=b')
    expect(q.cards().length).toBe(4)
    expect([...q.at.querySelectorAll('.sc-lane__head')].map((h) => h.textContent)).toEqual(['사실 점검: 찬성 1편', '사실 점검: 미점검 3편'])
    expect(q.side()!.textContent).toContain('있던 메모')
    expect((await draw('?card=a')).side()!.textContent).toContain('사실 점검미점검') // 다른 글에라도 점검이 있으면 말한다
  })
  it('아무것도 적히지 않은 책도 서고 까닭을 말한다', async () => {
    groups = [{ title: null, kind: 'none', slug: null, url: null, include: true, posts: [{ key: 'x', title: null }] }]
    const p = await draw('?card=x')
    expect(p.text()).toContain('아직 적히지 않은 것: 묶음 · 발행일 · 메모. 묶지 않고 적힌 차례로 이었다')
    expect(p.side()!.textContent).toContain('제목 없음')
    expect(p.side()!.textContent).not.toMatch(/점검/) // 점검한 글이 하나도 없는 책
    groups = [{ ...GROUPS[1] }]
    expect((await draw()).text()).toContain('“책에 넣을 묶음만”을 끄면 모든 글이 보인다')
  })
})

describe('메모', () => {
  it('저장 단추를 누를 때만 보내고, 메모와 읽었던 메모만 보낸다. 카드가 그 자리에서 바뀐다', async () => {
    const p = await draw('?card=b')
    await p.click(p.button('메모 고치기'))
    expect([p.area()!.value, sent.length]).toEqual(['있던 메모', 0])
    await p.type('새 메모')
    expect([sent.length, lists]).toEqual([0, 1])
    await p.click(p.button('저장'))
    expect(sent).toEqual([{ path: 'PATCH /api/books/wind/posts/b', body: { description: '새 메모', was: { description: '있던 메모' } } }])
    expect([p.area(), p.cards()[1].textContent, p.side()!.textContent!.includes('저장함')]).toEqual([null, '글 b새 메모미발행', true])
    expect(lists).toBe(2) // 안 들어간 고침의 수를 다시 읽는다 (onSaved)
  })
  it('없던 메모는 null을, 빈 글은 빈 글을 읽었다고 보낸다', async () => {
    for (const [key, was] of [['a', null], ['e', '']] as const) {
      const p = await draw(`?card=${key}`)
      await p.click(p.button('메모 적기'))
      await p.type('첫 메모')
      await p.click(p.button('저장'))
      expect(sent.at(-1)!.body).toEqual({ description: '첫 메모', was: { description: was } })
    }
  })
  it('고치지 않고 저장하면 보내지 않는다', async () => {
    const p = await draw('?card=b')
    await p.click(p.button('메모 고치기'))
    await p.click(p.button('저장'))
    expect([sent.length, p.area()]).toEqual([0, null])
  })
  it('겹치면 적던 글을 두고 지금 메모를 보인다. 적던 글로 바꾸기를 골라야 지금 메모를 읽었다고 하고 다시 보낸다', async () => {
    answer = (n) => (n === 1 ? json({ detail: '겹침', now: { description: '다른 데서 고친 메모' } }, 409) : json({ changed: 1 }))
    const p = await draw('?card=b')
    await p.click(p.button('메모 고치기'))
    await p.type('내 글')
    await p.click(p.button('저장'))
    expect([p.area()!.value, sent.length]).toEqual(['내 글', 1])
    expect(p.side()!.querySelector('[role=alert]')!.textContent).toContain('다른 데서 고친 메모')
    await rest()
    await p.click(p.button('적던 글로 바꿔 저장'))
    expect(sent[1].body).toEqual({ description: '내 글', was: { description: '다른 데서 고친 메모' } })
    expect([p.area(), p.cards()[1].textContent]).toEqual([null, '글 b내 글미발행'])
  })
  it('겹친 뒤 저장된 메모를 고르면 보내지 않고 그 메모가 선다', async () => {
    answer = () => json({ detail: '겹침', now: { description: null } }, 409)
    const p = await draw('?card=b')
    await p.click(p.button('메모 고치기'))
    await p.type('내 글')
    await p.click(p.button('저장'))
    expect(p.side()!.querySelector('[role=alert]')!.textContent).toContain('비어 있다')
    await rest()
    await p.click(p.button('저장된 메모를 쓴다'))
    expect([sent.length, p.area(), p.cards()[1].textContent]).toEqual([1, null, '글 b미발행'])
  })
  it.each([
    ['옛 API', () => json({ detail: '고칠 수 없는 칸: was (고칠 수 있는 칸: description, checks)' }, 400), 'API를 다시 켠 뒤'],
    ['책이 겹친 409', () => json({ detail: '같은 id의 책이 있다' }, 409), '같은 id의 책이 있다'],
    ['서버 오류', () => json({ detail: '서버에서 오류가 났다' }, 500), '서버에서 오류가 났다'],
    ['닿지 못함', () => Promise.reject(new TypeError('x')), 'API에 닿지 못했다'],
  ])('%s: 적던 글이 남고 까닭을 말한다', async (_, no, why) => {
    answer = no
    const p = await draw('?card=b')
    await p.click(p.button('메모 고치기'))
    await p.type('내 글')
    await p.click(p.button('저장'))
    const said = p.side()!.querySelector('[role=alert]')!.textContent!
    expect([p.area()!.value, said.includes('저장하지 못함'), said.includes(why), !!p.button('저장')]).toEqual(['내 글', true, true, true])
  })
  it('적던 채로 다른 카드 · 다른 화면 · 새로 보기 · 닫기로 가면 묻고, 계속 고치면 그대로다', async () => {
    const p = await draw('?card=b')
    await p.click(p.button('메모 고치기'))
    await p.type('내 글')
    const ways = [() => p.click(p.cards()[0]), () => act(async () => void p.router.navigate('/elsewhere')), () => p.click(p.button('새로 보기')), () => p.click(p.button('곁 칸 닫기'))]
    for (const go of ways) {
      await go()
      expect(p.text()).toContain('고치던 것이 있다')
      await p.click(p.button('계속 고치기'))
      expect([p.where(), p.area()!.value, p.text().includes('고치던 것이 있다')]).toEqual([`${HERE}?card=b`, '내 글', false])
    }
    const e = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(e)
    expect(e.defaultPrevented).toBe(true)
    await p.click(p.cards()[0])
    await p.click(p.button('버리고 옮기기'))
    expect([p.where(), p.area(), sent.length, document.activeElement === p.cards()[0]]).toEqual([`${HERE}?card=a`, null, 0, true])
  })

  const conflict = () => json({ detail: '겹침', now: { description: '다른 데서 고친 메모' } }, 409)
  it('겹치면 두 단추가 새것으로 바뀌고 초점은 알림으로 간다. 답 바로 뒤의 누름은 어느 단추도 받지 않는다', async () => {
    answer = conflict
    const p = await draw('?card=b')
    await p.click(p.button('메모 고치기'))
    await p.type('내 글')
    const [save, cancel] = [p.button('저장'), p.button('취소')]
    await p.click(save)
    expect([save!.isConnected, cancel!.isConnected, document.activeElement === p.side()!.querySelector('[role=alert]')]).toEqual([false, false, true])
    await p.click(p.button('적던 글로 바꿔 저장'))
    await p.click(p.button('저장된 메모를 쓴다'))
    expect([sent.length, p.area()!.value]).toEqual([1, '내 글'])
    // 또 겹치면 또 새 단추다
    await rest()
    const over = p.button('적던 글로 바꿔 저장')
    await p.click(over)
    expect([sent.length, over!.isConnected, document.activeElement === p.side()!.querySelector('[role=alert]')]).toEqual([2, false, true])
  })
  it('저장하는 동안 칸에서 더 적고 있었으면 겹쳐도 초점을 옮기지 않는다', async () => {
    const give = held()
    const p = await draw('?card=b')
    await p.click(p.button('메모 고치기'))
    await p.type('내 글')
    await p.click(p.button('저장'))
    p.area()!.focus()
    await give(conflict())
    expect(document.activeElement).toBe(p.area())
  })
  it('저장하는 동안 더 적은 글이 남고, 저장된 글을 읽었다고 하고 다시 보낸다', async () => {
    const give = held()
    const p = await draw('?card=b')
    await p.click(p.button('메모 고치기'))
    await p.type('내 글')
    await p.click(p.button('저장'))
    await p.type('내 글, 더 적음')
    await give(json({ changed: 1 }))
    expect([p.area()!.value, p.cards()[1].textContent]).toEqual(['내 글, 더 적음', '글 b내 글미발행'])
    await rest()
    await p.click(p.button('저장'))
    expect(sent[1].body).toEqual({ description: '내 글, 더 적음', was: { description: '내 글' } })
  })
  it.each([
    ['저장됨', () => json({ changed: 1 }), false, '저장함'],
    ['겹침', conflict, true, '저장하지 않았다'],
    ['거절', () => json({ detail: '지어낸 거절' }, 500), true, '지어낸 거절'],
  ])('저장하는 동안에는 옮기지 못하고, 답이 오면 결과를 본다: %s', async (_, reply, asks, says) => {
    const give = held()
    const p = await draw('?card=b')
    await p.click(p.button('메모 고치기'))
    await p.type('내 글')
    await p.click(p.button('저장'))
    await p.type('있던 메모') // 처음 글로 되돌려 적어도 저장은 나가 있다
    for (const go of [() => p.click(p.cards()[0]), () => act(async () => void p.router.navigate('/elsewhere'))]) {
      await go()
      expect([p.where(), p.text().includes('저장하는 중이다'), !!p.button('버리고 옮기기')]).toEqual([`${HERE}?card=b`, true, false])
    }
    await p.type('내 글')
    await give(reply())
    expect([p.where(), p.text().includes('저장하는 중이다'), !!p.button('버리고 옮기기'), p.text().includes(says)]).toEqual([`${HERE}?card=b`, false, asks, true])
  })
  it('답이 끝내 오지 않으면 10초 뒤 모른다고 말하고, 옮길 수 있다', async () => {
    held()
    const p = await draw('?card=b')
    await p.click(p.button('메모 고치기'))
    await p.type('내 글')
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      await p.click(p.button('저장'))
      await p.click(p.cards()[0])
      await act(async () => void (await vi.advanceTimersByTimeAsync(9_900)))
      expect(p.button('버리고 옮기기')).toBeUndefined()
      await act(async () => void (await vi.advanceTimersByTimeAsync(200)))
      expect([p.area()!.value, p.text().includes('저장됐는지 모른다')]).toEqual(['내 글', true])
      await p.click(p.button('버리고 옮기기'))
      expect([p.where(), sent.length]).toEqual([`${HERE}?card=a`, 1])
    } finally {
      vi.useRealTimers()
    }
  })
  it('갈무리 보기에서는 고치는 단추가 없고 진짜 글이 DOM에 없다', async () => {
    const p = await draw('?card=b')
    const REAL = ['있던 메모', '글 a', '글 b', '섬의 편지', '바람의 지도']
    expect(REAL.filter((r) => !p.at.outerHTML.includes(r))).toEqual([]) // 끔에서는 보인다
    // 켬 값은 초점 사건에 다시 읽는다 (foundry mock.tsx). 끝에서 되돌린다 — 뒤의 시험은 끔이다
    const capture = (on: boolean) => act(async () => (on ? localStorage.setItem('madeleine.capture-view', JSON.stringify({ v: 1, seed: 77 })) : localStorage.removeItem('madeleine.capture-view'), void window.dispatchEvent(new Event('focus'))))
    await capture(true)
    expect([p.cards().length, !!p.side(), p.side()!.textContent!.includes('목업 표시 중에는 고칠 수 없다')]).toEqual([3, true, true])
    expect([p.button('메모 고치기'), p.button('메모 적기'), p.area()]).toEqual([undefined, undefined, null])
    expect(REAL.filter((r) => p.at.outerHTML.includes(r))).toEqual([])
    await capture(false)
    expect(p.button('메모 고치기')).toBeDefined()
  })
})

describe('곁 칸', () => {
  it('Esc로 닫으면 초점이 그 카드로 돌아온다. 주소로 열려 그 카드에 초점이 간 적이 없어도', async () => {
    document.body.appendChild(document.createElement('input')).focus() // 딴 데 있는 초점은 화면이 열려도 그대로다
    const p = await draw('?card=b')
    const esc = () => act(async () => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    await act(async () => p.button('곁 칸 닫기')!.focus())
    await esc()
    expect([p.side(), p.where(), document.activeElement === p.cards()[1]]).toEqual([null, HERE, true])
  })
})
