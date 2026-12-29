// @vitest-environment jsdom
// 책별 메인을 실제로 그려 본다 (이슈 #162 걸음 2, docs/security/security-book-dashboard.md BD6 · BD8 · BD10 · BD11). 응답은 API의 해석(parseDashboard)을 지난 지어낸 것
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router'
import { MockProvider } from '@madeleine/foundry/lib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseDashboard } from '../api/dashboard'
import { BooksProvider } from '../src/entities/book'
import type { DashboardAnswer } from '../src/entities/dashboard'
import type { Manifest, ManifestPost } from '../src/entities/manifest'
import { BookMainPage } from '../src/pages/book-main'
import { writerPath } from '../src/shared/lens'
import { sample, sweep, world } from './dashboard-world'

// 브라우저 꼴의 시험 환경에서는 db의 맨 앞 이름이 파일 자리를 셈하지 못한다 — 진척 파일을 여는 함수가 사는 파일만 싣는다
vi.mock('@madeleine/db', () => import('../../../packages/db/src/writing.ts'))

const post = (key: string, title: string, no: number | null, published: string | null = '2026-01-02T03:04:05Z'): ManifestPost => ({
  key, title, episode: null, file: null, authorship: 'author', checks: { facts: null, metaphor: null },
  brunch: no === null ? null : { no, url: `https://brunch.example/@x/${no}`, published, fileName: null, fixed: false },
})
const MANIFEST: Manifest = {
  title: '바람의 지도',
  groups: [
    { title: '섬의 편지', kind: 'magazine', slug: 'island', url: 'https://brunch.example/magazine/island', include: true, posts: [post('letter-1', '바람이 먼저 닿는 곳', 101), post('letter-2', '등대지기의 장부', 102), post('letter-3', '물때를 적는 법', 103)] },
    { title: '밤의 기록', kind: 'magazine', slug: 'night', url: null, include: true, posts: [post('night-1', '소리로 그린 지도', 104, null), post('night-2', '아직 올리지 않은 글', null)] },
    { title: '안 넣은 묶음', kind: 'magazine', slug: 'out', url: null, include: false, posts: [post('out-1', '밖의 글', 105)] },
  ],
}
const book = (over = {}) => ({ id: 'wind-map', title: '바람의 지도', status: 'drafting', version: '0.3.0', path: 'books/wind-map', hasDashboard: true, hasManifest: true, importedAt: null, fresh: true, pendingEdits: 0, ...over })
const SETS = { from: 'file', dropped: 0, sets: [{ name: 'sandbar', status: 'ready', reason: '', title: '모래톱섬', books: ['wind-map'], counts: null }] }

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let root: Root | null = null
let asked: string[] = []
beforeEach(() => localStorage.clear())
afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  sweep()
})

