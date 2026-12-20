// 문서의 카드와 화면 (docs/spec/spec-document-card.md 4 · 5 · 7절, docs/security/security-documents.md DC6 · DC13 ~ DC19).
// 글은 모두 지어낸 것이고 API도 지어낸 응답이다. 모양 · 초점이 가는 자리는 브라우저로 따로 본다
import { JSDOM } from '../../../packages/ligand/node_modules/jsdom/lib/api.js'
import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
const G = globalThis as Any
const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://127.0.0.1:43999/cns/ceo/home', pretendToBeVisual: true })
G.window = dom.window
for (const k of Object.getOwnPropertyNames(dom.window)) if (!(k in globalThis)) Object.defineProperty(G, k, { configurable: true, get: () => (dom.window as Any)[k] })
G.IS_REACT_ACT_ENVIRONMENT = true
G.__MADELEINE_SITE__ = 'author' // 쓰는 사이트의 화면
G.ResizeObserver = class { observe() {} disconnect() {} }
const broken = vi.hoisted(() => ({ on: false }))
vi.mock('@madeleine/foundry/ui/rich-text', async (real) => {
  const was = (await real()) as Any
  const { createElement } = (await import('../node_modules/react/index.js')) as Any
  return { ...was, RichText: (p: Any) => { if (broken.on) throw new Error('지어낸 오류'); return createElement(was.RichText, p) } }
})
const { createElement: h, Fragment } = (await import('../node_modules/react/index.js')) as Any
const { createMemoryRouter, RouterProvider } = (await import('react-router')) as Any
const { act, cleanup, fireEvent, render, waitFor } = (await import('../../../packages/ligand/node_modules/@testing-library/react/dist/index.js')) as Any
const { MockProvider } = (await import('@madeleine/foundry/lib')) as Any
const { PersonaListProvider } = (await import('@madeleine/foundry/persona')) as Any
const { PERSONAS } = (await import('../src/app/personas')) as Any
const { CAPTURE_KEY } = await import('../../../packages/foundry/src/shared/lib/capture')
const { DocumentCard } = (await import('../src/widgets/persona-home/ui/DocumentCard')) as Any
const { DocumentPage } = (await import('../src/pages/document')) as Any
const { clipText } = await import('../src/entities/document/model/clip')
const { editedText } = await import('../src/entities/document/model/edited')

const MARK = 'canary-q7z'
const L = dom.window.localStorage
const DRAFT = 'madeleine.document.draft.my-context.'
const drafts = () => Object.keys(L).filter((k) => k.startsWith(DRAFT))
const printOf = (text: string) => createHash('sha256').update(text).digest('hex')

// 지어낸 서버: 파일 하나
let file: string | null
let fail: { status: number; body: string } | null
let calls: { method: string; url: string; body?: Any; signal?: AbortSignal }[]
let gate: Promise<void> | null
const view = () => (file === null ? { state: 'none' } : { state: 'ready', text: file, print: printOf(file), editedAt: '2026-12-01T00:00:00.000Z' })
const answer = (status: number, body: unknown) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
beforeEach(() => {
  file = null
  fail = null
  calls = []
  gate = null
  broken.on = false
  G.fetch = async (url: string, init: Any = {}) => {
    const method = init.method ?? 'GET'
    calls.push({ method, url, signal: init.signal, ...(init.body && { body: JSON.parse(init.body) }) })
    await gate
    if (init.signal?.aborted) throw new DOMException('끊음', 'AbortError')
    if (method === 'GET') return answer(200, view())
    if (fail) return answer(fail.status, fail.body)
    const { text, base } = JSON.parse(init.body)
    if (base !== (file === null ? null : printOf(file))) return answer(409, { detail: '바뀌었다', now: view() })
    file = text
    return answer(200, { print: printOf(text), editedAt: '2026-12-02T00:00:00.000Z' })
  }
})
afterEach(() => {
  cleanup()
  L.clear()
  dom.window.sessionStorage.clear()
  dom.window.dispatchEvent(new dom.window.StorageEvent('storage', { key: null }))
  vi.useRealTimers()
})

