// 문서의 카드와 화면 (docs/spec/spec-document-card.md 4 · 5 · 7절, docs/security/security-documents.md DC6 · DC13 ~ DC19).
// 글은 모두 지어낸 것이고 API도 지어낸 응답이다. 모양 · 초점이 가는 자리는 브라우저로 따로 본다
import { JSDOM } from '../../../packages/ligand/node_modules/jsdom/lib/api.js'
import { createHash } from 'node:crypto'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { forVaadin } from './vaadin-dom'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
const G = globalThis as Any
const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://127.0.0.1:43999/cns/ceo/home', pretendToBeVisual: true })
G.window = dom.window
for (const k of Object.getOwnPropertyNames(dom.window)) if (!(k in globalThis)) Object.defineProperty(G, k, { configurable: true, get: () => (dom.window as Any)[k] })
G.IS_REACT_ACT_ENVIRONMENT = true
forVaadin(dom)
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
const { DocText } = (await import('../src/entities/document')) as Any
const { clipText } = await import('../src/entities/document/model/clip')
const { RichText } = (await import('@madeleine/foundry/ui/rich-text')) as Any
const { hold, release } = await import('../src/shared/draft')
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
const S = 's-aaaaaa'
// 상황의 문서 (#248): 파일 이름이 상황의 id다
async function held(at: string, answered: () => Promise<Response>) {
  const { SituationsProvider } = (await import('../src/entities/situation')) as Any
  const docs = G.fetch
  G.fetch = (url: string, init: Any) => (url === '/api/situations' ? answered() : docs(url, init))
  const router = createMemoryRouter([{ path: '/cns/:lens/document/:name', element: h(DocumentPage) }], { initialEntries: [at] })
  const ui = render(inside(h(SituationsProvider, null, h(RouterProvider, { router }))))
  await waitFor(() => expect(ui.container.querySelector('#document-title')).toBeTruthy())
  return ui.container as HTMLElement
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
const drawnWith = (c: Any, more: object = {}) => h(DocumentCard, { key: c.id, c, h: 4, screenName: String, goes: false, to: undefined, still: false, head: (x: Any) => h('h3', null, x), ...more })

const drawn = drawnWith

describe('상황의 문서의 제목 (#248)', () => {
  const list = (situations: object[]) => async () => answer(200, { situations, problems: [] })
  const one = { id: S, label: '지어낸 이사', badge: '이사', seen: '0'.repeat(64), held: { links: 0, keywords: 0 } }
  const title = (el: HTMLElement) => el.querySelector('#document-title')!.textContent
  it('상황의 이름으로 선다. 치워 둔 것도. 읽는 중 · 못 읽음 · 없는 상황이면 `문서`만이고 id는 보이지 않는다', async () => {
    const at = `/cns/${S}/document/${S}`
    for (const [name, answered, want] of [
      ['있다', list([one]), '문서 지어낸 이사'],
      ['치웠다', list([{ ...one, away: '2026-12-01' }]), '문서 지어낸 이사'],
      ['없다', list([]), '문서'],
      ['못 읽음', async () => answer(500, { detail: '시험' }), '문서'],
      ['읽는 중', () => new Promise<Response>(() => {}), '문서'],
    ] as const) {
      const el = await held(at, answered)
      await act(async () => {})
      await waitFor(() => expect([name, title(el)]).toEqual([name, want]))
      expect([name, el.textContent!.includes(S), document.title.includes(S)]).toEqual([name, false, false])
      cleanup()
    }
  })
  it('갈무리 보기에서는 상황의 이름이 없다. 보통 문서는 전처럼 파일 이름', async () => {
    const el = await held(`/cns/${S}/document/${S}`, list([one]))
    await waitFor(() => expect(title(el)).toBe('문서 지어낸 이사'))
    await toggleCapture(true)
    expect([el.textContent!.includes('지어낸 이사'), el.textContent!.includes(S)]).toEqual([false, false])
    await toggleCapture(false)
    cleanup()
    expect((await page()).$('#document-title').textContent).toBe('문서 my-context')
  })
})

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

// 같은 약속을 두 상자로: 늦게 받는 Vaadin의 것과, 오는 동안 · 못 받았을 때 서는 브라우저의 것 (11절)
const VAADIN = () => import('@madeleine/ui-vaadin/checkbox')
describe.each([['브라우저', undefined], ['Vaadin', VAADIN]])('카드의 할 일 상자 — %s (docs/spec/spec-document-checkbox.md)', (kind, checkbox) => {
  const drawn = (c: Any, more: object = {}) => drawnWith(c, { checkbox, ...more })
  beforeAll(async () => {
    if (!checkbox) return
    const { container } = render(h(DocText, { text: '- [ ] 하나', checkbox })) // 한 번 받아 두면 뒤의 카드는 처음부터 Vaadin이다
    await waitFor(() => expect(container.querySelector('vaadin-checkbox')).toBeTruthy(), { timeout: 20000 })
    cleanup()
  }, 30000)
  const home = (over: object = {}, source: object = {}) => screen('/cns/ceo/home', drawn(card('a', {}, source), over))
  const boxes = (t: Any) => ([...t.ui.container.querySelectorAll('input[type=checkbox]')] as Any[]).filter((b) => !b.closest('vaadin-checkbox[inert]')) // 보이기만 하는 것은 뺀다
  const ticks = (t: Any) => boxes(t).map((b) => b.checked)
  const press = (t: Any, i: number) => act(async () => void fireEvent.click(boxes(t)[i]))
  const puts = () => calls.filter((c) => c.method === 'PUT')
  const note = (t: Any) => t.$('[data-doc-note]')
  const slow = () => {
    let open = () => {}
    gate = new Promise((r) => (open = r))
    return () => act(async () => (gate = null, open()))
  }
  const long = (n: number) => Array.from({ length: n }, (_, i) => `지어낸 줄 ${i}`).join('\n')
  const TODO = '- [ ] 하나\n- [ ] 둘\n- [x] 셋\n- [ ] 넷\n- [ ] 다섯\n- [ ] 여섯'

  it('누르면 그 줄의 한 글자만 바뀌고 다시 누르면 돌아온다. 이름은 그 줄의 글이다', async () => {
    file = '할 것\n\n- [ ] **굵게** [고리](https://example.com/a)\n- [x] 끝난 것\n1. [ ]'
    const was = file
    const t = await home()
    expect(boxes(t).map((b) => [b.getAttribute('aria-label'), b.checked, /^[\w-]+$/.test(b.id), !!b.closest('vaadin-checkbox')])).toEqual([['굵게 고리', false, true, !!checkbox], ['끝난 것', true, true, !!checkbox], ['빈 할 일', false, true, !!checkbox]]) // id에 글이 실리지 않는다
    boxes(t)[0].focus()
    await press(t, 0)
    expect([file, ticks(t)[0], note(t)]).toEqual([was.replace('- [ ]', '- [x]'), true, null])
    expect(dom.window.document.activeElement).toBe(boxes(t)[0])
    expect(puts()[0].body).toEqual({ text: file, base: printOf(was) })
    await press(t, 0)
    expect([file, puts().length]).toEqual([was, 2])
  })
  it('같은 글의 할 일 셋 가운데 둘째. 긴 글을 끝에서부터 보일 때도, 잘린 코드를 다시 열 때도', async () => {
    const three = '- [ ] 같은 글\n- [ ] 같은 글\n- [ ] 같은 글'
    for (const before of ['', `${long(900)}\n\n`, `\`\`\`\n${long(900)}\n\`\`\`\n`]) {
      file = before + three
      const t = await home({}, { from: 'end' })
      await press(t, 1)
      expect(file).toBe(`${before}- [ ] 같은 글\n- [x] 같은 글\n- [ ] 같은 글`)
      cleanup()
    }
  })
  it('코드 안의 것과 가운데서 잘린 줄은 눌리지 않는다 (DC27)', async () => {
    const cut = `- [ ] 가 ${'글 '.repeat(2500)}\n`
    for (const [text, from] of [
      [`\`\`\`\n\`\`\`js\n${long(900)}\n- [ ] 코드\n`, 'end'],
      ['- 가\n  ```\n  - [ ] 코드\n  ```', undefined],
      [`- [ ] 가 ${'글'.repeat(3000)} - [ ] 나 ${'글'.repeat(3992)}`, 'end'],
      [`- [ ] 가${'글'.repeat(3000)}\u2028- [ ] 나${'글'.repeat(3992)}`, 'end'],
      [`- [ ] 가 ${'글'.repeat(100)}${'x'.repeat(100)}- [ ] 나${'글'.repeat(3993)}`, 'end'],
      [cut, undefined],
    ] as const) {
      file = text
      const t = await home({}, { from })
      expect([text.slice(0, 20), t.$('[data-doc-state]').dataset.docState, boxes(t).length]).toEqual([text.slice(0, 20), 'ready', 0])
      cleanup()
    }
  })
  it('밖에서 바뀌었으면 덮지 않고 새 글과 알림. 기다리며 더 누른 것도 버린다. 초점은 알림에 (DC28)', async () => {
    file = TODO
    const t = await home()
    file = `밖에서 더한 줄\n\n${TODO}`
    const open = slow()
    boxes(t)[0].focus()
    for (const i of [0, 1, 3, 4]) await press(t, i)
    expect(ticks(t)).toEqual([true, true, true, true, true, false])
    await open()
    expect([file, puts().length, ticks(t), t.text().includes('밖에서 더한 줄')]).toEqual([`밖에서 더한 줄\n\n${TODO}`, 1, [false, false, true, false, false, false], true])
    expect([note(t).dataset.docNote, note(t).textContent, dom.window.document.activeElement === note(t)]).toEqual(['changed', '그사이 문서가 바뀌어 새로 읽었다. 아직 바꾸지 않았다', true])
    await press(t, 0)
    expect([file.includes('- [x] 하나'), note(t)]).toEqual([true, null])
  })
  it('409의 글이 보내려던 글과 같으면 알림 없이 저장된 것. 사라졌으면 빈 카드이고 새로 만들지 않는다', async () => {
    file = TODO
    const t = await home()
    file = TODO.replace('- [ ] 하나', '- [x] 하나')
    await press(t, 0)
    expect([ticks(t)[0], note(t), puts().length]).toEqual([true, null, 1])
    await press(t, 1)
    expect(file).toContain('- [x] 둘')
    file = null
    await press(t, 1)
    expect([file, t.$('[data-doc-state]').dataset.docState]).toEqual([null, 'none'])
  })
  it('403 · 500: 모은 것까지 되돌리고 까닭을 말한다. 저절로 다시 보내지 않는다', async () => {
    for (const status of [403, 500]) {
      file = TODO
      fail = { status, body: '{"detail":"지어낸 까닭"}' }
      const t = await home()
      calls = []
      const open = slow()
      await press(t, 0)
      await press(t, 1)
      await open()
      expect([status, ticks(t), note(t).textContent, calls.length]).toEqual([status, [false, false, true, false, false, false], '적지 못했다 — 지어낸 까닭', 1])
      cleanup()
    }
  })
  it('끊기거나 알 수 없는 답이면 다시 읽는다: 적혔으면 적힌 대로, 아니면 되돌리고 까닭을 (DC28)', async () => {
    const real = G.fetch
    for (const [wrote, cut] of [[true, true], [false, true], [true, false]]) {
      file = TODO
      G.fetch = async (url: string, init: Any = {}) => {
        if (init.method !== 'PUT') return real(url, init)
        if (wrote) await real(url, init)
        if (cut) throw new TypeError('끊김')
        return answer(200, '아무 글')
      }
      const t = await home()
      await press(t, 0)
      expect([wrote, cut, ticks(t)[0], file.includes('- [x] 하나'), note(t)?.dataset.docNote]).toEqual([wrote, cut, wrote, wrote, wrote ? undefined : 'failed'])
      cleanup()
    }
    file = TODO
    G.fetch = real
    const t = await home()
    G.fetch = async () => { throw new TypeError('끊김') }
    await press(t, 0)
    expect([t.$('[data-doc-state]').dataset.docState, !!t.button('다시 읽기')]).toEqual(['failed', true])
  })
  it('빠르게 다섯을 누르면 떠 있는 요청은 하나를 넘지 않고 다섯이 모두 남는다. 제자리로 돌아온 것은 보내지 않는다', async () => {
    file = TODO
    const real = G.fetch
    let [live, most] = [0, 0]
    G.fetch = async (url: string, init: Any = {}) => {
      most = Math.max(most, ++live)
      try {
        return await real(url, init)
      } finally {
        live--
      }
    }
    const t = await home()
    let open = slow()
    for (const i of [0, 1, 3, 4, 5]) await press(t, i)
    expect([puts().length, ticks(t).every(Boolean)]).toEqual([1, true])
    await open()
    expect([file, puts().length, most]).toEqual([TODO.replaceAll('[ ]', '[x]'), 2, 1])
    open = slow()
    await press(t, 0)
    await press(t, 1)
    await press(t, 1)
    await open()
    expect([puts().length, file]).toEqual([3, TODO.replaceAll('[ ]', '[x]').replace('- [x] 하나', '- [ ] 하나')])
  })
  it('누르고 바로 떠나도 남은 것까지 보낸다. 돌아온 카드는 다 보낸 뒤를 읽는다. 누른 때의 문서에만 보낸다', async () => {
    file = TODO
    const t = await home()
    const open = slow()
    await press(t, 0)
    await press(t, 1)
    await act(async () => void t.router.navigate('/cns/ceo/document/other'))
    const reads = calls.filter((c) => c.method === 'GET' && c.url.endsWith('my-context')).length
    await act(async () => void t.router.navigate('/cns/ceo/home'))
    expect(calls.filter((c) => c.method === 'GET' && c.url.endsWith('my-context')).length).toBe(reads) // 아직 묻지 않는다
    await open()
    await waitFor(() => expect(ticks(t).slice(0, 2)).toEqual([true, true]))
    expect([puts().map((c) => c.url), file.startsWith('- [x] 하나\n- [x] 둘')]).toEqual([['/api/documents/my-context', '/api/documents/my-context'], true])
  })
  it('쓰다 만 글이 하나라도 파일과 다르면 보내지 않는다: 묵은 것 · 이 탭의 기억 · 누름과 보냄 사이 (DC29)', async () => {
    file = TODO
    const draft = (id: string, text: string, savedAt: string) => L.setItem(DRAFT + id, JSON.stringify({ text, base: null, savedAt }))
    const refused = (t: Any) => [note(t)?.textContent, ticks(t)[1]]
    const REFUSED = ['저장하지 않은 글이 있다. 문서를 열어 먼저 저장하거나 버린다', false]
    const t = await home()
    draft('new', TODO, '2026-12-09T00:00:00.000Z')
    draft('old', '묵은 글', '2026-12-01T00:00:00.000Z')
    const left = JSON.stringify({ ...L })
    await press(t, 1)
    expect([refused(t), puts().length, JSON.stringify({ ...L }) === left]).toEqual([REFUSED, 0, true])
    L.clear()
    for (const [key, value] of [['document:my-context', { text: '기억의 글' }], ['document:my-context:beside', [{ text: TODO }, { text: '옆의 글' }]]] as const) {
      hold(key, value)
      await press(t, 1)
      expect([key, refused(t), puts().length]).toEqual([key, REFUSED, 0])
      release(key)
    }
    const open = slow()
    await press(t, 0)
    await press(t, 1)
    draft('late', '그사이의 글', '2026-12-09T00:00:00.000Z')
    await open()
    expect([refused(t), puts().length, ticks(t)[0], file.startsWith('- [x] 하나\n- [ ] 둘')]).toEqual([REFUSED, 1, true, true])
  })
  it('예시 · 홈을 고치는 중 · 문서의 미리 보기: 상자는 보이고 눌리지 않는다', async () => {
    file = TODO
    const seen = (t: Any) => [boxes(t).length, t.ui.container.querySelectorAll('span.rich-text__check, vaadin-checkbox[inert]').length]
    expect(seen(await home({ sample: true }))).toEqual([0, 2])
    cleanup()
    const t = await home({ still: true })
    expect([seen(t), /할 것 하나/.test(t.text()), /한 것 셋/.test(t.text())]).toEqual([[0, 6], true, true])
    cleanup()
    const p = await page()
    await p.click('미리 보기')
    expect([seen(p), p.$('#document-text').placeholder.endsWith('- [ ] 할 일 하나')]).toEqual([[0, 6], true])
  })
  it('누른 뒤 갈무리 보기를 켜면 모은 것을 버리고 늦은 답도 그리지 않는다 (DC32)', async () => {
    for (const bad of [null, { status: 500, body: '{"detail":"지어낸 까닭"}' }]) {
      file = TODO
      fail = bad
      calls = []
      const t = await home()
      const open = slow()
      await press(t, 0)
      await press(t, 1)
      await toggleCapture(true)
      await open()
      expect([puts().length, boxes(t).length, note(t), /하나|까닭/.test(t.ui.container.innerHTML), file.includes('- [x] 둘')]).toEqual([1, 0, null, false, false])
      await toggleCapture(false)
      cleanup()
    }
  })
  it('떠난 뒤에 켜도 버린다', async () => {
    file = TODO
    const t = await home()
    const open = slow()
    await press(t, 0)
    await press(t, 1)
    await act(async () => void t.router.navigate('/cns/ceo/document/other'))
    await toggleCapture(true)
    await open()
    await toggleCapture(false)
    expect([puts().length, file.includes('- [x] 둘')]).toEqual([1, false])
  })
  it('카드 둘: 하나의 답을 기다리는 동안 다른 것을 눌러도 차례로 모두 남는다. 같은 줄을 둘 다 눌러도 한 번이다', async () => {
    file = TODO
    const t = await screen('/cns/ceo/home', h(Fragment, null, drawn(card('a')), drawn(card('b'))))
    const open = slow()
    for (const i of [0, 7, 6, 9]) await press(t, i)
    expect(puts().length).toBe(1)
    await open()
    const after = TODO.replace('[ ] 하나', '[x] 하나').replace('[ ] 둘', '[x] 둘').replace('[ ] 넷', '[x] 넷')
    expect([file, puts().length, note(t), ticks(t).slice(0, 6), ticks(t).slice(6)]).toEqual([after, 2, null, [true, true, true, true, false, false], [true, true, true, true, false, false]])
  })
  it('카드 둘: 누르고 바로 떠나도 둘 다 남는다. 갈무리 보기를 켜면 기다리던 것은 버린다', async () => {
    for (const capture of [false, true]) {
      file = TODO
      calls = []
      const t = await screen('/cns/ceo/home', h(Fragment, null, drawn(card('a')), drawn(card('b'))))
      const open = slow()
      await press(t, 0)
      await press(t, 7)
      if (capture) await toggleCapture(true)
      else await act(async () => void t.router.navigate('/cns/ceo/document/other'))
      await open()
      expect([capture, puts().length, file.startsWith('- [x] 하나'), file.includes('- [x] 둘')]).toEqual([capture, capture ? 1 : 2, true, !capture])
      if (capture) await toggleCapture(false)
      cleanup()
    }
  })
  it('카드 둘: 밖에서 바뀌었으면 기다리던 것도 옮겨 얹지 않는다', async () => {
    file = TODO
    const t = await screen('/cns/ceo/home', h(Fragment, null, drawn(card('a')), drawn(card('b'))))
    file = `밖에서\n\n${TODO}`
    const open = slow()
    await press(t, 0)
    await press(t, 7)
    await open()
    expect([file, ticks(t).filter(Boolean).length, t.ui.container.querySelectorAll('[data-doc-note=changed]').length]).toEqual([`밖에서\n\n${TODO}`, 2, 2])
  })
  it('흐려지거나 가려진 줄의 상자는 눌리지 않는다', async () => {
    // jsdom에는 자리가 없다 → 카드 100px에 24px 줄 여섯을 지어낸다. 흐리는 띠는 20px
    const proto = dom.window.HTMLElement.prototype
    const spies = [
      vi.spyOn(proto, 'clientHeight', 'get').mockReturnValue(100),
      vi.spyOn(proto, 'offsetHeight', 'get').mockReturnValue(144),
      vi.spyOn(proto, 'getBoundingClientRect').mockImplementation(function (this: Any) {
        const i = [...dom.window.document.querySelectorAll('.doc-body input')].indexOf(this)
        const [top, bottom] = i < 0 ? [0, 100] : [i * 24 - rise, i * 24 - rise + 24]
        return { top, bottom } as Any
      }),
    ]
    let rise = 0
    file = TODO
    const shut = (t: Any) => boxes(t).map((b) => !!b.inert)
    const t = await home()
    expect(shut(t)).toEqual([false, false, false, true, true, true])
    // 글을 누르는 것도 같은 금으로: 가려진 줄의 글 · 다 보이는 상자의 흐려진 다음 줄은 바뀌지 않는다
    await act(async () => void fireEvent.click(labels(t)[4], { detail: 1, clientY: 50 }))
    await act(async () => void fireEvent.click(labels(t)[2], { detail: 1, clientY: 90 }))
    expect(puts().length).toBe(0)
    await act(async () => void fireEvent.click(labels(t)[2], { detail: 1, clientY: 60 }))
    expect(puts().length).toBe(1)
    file = TODO
    cleanup()
    rise = 44
    expect(shut(await home({}, { from: 'end' }))).toEqual([true, true, true, false, false, false])
    spies.forEach((s) => s.mockRestore())
  })
  const labels = (t: Any) => [...t.ui.container.querySelectorAll('label')] as Any[]
  const tap = (el: Any) => act(async () => void fireEvent.click(el, { detail: 1 }))
  it('글을 눌러도 한 번 바뀐다 — 묶인 다음 줄까지. 고리와 긁어 고른 글은 아니고, 하위 할 일은 제 것만', async () => {
    file = '- [ ] 하나 [고리](https://example.com/a)\n  이어지는 줄\n  - [ ] 아래 것\n- [x] 둘'
    const was = file
    const t = await home()
    expect(labels(t).map((l) => [l.textContent, l.querySelectorAll('label, li, input').length])).toEqual([['하나 고리이어지는 줄', 0], ['아래 것', 0], ['둘', 0]])
    await tap(labels(t)[0].querySelector('a'))
    expect(puts().length).toBe(0)
    const picked = dom.window.getSelection()!
    picked.selectAllChildren(labels(t)[0])
    const drag = (el: Any, by: number) => act(async () => (fireEvent.mouseDown(el, { clientX: 10 }), void fireEvent.click(el, { detail: 1, clientX: 10 + by })))
    await drag(labels(t)[0].querySelector('span'), 40)
    expect([puts().length, ticks(t)]).toEqual([0, [false, false, true]])
    await drag(labels(t)[0].querySelector('span'), 1) // 고른 글이 남아 있어도 제자리에서 누르면 바뀐다
    await drag(labels(t)[0].querySelector('span'), 0)
    expect([file, puts().length]).toEqual([was, 2])
    calls = []
    picked.removeAllRanges()
    await tap(labels(t)[0].querySelector('br').parentElement) // 이어지는 줄
    expect([file, puts().length]).toEqual([was.replace('- [ ] 하나', '- [x] 하나'), 1])
    await tap(labels(t)[1].querySelector('span'))
    expect([ticks(t), puts().length]).toEqual([[true, true, true], 2])
    await press(t, 0) // 고리 · 긁기 뒤에도 상자는 한 번에 한 번
    expect([ticks(t), puts().length]).toEqual([[false, true, true], 3])
  })
  it('적지 못하면 상자가 파일의 상태로 돌아온다 — 같은 상자를 다시 눌러도', async () => {
    file = '- [ ] 하나\n- [x] 둘'
    const t = await home()
    fail = { status: 500, body: '{"detail":"지어낸 까닭"}' }
    for (const i of [0, 1, 1]) {
      await press(t, i)
      expect([ticks(t), boxes(t).map((b) => b.closest('vaadin-checkbox')?.checked ?? b.checked)]).toEqual([[false, true], [false, true]])
    }
    fail = null
    L.setItem(`${DRAFT}x`, JSON.stringify({ text: '쓰다 만 글', base: null, savedAt: '2031-01-01T00:00:00.000Z' })) // 받아들이지 않는 누름
    calls = []
    await tap(labels(t)[0])
    expect([puts().length, ticks(t), boxes(t).map((b) => b.closest('vaadin-checkbox')?.checked ?? b.checked), note(t)?.dataset.docNote]).toEqual([0, [false, true], [false, true], 'draft'])
  })
  it('한 줄만 흐려진 두 줄 고리: 보이는 줄을 눌러도 상자가 바뀌지 않는다', async () => {
    // jsdom에는 자리가 없다 → 카드 100px, 상자는 다 보이는 줄(56 ~ 80), 고리는 56 ~ 96의 두 줄
    const proto = dom.window.HTMLElement.prototype
    const spies = [
      vi.spyOn(proto, 'clientHeight', 'get').mockReturnValue(100),
      vi.spyOn(proto, 'offsetHeight', 'get').mockReturnValue(144),
      vi.spyOn(proto, 'getBoundingClientRect').mockImplementation(function (this: Any) {
        return (this.tagName === 'INPUT' ? { top: 56, bottom: 80 } : this.tagName === 'A' ? { top: 56, bottom: 96 } : { top: 0, bottom: 100 }) as Any
      }),
      vi.spyOn(proto, 'getClientRects').mockReturnValue([{ left: 50, right: 200, top: 56, bottom: 76 }, { left: 0, right: 80, top: 76, bottom: 96 }] as Any),
    ]
    file = '- [ ] 앞 [긴 고리](https://example.com/a)'
    const t = await home()
    expect([boxes(t)[0].inert, t.$('label a').inert]).toEqual([false, true])
    const at = (clientX: number, clientY: number) => act(async () => (fireEvent.mouseDown(t.$('label > span'), { clientX, clientY }), void fireEvent.click(t.$('label > span'), { detail: 1, clientX, clientY })))
    await at(100, 60)
    expect([puts().length, ticks(t)]).toEqual([0, [false]])
    await at(20, 60) // 같은 줄의 고리 밖
    expect([puts().length, ticks(t)]).toEqual([1, [true]])
    spies.forEach((s) => s.mockRestore())
  })
  it('켜지 않은 화면(세션 기록)에서는 전처럼 글자다', () => {
    const { container } = render(h(RichText, { text: TODO, links: true }))
    expect([container.querySelectorAll('.rich-text__check, .sr-only, .rich-text__done').length, container.querySelector('li').outerHTML]).toEqual([0, '<li class="rich-text__li"><span>[ ] 하나</span></li>'])
  })
  it('같은 문서의 카드 둘은 함께 바뀐다', async () => {
    file = TODO
    const t = await screen('/cns/ceo/home', h(Fragment, null, drawn(card('a')), drawn(card('b'))))
    await press(t, 0)
    expect([ticks(t)[0], ticks(t)[6]]).toEqual([true, true])
    await press(t, 7)
    expect([file.startsWith('- [x] 하나\n- [x] 둘'), note(t)]).toEqual([true, null])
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
