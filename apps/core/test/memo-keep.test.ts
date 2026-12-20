// 남긴 메모 · 쓰다 만 글 지키기 · 두 탭 · 저장 실패 · 갈무리 보기 (이슈 #170 걸음 1, docs/plan/plan-memo-pruning.md 2 · 11절). 돌리는 길은 home-board.test.ts와 같다. 글은 목업이다
import { JSDOM } from '../../../packages/ligand/node_modules/jsdom/lib/api.js'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const beforeEach: (fn: () => void) => void
declare const afterEach: (fn: () => void) => void
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
declare const expect: (v: unknown) => Any

const G = globalThis as Any
const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://127.0.0.1:43999/cns/memo', pretendToBeVisual: true })
G.window = dom.window
for (const k of Object.getOwnPropertyNames(dom.window)) if (!(k in globalThis)) Object.defineProperty(G, k, { configurable: true, get: () => (dom.window as Any)[k] })
G.IS_REACT_ACT_ENVIRONMENT = true
const { createElement: h } = (await import('../node_modules/react/index.js')) as Any
const { MemoryRouter } = (await import('react-router')) as Any
const { act, cleanup, fireEvent, render } = (await import('../../../packages/ligand/node_modules/@testing-library/react/dist/index.js')) as Any
const { MemoPad } = (await import('../src/widgets/memo-pad')) as Any
const { MEMO_DRAWER } = (await import('../src/widgets/widget-bar')) as Any
const { MockProvider } = (await import('@madeleine/foundry/lib')) as Any
const { PersonaListProvider } = (await import('@madeleine/foundry/persona')) as Any
const { WidgetBarProvider } = (await import('@madeleine/shell')) as Any
dom.window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as Any
const inBar = (body: Any) => h(PersonaListProvider, { value: [{ id: 'ceo', base: '/cns/ceo' }] }, h(WidgetBarProvider, { drawerId: 'd', buttonId: 'b' }, body)) // 서랍의 몸은 셸의 위젯 막대 안에 선다
const { addMemo, allText, draftKey, keptKey, keptPrefix, listMemos, MEMO_LAYOUT_KEY, putBack, removeMemo, saveMemo, WIDGET_MEMO_ID } = await import('../src/entities/memo')
const { newId, withLock } = await import('../src/shared/draft')
const { commitDraft, parseDraft } = await import('../src/shared/draft/draft')
const { CAPTURE_KEY } = await import('../../../packages/foundry/src/shared/lib/capture')

type Opt = { drop?: boolean; full?: boolean }
function store(opt: Opt = {}) {
  const data = new Map<string, string>()
  const s = {
    get length() {
      return data.size
    },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (opt.full) throw Object.assign(new Error('꽉 참'), { name: 'QuotaExceededError' })
      if (!opt.drop) data.set(k, v)
    },
    removeItem: (k: string) => void data.delete(k),
  }
  return Object.assign(() => s, { data })
}
const blocked = () => {
  throw Object.assign(new Error('막힘'), { name: 'SecurityError' })
}
const kept = (r: Any) => {
  expect(r.ok).toBe(true)
  return r.memo
}