type Given = { answer?: DashboardAnswer | 500; manifest?: Manifest | null; line?: object; id?: string }
async function draw({ answer = { state: 'none' }, manifest = MANIFEST, line = {}, id = 'wind-map' }: Given) {
  asked = []
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    asked.push(`${init?.method ?? 'GET'} ${path}`)
    const body = path === '/api/books' ? { root: '/mock', source: 'mock', books: [book({ hasManifest: !!manifest, hasDashboard: answer !== 500 ? answer.state !== 'none' : true, ...line })] } : path === '/api/sets' ? SETS : path.endsWith('/edits') ? [] : path.endsWith('/manifest') ? manifest : answer
    return body === 500 ? new Response('{"detail":"LEAKY-DETAIL"}', { status: 500 }) : new Response(JSON.stringify(body), { status: 200 })
  })
  const at = document.body.appendChild(document.createElement('div'))
  root = createRoot(at)
  await act(async () =>
    root!.render(
      <MockProvider>
        <MemoryRouter initialEntries={[writerPath(`/books/${id}`)]}>
          <BooksProvider>
            <Routes>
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
  return { html: at.outerHTML, text: at.textContent!, all: (q: string) => [...at.querySelectorAll(q)] }
}
const read = (edit: (d: any) => void = () => undefined) => {
  const d = sample()
  edit(d)
  return parseDashboard(JSON.stringify(d))
}
const heads = (p: { all: (q: string) => Element[] }) => p.all('h3').map((h) => h.firstChild!.textContent)

describe('자료마다의 모양 (5-1절)', () => {
  it('다 있음: 작가 차례가 맨 위, 숫자의 이름은 파일이 준 것, 글 수가 다르면 둘 다', async () => {
    const p = await draw({ answer: read() })
    expect(heads(p)).toEqual(['작가 차례 (2)', '사실 점검', '단계별', '갈래별', '출간 전 관문 (5)', '글마다 진척 (8)', '묶인 세트', '재료가 된 매거진 (2)'])
    expect(p.text).toContain('매니페스트의 책에 실을 글은 5편')
    expect(p.text).toContain('진척 자료 2026-12-19')
    expect(p.text).toContain('해당 없음 1 (셈에서 뺌)')
    expect(p.text).not.toContain('전체 진척')
    // turn이 없는 관문은 state가 무엇이든 작가 차례로 고르지 않는다
    expect(p.all('.bm-turns li').map((li) => li.querySelector('strong')!.textContent)).toEqual(['차례 쪽의 모양', '면책 글'])
    expect(p.all('th').map((t) => t.textContent)).toEqual(expect.arrayContaining(['모음 (임시)', '사실 점검', '은유 점검 (임시)', '조판 (임시)']))
    // 글 고리: key가 매니페스트에 있는 다섯 줄만
    expect(p.all('.bm-tall a.sentence').map((a) => a.getAttribute('href'))).toEqual([101, 102, 103, 104].map((n) => writerPath(`/books/wind-map/posts/brunch/${n}`)).concat(writerPath('/books/wind-map/posts/key/night-2')))
    expect(asked.filter((a) => !a.startsWith('GET '))).toEqual([])
  })
  it('관문만: 점검 · 글은 매니페스트의 개수로, 빈 차트 0', async () => {
    const p = await draw({ answer: world().read('winter-notes') as DashboardAnswer })
    expect(heads(p)).toEqual(['작가 차례 (1)', '출간 전 관문 (2)', '묶인 세트', '재료가 된 매거진 (2)'])
    expect([p.all('.bm-ring, .bm-bar').length, p.text.includes('사실 점검 0 / 5'), p.text.includes('5편')]).toEqual([0, true, true])
  })
  it('없음 · 파일이 없음 · 꼴 틀림 · 폴더 밖 · 서버 오류에도 제목 · 글 목록으로 가는 고리 · 세트가 선다 (BD6)', async () => {
    const w = world()
    for (const [answer, says] of [[{ state: 'none' }, ''], [w.read('salt-road'), '파일이 없다'], [w.read('paper-boat'), 'items[0].tasks.draft'], [w.read('far-lamp'), '쓸 수 없다'], [500, '불러오지 못했다']] as [DashboardAnswer | 500, string][]) {
      const p = await draw({ answer })
      expect([says, p.all('h2')[0].textContent!.startsWith('바람의 지도'), p.all(`a[href="${writerPath('/books/wind-map/posts')}"]`).length, p.text.includes('모래톱섬'), p.all('.stale-note').length]).toEqual([says, true, 1, true, says ? 1 : 0])
      expect(p.text).toContain(says)
      await act(async () => root?.unmount())
      document.body.innerHTML = ''
    }
  })
  it('매니페스트도 진척 파일도 없는 책: 한 줄과 세트뿐, 두 길을 묻지 않는다', async () => {
    const p = await draw({ manifest: null })
    expect([heads(p), p.text.includes('글 목록을 두면 여기에 나온다'), p.all('table, dl, .bm-ring').length]).toEqual([['묶인 세트'], true, 0])
    expect(asked.filter((a) => /manifest|dashboard/.test(a))).toEqual([])
  })
  it('안내 하나 · 목록에 없는 책', async () => {
    expect((await draw({ line: { pendingEdits: 3, differs: 1, fresh: false, manifest: 'manifest.json' } })).all('.stale-note').length).toBe(1)
    await act(async () => root?.unmount())
    document.body.innerHTML = ''
    const p = await draw({ id: 'no-such-book' })
    expect([p.text.includes('책 목록에 없는 책'), asked.filter((a) => /manifest|dashboard/.test(a))]).toEqual([true, []])
  })
})

describe('이슈 고리 (BD8)', () => {
  it('앞 주소가 있으면 새 창 고리와 호스트(포트까지), 없거나 틀리면 글자만', async () => {
    const p = await draw({ answer: read((d) => (d.issues.base = 'http://127.0.0.1:43999/mock/issues')) })
    const links = p.all('a.bm-issue')
    expect(links.length).toBeGreaterThan(5)
    for (const a of links) expect([a.getAttribute('target'), a.getAttribute('rel'), /^http:\/\/127\.0\.0\.1:43999\/mock\/issues\/\d+$/.test(a.getAttribute('href')!)]).toEqual(['_blank', 'noopener noreferrer', true])
    expect(p.text).toContain('127.0.0.1:43999')
    for (const base of ['javascript:alert(1)', 'data:text/html,x', '//host', 'https://git.example@evil.example/', 'https://host/?x=', '', undefined]) {
      await act(async () => root?.unmount())
      document.body.innerHTML = ''
      const q = await draw({ answer: read((d) => (d.issues.base = base)) })
      expect([base, q.all('a.bm-issue').length, q.all('a[target]').length, q.text.includes('#12')]).toEqual([base, 0, 0, true])
    }
  })
})

describe('글자는 글자로 (BD11)', () => {
  it('꺾쇠 · 마크다운 고리를 심어도 요소 · 고리 0', async () => {
    const evil = '<img src=x onerror=alert(1)> [글](javascript:alert(1))'
    const p = await draw({
      answer: read((d) => {
        d.posts[0].title = d.posts[0].series = d.posts[0].order = d.book.gates[1].title = d.book.gates[1].state = d.tasks[0].label = d.postTasks[0].label = d.items[0].title = d.items[0].type = d.meta.note = d.book.facts[0].value = evil
      }),
    })
    expect([p.all('img').length, p.all('a[href^="javascript"]').length, p.text.split(evil).length > 8]).toEqual([0, 0, true])
  })
})

describe('갈무리 보기 (BD10) — outerHTML 전체', () => {
  // 파일의 글 칸마다 다른 표시 글. 개수 · 이슈 번호 · 막대는 그대로 둔다
  const planted = () => {
    const d = sample()
    let n = 0
    const mark = (o: any, ...keys: string[]) => keys.forEach((k) => (o[k] = `CANARY-${k}-${n++}`))
    mark(d.meta, 'updated', 'note')
    mark(d.book, 'title', 'credit')
    d.issues.base = 'https://canary-host.example/canary-repo/issues'
    d.book.facts.forEach((f: any) => mark(f, 'label', 'value'))
    d.book.gates.forEach((g: any) => mark(g, 'id', 'title', 'state'))
    d.tasks.forEach((t: any) => mark(t, 'label'))
    d.postTasks.forEach((t: any) => mark(t, 'label'))
    d.posts.forEach((p: any) => mark(p, 'order', 'series', 'title'))
    d.items.forEach((i: any) => mark(i, 'type', 'title'))
    return parseDashboard(JSON.stringify(d))
  }
  // 켬 값은 탭에 한 번 읽어 쥐고 있다 (foundry mock.tsx) — 저장한 뒤 초점 사건으로 다시 읽게 한다. 이 뒤로는 파일 끝까지 켬이다
  const capture = async () => {
    localStorage.setItem('madeleine.capture-view', JSON.stringify({ v: 1, seed: 4242 }))
    const holder = createRoot(document.createElement('div'))
    await act(async () => holder.render(<MockProvider>{null}</MockProvider>))
    await act(async () => void window.dispatchEvent(new Event('focus')))
    await act(async () => holder.unmount())
  }
  const secretManifest: Manifest = { ...MANIFEST, groups: MANIFEST.groups.map((g) => (g.url ? g : { ...g, title: `CANARY-${g.slug}` })) }

  it('끔에서는 표시 글이 보이고(시험이 닿는다는 증거), 켬에서는 0 — 공개된 글의 제목 · 개수 · 막대는 그대로', async () => {
    const off = await draw({ answer: planted(), manifest: secretManifest })
    expect(off.html.split('CANARY').length).toBeGreaterThan(50)
    expect(off.html).toContain('canary-host.example')
    const widths = (p: typeof off) => p.all('.bm-bar > span').map((s) => s.getAttribute('style'))
    const before = widths(off)
    await act(async () => root?.unmount())
    document.body.innerHTML = ''
    await capture()
    const on = await draw({ answer: planted(), manifest: secretManifest })
    expect(on.html).not.toMatch(/canary/i)
    expect(on.html).not.toMatch(/바람의 지도|wind-map|모래톱섬|sandbar|night-2|letter-1|홍길동/)
    expect([on.text.includes('바람이 먼저 닿는 곳'), on.text.includes('등대지기의 장부')]).toEqual([true, true])
    // 번호(104)가 있어도 발행 시각이 없으면 공개가 아니다 · 번호 없는 글도
    expect([on.text.includes('소리로 그린 지도'), on.text.includes('아직 올리지 않은 글')]).toEqual([false, false])
    expect([on.all('a.bm-issue').length, on.text.includes('#12'), before.length > 20]).toEqual([0, true, true])
    expect(widths(on)).toEqual(before)
    expect(asked).not.toContain('GET /api/sets')
  })
  it('공개된 글이어도 진척 파일이 다르게 적은 제목은 보이지 않는다', async () => {
    await capture()
    const p = await draw({ answer: read((d) => (d.posts[2].title = 'CANARY-새-제목')) })
    expect([p.html.includes('CANARY'), p.text.includes('바람이 먼저 닿는 곳')]).toEqual([false, true])
  })
  it('오류 자리와 서버의 까닭 글도 0', async () => {
    await capture()
    const bad = parseDashboard(JSON.stringify({ tasks: [{ key: 'canary-step', label: '가' }], items: [{ title: '나', tasks: { 'canary-step': 'x' } }] }))
    expect(JSON.stringify(bad)).toContain('canary-step')
    for (const answer of [bad, 500] as const) {
      const p = await draw({ answer })
      expect([/canary|LEAKY/i.test(p.html), p.all('.stale-note').length]).toEqual([false, 1])
      await act(async () => root?.unmount())
      document.body.innerHTML = ''
    }
  })
})
