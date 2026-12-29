// @vitest-environment jsdom
// 작품 목록과 나란히 보기를 실제로 그려 본다 (이슈 #117, docs/security/security-gliam-works.md T5 · T8, W3 · W7 · W8). 작품 · 답은 지어낸 것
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
let files: { path: string; signal: AbortSignal; give: (at?: number) => void; fail: () => void }[] = []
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
    if (path === '/api/works') return json({ open: (list as { open: boolean }).open })
    if (path === '/api/works?list') return json(list)
    if (path.includes('/doc/')) return json({ text: `# 대본\n\n${BAD}` })
    if (path.includes('/file/'))
      return new Promise((done, fail) => {
        files.push({ path, signal: init.signal!, give: (at = 9) => done(new Response('x', { headers: { 'X-File-At': String(at) } })), fail: () => done(new Response('{}', { status: 404 })) })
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
    expect([at.textContent!.includes('1080 × 1920 · 20초'), at.textContent!.includes('1 / 2'), asked]).toEqual([true, true, ['/api/works?list']])
    expect(at.textContent).toMatch(/\d{2}:\d{2}에 읽음/)
    expect(at.textContent).toContain('스튜디오가 쓰는 중일 수 있다')
  })
  it('닫혀 있으면 안내만 선다', async () => {
    list = { open: false }
    const text = (await draw('/works')).textContent
    expect([text!.includes('스튜디오 폴더를 찾지 못했다'), text!.includes('개발 사이트')]).toEqual([true, false])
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
    await act(async () => files.forEach((f) => f.give(4)))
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
    expect(await say('/works/mock-one/look/1')).toContain('스튜디오 폴더를 찾지 못했다')
    expect(asked).toEqual(['/api/works']) // 작품은 묻지 않았다
  })
  it('글만 있는 작품: 영상 칸 없이 글, 받는 파일 0', async () => {
    work = { ...WORK, cuts: [], takes: [], docs: [], stories: [{ key: 'd1', title: '이야기' }] }
    const at = await draw('/works/mock-one/look/1')
    expect([at.querySelector('.sf')!.getAttribute('data-has'), at.querySelector('.sf-axis'), files.length, at.querySelector('.sf-text')!.textContent!.includes('대본')]).toEqual(['story', null, 0, true])
  })
})

const press = (at: HTMLElement, label: string) =>
  act(async () => {
    ;[...at.querySelectorAll('button')].find((b) => b.textContent === label)!.click()
    await new Promise((go) => setTimeout(go, 80))
  })
const count = (path: string) => asked.filter((p) => p === path).length

describe('스튜디오가 쓰는 동안 (GW16 · GW19 · GW22)', () => {
  it('영상을 열지 못했으면 까닭과 다시 받기. 누르기 전에는 다시 묻지 않고, 누르면 작품부터 새로 읽는다', async () => {
    const at = await draw('/works/mock-one/look/1?take=b')
    await act(async () => files[0].fail())
    await act(async () => void (await new Promise((go) => setTimeout(go, 60))))
    expect([at.textContent!.includes('만드는 중일 수 있다'), files.length, count('/api/works/mock-one')]).toEqual([true, 1, 1])
    await press(at, '다시 받기')
    expect([files.length, count('/api/works/mock-one'), where]).toEqual([2, 2, writerPath('/works/mock-one/look/1?take=b')])
    await act(async () => files[1].give(8))
    expect([!!at.querySelector('video'), at.textContent!.includes('만드는 중일 수 있다')]).toEqual([true, false])
  })
  it('받은 영상이 작품을 읽은 뒤의 새 파일이면 알리고, 다시 읽으면 사라진다', async () => {
    const at = await draw('/works/mock-one/look/1')
    await act(async () => files[0].give(9))
    expect(at.textContent).not.toContain('새것으로 바뀌었다')
    await choose(at.querySelector<HTMLSelectElement>('select[aria-label="이 순간의 판"]')!, 'b')
    await act(async () => files[1].give(77))
    expect([at.textContent!.includes('새것으로 바뀌었다'), !!at.querySelector('video')]).toEqual([true, true])
    work = { ...WORK, takes: WORK.takes.map((t) => (t.id === 'b' ? { ...t, file: { at: 77, size: 1 } } : t)) }
    await press(at, '다시 읽기')
    await act(async () => files.at(-1)!.give(77))
    expect(at.textContent).not.toContain('새것으로 바뀌었다')
  })
  it('목록 파일이 깨졌으면 다시 읽기, 작품이 사라졌으면 목록을 한 번 다시 읽고 목록으로 가는 고리', async () => {
    work = { id: 'mock-one', broken: true }
    const at = await draw('/works/mock-one/look/1')
    expect(at.textContent).toContain('쓰는 중일 수 있다')
    work = null
    await press(at, '다시 읽기')
    await act(async () => void (await new Promise((go) => setTimeout(go, 60))))
    expect([at.textContent!.includes('그런 작품이 없다'), at.querySelector('a')!.getAttribute('href'), count('/api/works?list'), count('/api/works/mock-one')]).toEqual([true, writerPath('/works'), 1, 2])
  })
  it('너무 큰 영상은 파일이 없다고 하지 않고, 받지 않는다', async () => {
    const takes = [take('huge', 0, { file: null, big: true }), take('none', 0, { file: null })]
    work = { ...WORK, takes }
    const at = await draw('/works/mock-one/look/1')
    expect([at.textContent!.includes('판 huge: 너무 커서 열지 않음'), at.textContent!.includes('판 none: 파일 없음'), files.length]).toEqual([true, true, 0])
    work = { ...WORK, takes: [...takes, take('ok', 0)] }
    await press(at, '다시 읽기')
    expect([...at.querySelectorAll<HTMLOptionElement>('select[aria-label="이 순간의 판"] option')].map((o) => [o.textContent, o.disabled])).toEqual([['판 ok', false], ['판 huge · 너무 커서 열지 않음', true], ['판 none · 파일 없음', true]])
  })
})

describe('W3 · 공개판에는 없다 (GW13 · GW15)', () => {
  const partOf = async (isPublic: boolean) => {
    vi.resetModules()
    vi.doMock('@madeleine/db/user-folder', async (real) => ({ ...(await real<object>()), PUBLIC: isPublic }))
    const { default: part } = await import('../src/part')
    const def = part.personas[0].def
    vi.doUnmock('@madeleine/db/user-folder')
    return { ids: part.screens.map((s) => s.id).filter((id) => id.startsWith('work')), late: !!def.lateScope, scope: def.scopeOf(writerPath('/works/x')).id, def }
  }
  it('화면 셋 · 작업 공간의 줄 · 묻는 요청이 공개판이 아닐 때만 있다', async () => {
    const { def, ...open } = await partOf(false)
    expect(open).toEqual({ ids: ['works', 'work', 'work-look'], late: true, scope: 'works' })
    expect(asked).toEqual([])
    const leave = def.lateScope!.subscribe(() => undefined)
    await new Promise((go) => setTimeout(go, 20))
    expect([asked, def.lateScope!.items().map((s) => s.label)]).toEqual([['/api/works'], ['Works']]) // 셸이 묻는 답에는 이름이 없다 (GW21)
    leave()
    const { def: _, ...shut } = await partOf(true)
    expect(shut).toEqual({ ids: [], late: false, scope: 'books' })
  }, 60_000)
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
