// @vitest-environment jsdom
// 작품 목록과 나란히 보기를 실제로 그려 본다 (이슈 #117, docs/security/security-gliam-works.md T5 · T7 · T8). 작품 · 답은 지어낸 것
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router'
import { adapterNative, LigandAdapterProvider } from '@madeleine/ligand'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { writerPath } from '../src/shared/lens'

vi.mock('@madeleine/db', () => import('../../../packages/db/src/writing.ts'))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const BAD = '<img src=x onerror=alert(1)> [고리](javascript:alert(1)) [밖](https://out.example/x)'
const take = (id: string, cut: number, more: object = {}) => ({ id, cut, title: `판 ${id}`, kind: 'film', fps: 30, ask: '', file: { at: 1, size: 1 }, ...more })
const base = { broken: false, genre: '짧은 영상', status: 'draft', size: { width: 1080, height: 1920, seconds: 20 } }
const WORK = { ...base, id: 'mock-one', title: '지어낸 작품', cuts: [{ title: '첫 컷', docs: ['d1'] }, { title: '둘째 컷', docs: [] }], takes: [...'abcdef'].map((id, i) => take(id, 0, { file: { at: 9 - i, size: 1 }, ...(id === 'a' && { ask: BAD }) })), docs: [{ key: 'd1', title: '대본' }], stories: [{ key: null, title: '제목만인 글' }], others: 2, skipped: 1 }
const ROWS = [
  { ...base, id: 'mock-one', title: '지어낸 작품', takes: 6, moments: [1, 2], asks: 1, opens: true },
  { ...base, id: 'no-studio', title: '목록 없는 작품', takes: null, moments: null, asks: 0, opens: false },
  { id: 'mock-bad', broken: true },
]

let root: Root | null = null
let asked: string[] = []
let files: { path: string; signal: AbortSignal; give: () => void }[] = []
let blobs = new Set<string>()
let list: unknown
let work: unknown
let where = ''
beforeEach(() => {
  vi.resetModules() // 작품 목록은 모듈에 하나다
  asked = []
  files = []
  blobs = new Set()
  list = { open: true, works: ROWS }
  work = WORK
  let n = 0
  URL.createObjectURL = () => (blobs.add(`blob:mock-${++n}`), `blob:mock-${n}`)
  URL.revokeObjectURL = (url) => void blobs.delete(url)
  HTMLMediaElement.prototype.pause = () => undefined
  vi.stubGlobal('fetch', (path: string, init: RequestInit = {}) => {
    asked.push(path)
    const json = (v: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(v), { status }))
    if (path === '/api/works') return json(list)
    if (path.includes('/doc/')) return json({ text: `# 대본\n\n${BAD}` })
    if (path.includes('/file/'))
      return new Promise((done, fail) => {
        files.push({ path, signal: init.signal!, give: () => done(new Response('x')) })
        init.signal!.addEventListener('abort', () => fail(new DOMException('끊김', 'AbortError')))
      })
    return work ? json(work) : json({ detail: '그런 작품이 없다' }, 404)
  })
})
afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})
const Where = () => ((where = useLocation().pathname + useLocation().search), null)
async function draw(tail: string) {
  const { LookPage, WorkPage, WorksPage } = await import('../src/pages/works')
  const { MockProvider } = await import('@madeleine/foundry/lib')
  const at = document.body.appendChild(document.createElement('div'))
  const page = (path: string, element: React.ReactNode) => ({ path: writerPath(path), element: <>{element}<Where /></> })
  const router = createMemoryRouter([page('/works', <WorksPage />), page('/works/:work', <WorkPage />), page('/works/:work/look/:moment', <LookPage />)], { initialEntries: [writerPath(tail)] })
  root = createRoot(at)
  await act(async () => root!.render(<MockProvider><LigandAdapterProvider adapter={adapterNative}><RouterProvider router={router} /></LigandAdapterProvider></MockProvider>))
  await act(async () => void (await new Promise((go) => setTimeout(go, 20))))
  return at
}
const choose = (select: HTMLSelectElement, value: string) =>
  act(async () => {
    select.value = value
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })

describe('작품 목록', () => {
  it('줄 셋. 볼 것이 있는 작품만 고리이고, 깨진 것은 폴더 이름까지. 영상을 받지 않는다', async () => {
    const at = await draw('/works')
    expect([...at.querySelectorAll('tbody tr')].map((r) => r.querySelector('td, th')!.textContent)).toEqual(['지어낸 작품', '목록 없는 작품', 'mock-bad 목록 파일을 읽지 못함'])
    expect([...at.querySelectorAll('tbody a')].map((a) => a.getAttribute('href'))).toEqual([writerPath('/works/mock-one')])
    expect([at.textContent!.includes('1080 × 1920 · 20초'), at.textContent!.includes('1 / 2'), asked]).toEqual([true, true, ['/api/works']])
  })
  it('닫혀 있으면 안내만 선다', async () => {
    list = { open: false }
    expect((await draw('/works')).textContent).toContain('이 사이트에서는 작품을 열지 않는다')
  })
})