describe('남긴 메모의 저장', () => {
  it('메모마다 열쇠 하나 · 사람마다 따로 · 배치와 다른 열쇠', () => {
    const a = store()
    const one = kept(addMemo('ceo', '목업 하나', false, a))
    kept(addMemo('ceo', '목업 둘', false, a))
    kept(addMemo(WIDGET_MEMO_ID, '공통', false, a))
    expect([listMemos('ceo', a).length, listMemos('parent', a).length, listMemos(WIDGET_MEMO_ID, a).length]).toEqual([2, 0, 1])
    expect(keptKey(one)).toBe(`madeleine.memo.kept.ceo.${one.id}`)
    expect(Object.keys(one)).toEqual(['id', 'persona', 'text', 'createdAt', 'updatedAt'])
    expect(MEMO_LAYOUT_KEY).toBe('madeleine.memo.layout')
    expect([...a.data.keys()].some((k) => k === MEMO_LAYOUT_KEY || k.startsWith(draftKey('')))).toBe(false)
  })
  it('쓰고 다시 읽어 같을 때만 남은 것 — 막힘 · 꽉 참 · 썼는데 없음', () => {
    expect(addMemo('ceo', '글', false, blocked)).toEqual({ ok: false, why: 'blocked' })
    expect(addMemo('ceo', '글', false, store({ full: true }))).toEqual({ ok: false, why: 'full' })
    expect(addMemo('ceo', '글', false, store({ drop: true }))).toEqual({ ok: false, why: 'lost' })
    expect(listMemos('ceo', blocked)).toEqual([])
  })
  it('고치면 id · 만든 때는 그대로, 다른 탭이 먼저 고쳤거나 지웠으면 새 줄로', () => {
    const a = store()
    const was = kept(addMemo('ceo', '처음', false, a))
    const one = kept(saveMemo(was, '첫 탭', a))
    expect([one.id, one.createdAt, one.text]).toEqual([was.id, was.createdAt, '첫 탭'])
    const two = saveMemo(was, '둘째 탭', a) as Any // 둘째 탭은 처음 글을 보고 있었다
    expect([two.split, two.memo.otherTab, two.memo.id === was.id]).toEqual([true, true, false])
    expect(listMemos('ceo', a).map((m) => m.text).sort()).toEqual(['둘째 탭', '첫 탭'])
    expect(removeMemo(was, a)).toBe('changed')
    expect(removeMemo(one, a)).toBe('removed')
    expect((saveMemo(one, '지운 뒤에 고침', a) as Any).split).toBe(true)
    expect((putBack(one, a) as Any).memo).toEqual(one)
    expect(listMemos('ceo', a).length).toBe(3)
  })
  it('되돌리기도 견준다 — 다른 탭이 되살려 고친 글을 덮지 않는다. 이미 없는 것은 없다고 한다', () => {
    const a = store()
    const was = kept(addMemo('ceo', '처음', false, a))
    expect([removeMemo(was, a), removeMemo(was, a), removeMemo(was, blocked)]).toEqual(['removed', 'gone', 'blocked'])
    kept(saveMemo(kept(putBack(was, a)), '되살려 고친 글', a))
    const again = putBack(was, a) as Any
    expect([again.split, again.memo.id === was.id]).toEqual([true, false])
    expect(listMemos('ceo', a).map((m) => m.text).sort()).toEqual(['되살려 고친 글', '처음'])
  })
  it('모두 복사는 만든 차례대로 — 고친 차례가 아니다', () => {
    const m = (text: string, createdAt: string, updatedAt: string) => ({ id: text, persona: 'ceo', text, createdAt, updatedAt })
    expect(allText([m('나', '2026-12-02', '2026-12-02'), m('가', '2026-12-01', '2026-12-09')])).toBe('가\n\n---\n\n나')
  })
  it('읽히지 않는 값은 보이지 않을 뿐 지우지 않는다', () => {
    const a = store()
    a.data.set(`${keptPrefix('ceo')}x`, '{깨짐')
    expect([listMemos('ceo', a).length, a.data.size]).toEqual([0, 1])
  })
})