const inside = (el: Any) => h(MockProvider, null, h(PersonaListProvider, { value: PERSONAS }, el))
async function screen(at: string, element: Any) {
  const router = createMemoryRouter([{ path: '/cns/ceo/document/:name', element: h(DocumentPage) }, { path: '*', element }], { initialEntries: [at] })
  const ui = render(inside(h(RouterProvider, { router })))
  await act(async () => {})
  const $ = (s: string) => ui.container.querySelector(s) as Any
  const button = (name: string) => ([...ui.container.querySelectorAll('button, a')] as Any[]).find((b) => b.textContent === name)
  return { ui, router, $, button, text: () => ui.container.textContent as string, click: async (name: string) => { if (!button(name)) throw new Error(`없음: ${name}`); await act(async () => void fireEvent.click(button(name))) } }
}
const page = () => screen('/cns/ceo/document/my-context', h('p', null, '다른 화면'))
const type = async (t: Any, text: string) => act(async () => void fireEvent.change(t.$('#document-text'), { target: { value: text } }))
const kept = () => waitFor(() => expect(drafts().length).toBeGreaterThan(0), { timeout: 2000 })
const toggleCapture = (on: boolean) => act(async () => {
  if (on) L.setItem(CAPTURE_KEY, '{"v":1,"seed":7}')
  else L.removeItem(CAPTURE_KEY)
  dom.window.dispatchEvent(new dom.window.StorageEvent('storage', { key: CAPTURE_KEY }))
})

const card = (id = 'a', over: object = {}, source: object = {}) => ({ id, title: '나의 맥락', weight: 'normal', empty: '-', source: { kind: 'document', ref: '-', doc: 'my-context', ...source }, ...over })
const drawn = (c: Any, more: object = {}) => h(DocumentCard, { key: c.id, c, h: 4, screenName: String, goes: false, to: undefined, still: false, head: (x: Any) => h('h3', null, x), ...more })

describe('카드', () => {
  it('빈 카드는 물음 둘과 쓰기. 파일이 있으면 글 · 고친 때 · 열기', async () => {
    const empty = await screen('/cns/ceo/home', drawn(card()))
    expect([empty.$('[data-doc-state]').dataset.docState, empty.button('쓰기').getAttribute('href'), !!empty.button('열기')]).toEqual(['none', '/cns/ceo/document/my-context', false])
    cleanup()
    file = `${MARK}\n\n- 하나`
    const t = await screen('/cns/ceo/home', drawn(card()))
    expect([t.text().includes(MARK), t.button('열기').getAttribute('href'), /고침/.test(t.text()), t.ui.container.querySelectorAll('textarea, input').length]).toEqual([true, '/cns/ceo/document/my-context', true, 0])
  })
  it('읽을 수 없으면 까닭 한 줄, API가 모르면 다시 켜라는 말', async () => {
    G.fetch = async () => answer(200, { state: 'unreadable', why: 'link' })
    expect((await screen('/cns/ceo/home', drawn(card()))).text()).toContain('링크라 읽지 않는다')
    cleanup()
    G.fetch = async () => answer(404, { detail: '없는 길' })
    expect((await screen('/cns/ceo/home', drawn(card()))).text()).toContain('API를 다시 켜면')
  })
  it('갈무리 보기: 켠 채로 열면 요청 0, 연 뒤에 켜면 글 · 때 · 주소가 사라지고 가던 요청을 끊는다', async () => {
    file = MARK
    render(inside(null))
    await toggleCapture(true) // 켜 둔 채로 여는 것 — 값은 앱 전체에 하나다
    cleanup()
    const shut = await screen('/cns/ceo/home', h(Fragment, null, drawn(card()), drawn(card('b', { mine: true }))))
    expect([calls.length, /고침|canary|my-context/.test(shut.ui.container.innerHTML)]).toEqual([0, false])
    await toggleCapture(false)
    cleanup()
    calls = []
    const t = await screen('/cns/ceo/home', drawn(card()))
    expect(t.text()).toContain(MARK)
    await toggleCapture(true)
    expect([/고침|canary|my-context/.test(t.ui.container.innerHTML), calls.length]).toEqual([false, 1])
    await toggleCapture(false)
    cleanup()
    let open = () => {}
    gate = new Promise((r) => (open = r))
    const slow = await screen('/cns/ceo/home', drawn(card()))
    await toggleCapture(true)
    expect(calls.at(-1)!.signal!.aborted).toBe(true)
    await act(async () => open())
    await toggleCapture(false)
    expect(slow.text()).toContain(MARK) // 끄면 새로 읽는다
  })
  it('예시에서는 묻지 않는다', async () => {
    const t = await screen('/cns/ceo/home', drawn(card(), { sample: true }))
    expect([calls.length, t.text().includes('예시'), !!t.button('열기')]).toEqual([0, true, false])
  })
  it('그림 · javascript: · data: · HTML은 글자로. 고리는 http · https만 새 탭으로', async () => {
    file = '![그림](https://example.com/a.png) <img src=x onerror=alert(1)> <script>1</script>\n\n[a](javascript:alert(1)) [b](data:text/html,x) [c](//host.example) [d](https://u:p@example.com) [e](https://example.com/e)'
    const t = await screen('/cns/ceo/home', drawn(card()))
    const links = [...t.ui.container.querySelectorAll('.doc-body a')] as Any[]
    expect([t.ui.container.querySelectorAll('img, script').length, links.map((a) => [a.getAttribute('href'), a.target, a.rel])]).toEqual([0, [['https://example.com/e', '_blank', 'noopener noreferrer']]])
    expect(calls.length).toBe(1)
    expect(dom.window.document.title).toBe('')
  })
  it('그리다 난 오류는 그 글의 자리에서 멈춘다', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    file = MARK
    broken.on = true
    const t = await screen('/cns/ceo/home', h(Fragment, null, drawn(card()), h('p', null, '옆 카드')))
    expect([!!t.$('[data-doc-broken]'), t.text().includes('옆 카드'), !!t.button('열기')]).toEqual([true, true, true])
    const said = JSON.stringify(quiet.mock.calls.map((c) => c.map(String)))
    quiet.mockRestore()
    expect(said.includes(MARK)).toBe(false)
    cleanup()
    const silent = vi.spyOn(console, 'error').mockImplementation(() => {})
    const p = await page()
    await p.click('미리 보기') // jsdom의 폭은 0이라 좁은 화면이다
    expect([!!p.$('[data-doc-broken]'), p.$('#document-text').value]).toEqual([true, MARK])
    await type(p, '고친 글')
    await p.click('저장')
    silent.mockRestore()
    expect(file).toBe('고친 글')
  })
})