describe('나란히 보기', () => {
  it('작품의 주소는 첫 순간으로. 가장 새 판 하나만 받고, 글과 물음은 글자로만', async () => {
    const at = await draw('/works/mock-one')
    expect(where).toBe(writerPath('/works/mock-one/look/1'))
    expect(files.map((f) => f.path)).toEqual(['/api/works/mock-one/file/a'])
    await act(async () => files[0].give())
    expect(at.querySelector('video')!.getAttribute('src')).toBe('blob:mock-1')
    expect([at.querySelectorAll('img').length, at.querySelectorAll('a[href^="javascript"], a[href^="http"]').length]).toEqual([0, 0])
    expect(at.textContent!.split('<img src=x onerror=alert(1)>').length).toBe(3) // 물음에 하나, 글에 하나
    for (const line of ['스튜디오가 적음', '제목만인 글 (제목만. 원고는 여기서 열지 않는다)', '다른 갈래의 시안 2개', '읽지 못한 것 1개']) expect(at.textContent).toContain(line)
    expect(asked.every((path) => path.startsWith('/api/works'))).toBe(true)
  })
  it('받는 도중에 다섯 번 바꾸면 앞의 요청이 모두 끊기고, 살아 있는 blob:은 하나', async () => {
    const at = await draw('/works/mock-one/look/1')
    const select = () => at.querySelector<HTMLSelectElement>('select[aria-label="이 순간의 판"]')!
    await act(async () => files[0].give()) // 첫 판은 다 받은 뒤에 바꾼다 — 그 주소도 거두는지
    for (const id of [...'bcdef']) await choose(select(), id)
    expect(files.map((f) => f.signal.aborted)).toEqual([true, true, true, true, true, false])
    await act(async () => files.forEach((f) => f.give()))
    expect([where, [...blobs], at.querySelector('video')!.getAttribute('src')]).toEqual([writerPath('/works/mock-one/look/1?take=f'), ['blob:mock-2'], 'blob:mock-2'])
    await act(async () => root!.unmount())
    root = null
    expect(blobs.size).toBe(0)
  })
  it('순간을 옮기면 주소가 바뀌고, 글도 영상도 없는 순간은 그렇다고 말한다', async () => {
    const at = await draw('/works/mock-one/look/1')
    const [, second] = at.querySelectorAll<HTMLButtonElement>('.sf-axis button')
    await act(async () => second.click())
    expect([where, files[0].signal.aborted, at.querySelector('video')]).toEqual([writerPath('/works/mock-one/look/2'), true, null])
    expect(at.textContent).toContain('이 순간에는 아직 글도 영상도 없다')
  })
  it('없는 순간 · 깨진 작품 · 없는 작품 · 볼 것이 없는 작품 · 닫힌 사이트', async () => {
    const say = async (tail: string) => {
      const text = (await draw(tail)).textContent
      await act(async () => root!.unmount())
      root = null
      document.body.innerHTML = ''
      return text
    }
    expect(await say('/works/mock-one/look/9')).toContain('그런 순간이 없다')
    work = { id: 'mock-bad', broken: true }
    expect(await say('/works/mock-bad/look/1')).toContain('읽지 못했다')
    work = { ...WORK, cuts: [], takes: [], docs: [] }
    expect(await say('/works/mock-one/look/1')).toContain('아직 나란히 볼 이야기도 영상도 없다')
    work = null
    expect(await say('/works/none/look/1')).toContain('그런 작품이 없다')
    expect(files).toEqual([])
    vi.resetModules()
    list = { open: false }
    asked = []
    expect(await say('/works/mock-one/look/1')).toContain('이 사이트에서는 작품을 열지 않는다')
    expect(asked).toEqual(['/api/works']) // 작품은 묻지 않았다
  })
  it('글만 있는 작품: 영상 칸 없이 글, 받는 파일 0', async () => {
    work = { ...WORK, cuts: [], takes: [], docs: [], stories: [{ key: 'd1', title: '이야기' }] }
    const at = await draw('/works/mock-one/look/1')
    expect([at.querySelector('.sf')!.getAttribute('data-has'), at.querySelector('.sf-axis'), files.length, at.querySelector('.sf-text')!.textContent!.includes('대본')]).toEqual(['story', null, 0, true])
  })
})

describe('T8 · 화면 쪽은 스튜디오를 여는 함수를 부르지 않는다', () => {
  it('src에 @madeleine/db/studio와 HTML 끼워 넣기가 없다', () => {
    const src = join(__dirname, '../src')
    const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f))
    const text = (f: string) => readFileSync(join(src, f), 'utf8')
    expect(files.length).toBeGreaterThan(50)
    expect(files.filter((f) => /^(?!import type ).*db\/studio/m.test(text(f)))).toEqual([])
    expect(files.filter((f) => /^(entities\/work|pages\/works|widgets\/story-film)\//.test(f) && /dangerouslySetInnerHTML=/.test(text(f)))).toEqual([])
  })
})