describe('쓰다 만 글의 쓰기', () => {
  it('내가 본 것 위에만 쓴다. 덮은 것의 이름을 적는다', () => {
    const a = store()
    const one = commitDraft('k', '가', null, a) as Any
    const two = commitDraft('k', '가나', one.raw, a) as Any
    expect(parseDraft(two.raw)!.over).toBe(parseDraft(one.raw)!.rev)
    expect(commitDraft('k', '다른 탭', one.raw, a)).toBe('other')
    expect(a.data.get('k')).toBe(two.raw)
    expect(commitDraft('k', '가', null, blocked)).toEqual({ raw: expect.any(String), why: 'blocked' })
  })
  it('Web Locks가 없어도 · 던져도 한 번만 한다', async () => {
    let n = 0
    expect(await withLock('k', () => ++n)).toBe(1)
    expect(n).toBe(1)
  })
  it('이름은 UUID 꼴 — randomUUID가 없는 주소에서도', () => {
    const real = crypto.randomUUID
    Object.defineProperty(crypto, 'randomUUID', { configurable: true, value: undefined })
    try {
      expect(newId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    } finally {
      Object.defineProperty(crypto, 'randomUUID', { configurable: true, value: real })
    }
  })
})

describe('입력부', () => {
  const L = dom.window.localStorage
  const at = (persona = 'ceo', props: object = {}) => render(h(MemoryRouter, null, h(MemoPad, { key: persona, persona, id: 'f', labelledBy: 't', ...props })))
  const field = (): Any => document.getElementById('f')
  const type = (v: string) => fireEvent.change(field(), { target: { value: v } })
  const press = (ui: Any, name: string) => fireEvent.click(ui.getAllByRole('button', { name })[0])
  const texts = (persona = 'ceo') => listMemos(persona).map((m) => m.text).sort()
  const another = (key: string, value: string | null) => {
    // 다른 탭이 쓴 것처럼
    const old = L.getItem(key)
    if (value === null) L.removeItem(key)
    else L.setItem(key, value)
    act(() => void dom.window.dispatchEvent(new dom.window.StorageEvent('storage', { key, oldValue: old, newValue: value })))
  }
  beforeEach(() => {
    L.clear()
    dom.window.sessionStorage.clear()
  })
  afterEach(() => {
    cleanup()
    Object.defineProperty(dom.window, 'localStorage', { configurable: true, get: () => L })
  })

  it('남기면 한 줄이 되고 칸이 빈다. 빈칸뿐이면 남기지 않는다. 다시 열어도 있고 다른 사람에게는 없다', () => {
    let ui = at()
    type('  \n ')
    press(ui, '남기기')
    expect(texts()).toEqual([])
    for (const t of ['첫 글', '둘째 글']) {
      type(t)
      press(ui, '남기기')
      expect(field().value).toBe('')
    }
    expect([texts(), L.getItem(draftKey('ceo'))]).toEqual([['둘째 글', '첫 글'], null])
    cleanup()
    ui = at()
    expect(ui.container.querySelectorAll('.memo-row').length).toBe(2)
    cleanup()
    expect(at('parent').container.querySelectorAll('.memo-row').length).toBe(0)
  })
  it('전부터 있던 쓰다 만 글이 그대로 칸에 있다 (옛 꼴)', () => {
    L.setItem(draftKey('ceo'), JSON.stringify({ text: '쓰다 만 것', savedAt: '2026-12-01T00:00:00.000Z' }))
    at()
    expect(field().value).toBe('쓰다 만 것')
  })
  it('저장이 막히면 칸을 비우지 않고 까닭을 말한다. 화면을 옮겨도 글이 남는다', () => {
    Object.defineProperty(dom.window, 'localStorage', { configurable: true, get: blocked })
    const ui = at('blocked-one')
    type('잃으면 안 되는 글')
    press(ui, '남기기')
    expect(field().value).toBe('잃으면 안 되는 글')
    expect(ui.getByRole('alert').textContent).toContain('남기지 못했다 — 이 브라우저가 저장을 막았다')
    cleanup()
    const again = at('blocked-one')
    expect(field().value).toBe('잃으면 안 되는 글')
    press(again, '비우기')
  })
  // 저장을 막았다 푼다 — 있던 열쇠(old)와 새 열쇠(fresh)를 따로
  const proto = dom.window.Storage.prototype
  const write = proto.setItem
  const choke = (stuck: (has: boolean, key: string) => boolean) =>
    void (proto.setItem = function (this: Any, k: string, v: string) {
      if (stuck(this.getItem(k) !== null, k)) throw Object.assign(new Error('꽉 참'), { name: 'QuotaExceededError' })
      return write.call(this, k, v)
    })
  const hide = () => act(() => void dom.window.dispatchEvent(new dom.window.Event('pagehide')))
  const leaving = () => !dom.window.dispatchEvent(new dom.window.Event('beforeunload', { cancelable: true }))
  const theirs = JSON.stringify({ text: '다른 탭의 글', savedAt: '1', rev: 'b' })
  const drafted = (who = 'ceo') => parseDraft(L.getItem(draftKey(who)))?.text ?? null
  afterEach(() => void (proto.setItem = write))

  it('저장 실패 뒤 떠난 사이 다른 탭이 썼으면, 돌아와도 덮지 않고 새 줄로', () => {
    at()
    type('내 글')
    choke(() => true)
    hide()
    cleanup()
    expect(leaving()).toBe(true) // 화면이 내려가 있어도 묻는다
    proto.setItem = write
    L.setItem(draftKey('ceo'), theirs)
    at()
    expect(field().value).toBe('내 글')
    hide()
    expect([drafted(), texts(), leaving()]).toEqual(['다른 탭의 글', ['내 글'], false])
  })
  it('따로 남기지도 못한 채 떠났다 돌아와도 남의 글을 본 것으로 치지 않는다', () => {
    at()
    type('내 글')
    L.setItem(draftKey('ceo'), theirs)
    choke((has) => !has) // 새 열쇠만 막힘: 있던 자리를 덮는 길은 열려 있다
    hide()
    cleanup()
    at()
    hide()
    expect([drafted(), texts(), field().value]).toEqual(['다른 탭의 글', [], '내 글'])
    proto.setItem = write
    type('내 글 더')
    hide()
    expect([drafted(), texts()]).toEqual(['다른 탭의 글', ['내 글 더']])
  })
  it('갈라진 글은 저장 실패 뒤 돌아와도 갈라진 채다 — 남의 글이 사라져도 그 자리를 차지하지 않는다', () => {
    at()
    type('내 글')
    L.setItem(draftKey('ceo'), theirs)
    hide()
    type('내 글 더')
    choke(() => true)
    hide()
    cleanup()
    proto.setItem = write
    L.removeItem(draftKey('ceo'))
    at()
    hide()
    expect([drafted(), texts().includes('내 글 더')]).toEqual([null, true])
  })
  it('얼려 둔 화면이 돌아왔을 때: 다른 문서에서 남긴 글이면 칸을 비우고, 그냥 사라졌으면 둔다', () => {
    const back = () => act(() => void dom.window.dispatchEvent(new dom.window.Event('pageshow')))
    at()
    type('한 생각')
    hide()
    L.removeItem(draftKey('ceo'))
    back()
    expect(field().value).toBe('한 생각')
    addMemo('ceo', '한 생각')
    back()
    expect([field().value, texts()]).toEqual(['', ['한 생각']])
  })
  it('두 탭이 같은 메모를 지우고 되돌려도 되살려 고친 글이 남는다', () => {
    const memo = kept(addMemo('ceo', '처음'))
    const ui = at()
    fireEvent.click(ui.container.querySelector('.memo-row__open'))
    press(ui, '지우기')
    another(keptKey(memo), JSON.stringify({ ...memo, text: '되살려 고친 글' }))
    press(ui, '되돌리기')
    expect(texts()).toEqual(['되살려 고친 글', '처음'])
    expect(ui.container.textContent).toContain('새 줄로 되돌렸다')
  })
  it('고치던 메모의 원본이 다른 탭에서 지워져도 줄로 남고, 저장하면 새 줄이 된다', async () => {
    const one = kept(addMemo('ceo', '원본 하나'))
    kept(addMemo('ceo', '원본 둘'))
    const ui = at()
    const open = (t: string) => fireEvent.click([...ui.container.querySelectorAll('.memo-row__open')].find((e: Any) => e.textContent.includes(t)))
    open('원본 하나')
    fireEvent.change(document.getElementById('f-edit'), { target: { value: '고치던 하나' } })
    open('원본 둘')
    another(keptKey(one), null)
    expect(ui.container.querySelector('.memo-row').textContent).toContain('원본은 다른 탭에서 지움')
    open('고치던 하나')
    expect((document.getElementById('f-edit') as Any).value).toBe('고치던 하나')
    await act(async () => press(ui, '저장'))
    expect(texts()).toEqual(['고치던 하나', '원본 둘'])
  })
  it('고치는 글이 저장되지 않으면 말하고, 화면을 옮겨도 지킨다. 되돌리기도 그 실패를 말한다', () => {
    addMemo('ceo', '원본')
    let ui = at()
    const edit = (): Any => document.getElementById('f-edit')
    fireEvent.click(ui.container.querySelector('.memo-row__open'))
    choke((_, k) => k.includes('memo.edit'))
    fireEvent.change(edit(), { target: { value: '고친 글' } })
    expect([ui.container.textContent.includes('고친 글이 아직 남지 않는다'), leaving()]).toEqual([true, true])
    cleanup()
    ui = at()
    expect([edit().value, ui.container.textContent.includes('고친 글이 아직 남지 않는다')]).toEqual(['고친 글', true])
    press(ui, '지우기')
    expect(leaving()).toBe(false)
    press(ui, '되돌리기')
    expect([texts(), edit().value, ui.container.querySelector('.memo-pad__line [role=status]').textContent.includes('되돌렸다. 고친 글이 아직 남지 않는다')]).toEqual([['원본'], '고친 글', true])
    fireEvent.change(edit(), { target: { value: '원본' } })
    expect(leaving()).toBe(false)
  })
  it('다른 탭이 먼저 고친 쓰다 만 글을 덮지 않고 내 글을 새 줄로 — 이어 치면 그 줄이 자란다', () => {
    const ui = at()
    type('이 탭의 글')
    another(draftKey('ceo'), JSON.stringify({ text: '다른 탭의 글', savedAt: '2026-12-19T00:00:00.000Z', rev: 'b' }))
    act(() => void dom.window.dispatchEvent(new dom.window.Event('pagehide')))
    expect([field().value, texts(), parseDraft(L.getItem(draftKey('ceo')))!.text]).toEqual(['이 탭의 글', ['이 탭의 글'], '다른 탭의 글'])
    expect(ui.container.querySelector('.memo-row').textContent).toContain('다른 탭에서 고친 글')
    type('이 탭의 글 더')
    press(ui, '남기기')
    expect([field().value, texts(), parseDraft(L.getItem(draftKey('ceo')))!.text]).toEqual(['', ['이 탭의 글 더'], '다른 탭의 글'])
  })
  it('치지 않은 탭은 다른 탭의 글을 따라가고, 내 글을 못 보고 덮은 글이면 내 글을 새 줄로', () => {
    at()
    another(draftKey('ceo'), JSON.stringify({ text: '가', savedAt: '1', rev: 'a1' }))
    expect(field().value).toBe('가')
    type('가나')
    act(() => void dom.window.dispatchEvent(new dom.window.Event('pagehide')))
    const mine = parseDraft(L.getItem(draftKey('ceo')))!
    expect(mine.over).toBe('a1')
    another(draftKey('ceo'), JSON.stringify({ text: '가다', savedAt: '2', rev: 'b2', over: 'a1' }))
    expect([texts(), parseDraft(L.getItem(draftKey('ceo')))!.text]).toEqual([['가나'], '가다'])
  })
  it('열어 고치기 · 지우기 · 되돌리기. 고치던 글은 다시 열어도 남는다', async () => {
    addMemo('ceo', '처음 글')
    let ui = at()
    const open = () => fireEvent.click(ui.container.querySelector('.memo-row__open'))
    open()
    const edit = (): Any => document.getElementById('f-edit')
    expect(document.activeElement).toBe(edit())
    fireEvent.change(edit(), { target: { value: '고친 글' } })
    cleanup()
    ui = at()
    expect(edit().value).toBe('고친 글')
    await act(async () => press(ui, '저장'))
    expect([texts(), edit(), dom.window.sessionStorage.length]).toEqual([['고친 글'], null, 0])
    open()
    press(ui, '지우기')
    expect([texts(), document.activeElement!.textContent]).toEqual([[], '되돌리기'])
    press(ui, '되돌리기')
    expect([texts(), document.activeElement!.className]).toEqual([['고친 글'], 'memo-row__open'])
  })
  it('한글 조합 중에 남기기를 누르면 조합을 끝낸 글이 한 번 남는다', async () => {
    const ui = at()
    field().focus()
    fireEvent.compositionStart(field())
    type('마지')
    field().addEventListener('blur', () => {
      type('마지막')
      fireEvent.compositionEnd(field())
    }, { once: true })
    await act(async () => {
      press(ui, '남기기')
      await new Promise((r) => setTimeout(r, 150)) // 입력기가 끝내지 않으면 100ms 뒤에 초점을 뺀다
    })
    expect([texts(), field().value]).toEqual([['마지막'], ''])
  })
  it('조합 중의 ⌘+Enter: 입력기가 스스로 끝내면 초점을 빼지 않는다 — 빼면 맥에서 끝 글자가 두 번 들어간다', async () => {
    at()
    field().focus()
    fireEvent.compositionStart(field())
    type('안녕')
    let out = 0
    field().addEventListener('blur', () => out++)
    fireEvent.keyDown(field(), { key: 'Process', code: 'Enter', metaKey: true, isComposing: true, keyCode: 229 })
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10))
      if (out) type('안녕녕') // 초점을 잃으며 확정한 글자를 입력기가 또 넣는다
      fireEvent.compositionEnd(field())
      await new Promise((r) => setTimeout(r, 150))
    })
    expect([texts(), field().value, out, document.activeElement === field()]).toEqual([['안녕'], '', 0, true])
  })
  it('⌘/Ctrl+Enter = 남기기. 한 번 누르면 한 번만, 조합 중에 눌러도 끝난 글로', async () => {
    at()
    const key = (o: object) => fireEvent.keyDown(field(), { key: 'Enter', code: 'Enter', metaKey: true, ...o })
    const later = () => act(async () => void (await new Promise((r) => setTimeout(r, 300))))
    type('가')
    key({ metaKey: false })
    expect(texts()).toEqual([])
    key({ metaKey: false, ctrlKey: true })
    expect([texts(), field().value]).toEqual([['가'], ''])
    await later()
    // Chrome: 조합 중에 키가 오고, 조합이 끝난 뒤 같은 키가 한 번 더 온다
    field().focus()
    fireEvent.compositionStart(field())
    type('나')
    field().addEventListener('blur', () => {
      type('나다')
      fireEvent.compositionEnd(field())
    }, { once: true })
    key({ isComposing: true, keyCode: 229, key: 'Process' })
    key({})
    await later()
    expect([texts(), field().value, document.activeElement === field()]).toEqual([['가', '나다'], '', true])
    // Safari: 조합 끝이 먼저, 그다음 229
    fireEvent.compositionStart(field())
    type('라')
    fireEvent.compositionEnd(field())
    key({ keyCode: 229 })
    key({ repeat: true })
    await later()
    expect([texts(), field().value]).toEqual([['가', '나다', '라'], ''])
  })
  it('홈은 최근 몇 줄만, 개수는 모두', () => {
    for (let i = 0; i < 5; i++) addMemo('ceo', `글 ${i}`)
    const ui = at('ceo', { recent: { rows: 3, all: '/cns/memo' } })
    expect([ui.container.querySelectorAll('.memo-row').length, ui.container.querySelector('.memo-pad__head b').textContent]).toEqual([3, '남긴 메모 5'])
  })
  it('갈무리 보기에서는 글 · 목록 · 개수가 없다 (공통 메모 서랍)', () => {
    addMemo(WIDGET_MEMO_ID, '비밀 목업')
    const { container } = render(h(MockProvider, null, h(MemoryRouter, null, inBar(MEMO_DRAWER.body))))
    expect([container.textContent.includes('비밀 목업'), container.textContent.includes('남긴 메모 1')]).toEqual([true, true])
    another(CAPTURE_KEY, '{"v":1,"seed":5}')
    const text = container.textContent
    expect([text.includes('비밀 목업'), text.includes('남긴 메모'), text.includes('— 메모')]).toEqual([false, false, true])
  })
})