describe('자르기 · 고친 때', () => {
  it('줄 단위로 앞이나 끝. 잘린 코드 덩이는 다시 연다', () => {
    const lines = Array.from({ length: 500 }, (_, i) => `줄 ${i}`).join('\n')
    const [head, tail] = [clipText(lines, undefined, 100), clipText(lines, 'end', 100)]
    expect([lines.startsWith(head), lines[head.length], lines.endsWith(tail), lines[lines.length - tail.length - 1], head.length <= 100, tail.length <= 100]).toEqual([true, '\n', true, '\n', true, true])
    expect(clipText('짧은 글', 'end')).toBe('짧은 글')
    expect(clipText(`\`\`\`\n${lines}\n\`\`\`\n끝`, 'end', 60).startsWith('```\n')).toBe(true)
    for (const from of [undefined, 'end'] as const) for (let max = 90; max < 94; max++) expect(/\p{Surrogate}/u.test(clipText('🔥'.repeat(300), from, max))).toBe(false)
    expect(clipText('a'.repeat(300_000), 'end').length).toBe(4000)
  })
  it('날은 달력으로 센다', () => {
    const at = (d: number, hour = 12, min = 0) => new Date(2026, 11, d, hour, min)
    const say = (a: Date, b: Date) => editedText(a.toISOString(), b.getTime())
    expect([say(at(20), at(20)), say(at(20), at(20, 12, 5)), say(at(20, 8), at(20)), say(at(19, 23), at(20, 9)), say(at(17, 23), at(20, 1)), say(at(21), at(20)), editedText('x', 0)]).toEqual(['방금 고침', '5분 전에 고침', '4시간 전에 고침', '어제 고침', '3일 전에 고침', '방금 고침', ''])
  })
})

describe('화면', () => {
  it('없는 파일: 쓰고 저장하면 생긴다. 커서는 끝에. 열기만 하면 남기는 것이 없다', async () => {
    file = '첫 줄\n끝 줄'
    const t = await page()
    expect([t.$('#document-text').value, t.$('#document-text').selectionStart, drafts(), t.button('저장').getAttribute('aria-disabled')]).toEqual([file, file.length, [], 'true'])
    cleanup()
    file = null
    const n = await page()
    expect(n.text()).toContain('아직 파일이 없다')
    await type(n, `${MARK} 새 글`)
    await kept()
    await act(async () => void fireEvent.keyDown(dom.window, { code: 'KeyS', key: 's', metaKey: true }))
    await waitFor(() => expect(file).toBe(`${MARK} 새 글`))
    expect(calls.at(-1)!.body).toEqual({ text: `${MARK} 새 글`, base: null })
    expect([n.$('[data-document-state]').textContent, JSON.stringify({ ...L }).includes(MARK), JSON.stringify({ ...dom.window.sessionStorage }).includes(MARK)]).toEqual(['저장했다', false, false])
  })
  it('밖에서 고친 뒤 저장: 409, 두 글이 모두 보이고 파일은 그대로. 내 글로 저장은 새로 본 지문으로', async () => {
    file = '열 때'
    const t = await page()
    await type(t, '내 글')
    file = '밖에서'
    await t.click('저장')
    expect([file, t.$('#document-text').value, t.$('[data-document-conflict] textarea').value]).toEqual(['밖에서', '내 글', '밖에서'])
    file = '또 밖에서'
    await t.click('내 글로 저장')
    expect([file, t.$('[data-document-conflict] textarea').value]).toEqual(['또 밖에서', '또 밖에서'])
    await t.click('내 글로 저장')
    expect([file, !!t.$('[data-document-conflict]'), drafts()]).toEqual(['내 글', false, []])
  })
  it('파일의 글을 열기: 내 글은 옆에 남고, 버리기 전에는 브라우저에서도 걷지 않는다', async () => {
    file = '열 때'
    const t = await page()
    await type(t, '내 글')
    file = '밖에서'
    await t.click('저장')
    await t.click('파일의 글을 열기')
    expect([t.$('#document-text').value, t.$('[data-document-aside] textarea').value, drafts().length]).toEqual(['밖에서', '내 글', 1])
    await type(t, '밖에서 이어 씀')
    await t.click('저장')
    expect([file, drafts().length, !!t.$('[data-document-aside]')]).toEqual(['밖에서 이어 씀', 1, true])
    await act(async () => void fireEvent.click(t.$('[data-document-aside] .btn[data-kind=danger]')))
    expect([drafts(), !!t.$('[data-document-aside]')]).toEqual([[], false])
  })
  it('사라짐 · 읽을 수 없게 됨도 덮지 않는다', async () => {
    file = '열 때'
    const t = await page()
    await type(t, '내 글')
    file = null
    await t.click('저장')
    expect([file, t.$('[data-document-conflict]').dataset.documentConflict]).toEqual([null, 'none'])
    await t.click('내 글로 저장')
    expect(file).toBe('내 글')
  })
  it('되살린 글은 처음 본 지문을 쥐고 있다: 그사이 바뀐 파일이면 저장 앞에 두 글을 보인다 (DC17)', async () => {
    file = '열 때'
    const t = await page()
    await type(t, '이틀 전 내 글')
    await kept()
    cleanup()
    file = '그사이 새 글'
    const again = await page()
    expect([again.$('#document-text').value, again.$('[data-document-conflict] textarea').value, again.text().includes('이 브라우저에 남아 있던 글')]).toEqual(['이틀 전 내 글', '그사이 새 글', true])
    await again.click('저장')
    expect([file, calls.at(-1)!.body.base]).toEqual(['그사이 새 글', printOf('열 때')])
  })
  it('되살린 글이 파일의 지문 그대로면 알리고 버릴 수 있다. 파일과 같으면 걷는다', async () => {
    file = '열 때'
    const t = await page()
    await type(t, '고치던 글')
    await kept()
    cleanup()
    const again = await page()
    expect([!!again.$('[data-document-restored]'), !!again.$('[data-document-conflict]')]).toEqual([true, false])
    await again.click('버리기')
    expect([again.$('#document-text').value, drafts()]).toEqual(['열 때', []])
    await type(again, '또 고침')
    await kept()
    cleanup()
    file = '또 고침'
    await page()
    expect(drafts()).toEqual([])
  })
  it('403 · 413 · 500 · 빈 답에는 글도 남긴 것도 그대로 (DC18)', async () => {
    file = '열 때'
    const t = await page()
    await type(t, '내 글')
    await kept()
    for (const [status, body] of [[403, '{"detail":"닫힘"}'], [413, '{"detail":"길다"}'], [500, ''], [200, ''], [409, '{"detail":"폴더가 링크다"}']] as const) {
      fail = { status, body }
      await t.click('저장')
      expect([status, t.$('#document-text').value, drafts().length, t.text().includes('저장하지 못했다'), !!t.$('[data-document-conflict]')]).toEqual([status, '내 글', 1, true, false])
    }
  })
  it('브라우저에 남기지 못하면 까닭을 말하고, 덮개가 섰다 걷혀도 글이 남는다 (DC19)', async () => {
    file = '열 때'
    const set = vi.spyOn(dom.window.Storage.prototype, 'setItem').mockImplementation(() => {
      throw new dom.window.DOMException('꽉 참', 'QuotaExceededError')
    })
    const t = await page()
    await type(t, '남지 않는 글')
    await waitFor(() => expect(!!t.$('[data-document-unkept]')).toBe(true), { timeout: 2000 })
    expect(t.$('[data-document-unkept]').textContent).toContain('꽉 찼다')
    const leaving = new dom.window.Event('beforeunload', { cancelable: true })
    dom.window.dispatchEvent(leaving)
    expect(leaving.defaultPrevented).toBe(true)
    cleanup()
    const again = await page()
    expect(again.$('#document-text').value).toBe('남지 않는 글')
    set.mockRestore()
    await again.click('저장')
    expect(file).toBe('남지 않는 글')
  })
  it('다른 탭이 먼저 고친 열쇠는 덮지 않고 따로 남긴다', async () => {
    file = '열 때'
    const t = await page()
    await type(t, '내 글')
    await kept()
    const [key] = drafts()
    L.setItem(key, JSON.stringify({ text: '다른 탭의 글', base: null, savedAt: '2026-12-01T00:00:00.000Z' }))
    await type(t, '내 글 더')
    await waitFor(() => expect(drafts().length).toBe(2), { timeout: 2000 })
    await t.click('저장')
    expect([file, drafts(), L.getItem(key)!.includes('다른 탭의 글')]).toEqual(['내 글 더', [key], true])
  })
  it('저장하지 않은 글을 두고 나가면 묻는다. 두고 나가도 이 브라우저에 남는다', async () => {
    file = '열 때'
    const t = await page()
    await type(t, '내 글')
    await act(async () => void t.router.navigate('/cns/ceo/home'))
    expect([!!t.$('[data-document-leaving]'), t.text().includes('다른 화면')]).toEqual([true, false])
    await t.click('계속 고치기')
    expect(!!t.$('[data-document-leaving]')).toBe(false)
    await act(async () => void t.router.navigate('/cns/ceo/home'))
    await t.click('이 브라우저에 두고 나가기')
    expect([t.text(), drafts().length, file]).toEqual(['다른 화면', 1, '열 때'])
    await act(async () => void t.router.navigate('/cns/ceo/document/my-context'))
    await act(async () => void t.router.navigate('/cns/ceo/home'))
    await t.click('저장하고 나가기')
    await waitFor(() => expect(t.text()).toBe('다른 화면'))
    expect([file, drafts()]).toEqual(['내 글', []])
  })
  const full = () => vi.spyOn(dom.window.Storage.prototype, 'setItem').mockImplementation(() => {
    throw new dom.window.DOMException('꽉 참', 'QuotaExceededError')
  })
  const go = (t: Any, to: string) => act(async () => void t.router.navigate(to))
  it('저장소가 꽉 찬 뒤 더 친 글을 옆에 두고 나가면 묻고, 남기지 못하면 나가지 않는다', async () => {
    file = '열 때'
    const t = await page()
    await type(t, '처음 조금')
    await kept()
    const set = full()
    await type(t, '처음 조금 그리고 더')
    file = '밖에서'
    await t.click('저장')
    await t.click('파일의 글을 열기')
    await go(t, '/cns/ceo/home')
    expect(!!t.$('[data-document-leaving]')).toBe(true)
    await t.click('이 브라우저에 두고 나가기')
    expect([t.text().includes('남기지 못해 나가지 않았다'), t.$('[data-document-aside] textarea').value]).toEqual([true, '처음 조금 그리고 더'])
    set.mockRestore()
    await t.click('이 브라우저에 두고 나가기')
    expect([t.text(), drafts().map((k) => JSON.parse(L.getItem(k)!).text)]).toEqual(['다른 화면', ['처음 조금 그리고 더']])
  })
  it('저장소가 막힌 채 저장하고 나가기: 옆에 둔 글의 하나뿐인 사본을 지우지 않는다', async () => {
    file = '열 때'
    const set = full()
    const t = await page()
    await type(t, '내 긴 글')
    file = '밖에서'
    await t.click('저장')
    await t.click('파일의 글을 열기')
    await type(t, '밖에서 이어')
    await go(t, '/cns/ceo/home')
    await t.click('저장하고 나가기')
    expect([file, t.$('[data-document-aside] textarea')?.value]).toEqual(['밖에서 이어', '내 긴 글'])
    set.mockRestore()
  })
  it('저장하는 중에 더 치면 저장했다고 하지 않는다. 그때 누른 ⌘S는 답이 온 뒤 이어서 저장한다', async () => {
    for (const press of [false, true]) {
      file = '열 때'
      const t = await page()
      await type(t, '내 글')
      let open = () => {}
      gate = new Promise((r) => (open = r))
      await t.click('저장')
      await type(t, '내 글 더')
      if (press) await act(async () => void fireEvent.keyDown(dom.window, { code: 'KeyS', key: 's', metaKey: true }))
      await act(async () => open())
      await waitFor(() => expect([file, t.$('[data-document-state]').textContent]).toEqual(press ? ['내 글 더', '저장했다'] : ['내 글', '누른 때의 글까지 저장했다. 그 뒤에 친 글은 아직 저장하지 않았다']))
      cleanup()
      L.clear()
    }
  })
  it('다시 읽기를 기다리는 동안 친 글을 덮지 않는다. 다른 탭의 글로 바꾸지도 않는다', async () => {
    file = '열 때'
    const t = await page()
    await type(t, '내 글')
    await kept()
    const real = G.fetch
    G.fetch = async () => answer(409, { detail: 'x', now: { state: 'unreadable', why: 'place' } })
    await t.click('저장')
    G.fetch = real
    let open = () => {}
    gate = new Promise((r) => (open = r))
    await t.click('다시 읽기')
    L.setItem(`${DRAFT}other`, JSON.stringify({ text: '다른 탭', base: null, savedAt: '2031-01-01T00:00:00.000Z' }))
    await type(t, '내 글 더')
    await act(async () => open())
    expect([t.$('#document-text').value, !!t.$('[data-document-conflict]')]).toEqual(['내 글 더', false])
  })
  it('다른 탭이 버린 뒤에도 두고 나가면 남는다', async () => {
    file = '열 때'
    const t = await page()
    await type(t, '내 글')
    await kept()
    L.removeItem(drafts()[0])
    await go(t, '/cns/ceo/home')
    await t.click('이 브라우저에 두고 나가기')
    expect([t.text(), drafts().length]).toEqual(['다른 화면', 1])
  })
  it('틀린 이름은 묻지 않는다. 할 수 있는 말만 한다 (DC21)', async () => {
    const bad = await screen('/cns/ceo/document/My.Doc', h('p'))
    expect([bad.text().includes('그런 이름의 문서는 없다'), calls.length]).toEqual([true, 0])
    cleanup()
    const t = await page()
    expect([/에이전트 포함\)은 막지 못한다/.test(t.text()), /my-documents-backups/.test(t.text()), /비공개|보호됨|읽지 못한다/.test(t.text()), dom.window.document.title]).toEqual([true, true, false, ''])
  })
})
