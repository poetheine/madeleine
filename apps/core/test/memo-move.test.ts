// 남긴 메모를 표로 옮기기 (이슈 #170, docs/plan/plan-memo-cue.md 5 · 9절, docs/security/security-memos.md M10 ~ M13 · M21 ~ M23). 글은 지어낸 것이다.
// 화면의 요청을 진짜 길(apps/core-api/src/parts/memos.ts)과 메모리의 내장 DB에 물린다. 브라우저 둘 = 저장소 둘을 바꿔 끼운다
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { JSDOM } from '../../../packages/ligand/node_modules/jsdom/lib/api.js'
import memoPart from '../../core-api/src/parts/memos'
import { LABS, openLab, TAGS, type LabDb } from './db-lab'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>, ms?: number) => void
declare const beforeEach: (fn: () => unknown) => void
declare const afterEach: (fn: () => unknown) => void
declare const beforeAll: (fn: () => unknown, ms?: number) => void
declare const afterAll: (fn: () => unknown) => void
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any
declare const expect: (v: unknown) => Any

const G = globalThis as Any
const realFetch = G.fetch
const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://127.0.0.1:43999/cns/memo', pretendToBeVisual: true })
G.window = dom.window
for (const k of Object.getOwnPropertyNames(dom.window)) if (!(k in globalThis)) Object.defineProperty(G, k, { configurable: true, get: () => (dom.window as Any)[k] })
G.IS_REACT_ACT_ENVIRONMENT = true
G.__MADELEINE_SITE__ = 'author' // 쓰는 사이트의 화면
const { createElement: h } = (await import('../node_modules/react/index.js')) as Any
const { MemoryRouter } = (await import('react-router')) as Any
const { act, cleanup, fireEvent, render } = (await import('../../../packages/ligand/node_modules/@testing-library/react/dist/index.js')) as Any
const { MemoPad } = (await import('../src/widgets/memo-pad')) as Any
const { titleOf } = await import('../src/widgets/memo-pad/lib/text')
const { MEMO_DRAWER } = (await import('../src/widgets/widget-bar')) as Any
const { MockProvider } = (await import('@madeleine/foundry/lib')) as Any
const { PersonaListProvider } = (await import('@madeleine/foundry/persona')) as Any
const { WidgetBarProvider } = (await import('@madeleine/shell')) as Any
dom.window.matchMedia ??= (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as Any
const inBar = (body: Any) => h(PersonaListProvider, { value: [{ id: 'ceo', base: '/cns/ceo' }] }, h(WidgetBarProvider, { drawerId: 'd', buttonId: 'b' }, body)) // 서랍의 몸은 셸의 위젯 막대 안에 선다
const { addMemo, isMoved, keptKey, listMemos, WIDGET_MEMO_ID } = await import('../src/entities/memo')
const { printOf } = await import('../src/entities/memo/model/kept')
const { CAPTURE_KEY } = await import('../../../packages/foundry/src/shared/lib/capture')

// ── 브라우저 ── 저장소만 갈아 끼운다
type Store = { data: Map<string, string>; room: number } & Storage
function browser(room = Infinity): Store {
  const data = new Map<string, string>()
  const used = () => [...data].reduce((n, [k, v]) => n + k.length + v.length, 0)
  const s: Any = {
    data,
    room,
    get length() {
      return data.size
    },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (used() - (data.has(k) ? k.length + data.get(k)!.length : 0) + k.length + v.length > s.room) throw Object.assign(new Error('꽉 참'), { name: 'QuotaExceededError' })
      data.set(k, v)
    },
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
  }
  return s
}
let now: Store
const use = (s: Store) => Object.defineProperty(dom.window, 'localStorage', { configurable: true, get: () => (now = s) })

// ── API ──
let db: LabDb
let app: Any
let up = true // API가 켜져 있나
let asked: string[] = []
let answer: ((path: string, init: Any) => Any) | null = null // 지어낸 답. null을 돌려주면 진짜 길로
beforeAll(async () => {
  db = await openLab(LABS[0], 'memo_move')
  await db.apply(TAGS)
  const part = memoPart.open(db.owner.db, { id: 'author', pressed: () => null })
  app = new Hono().basePath('/api')
  part.mount({ get: app.get.bind(app), put: app.put.bind(app), post: app.post.bind(app), patch: app.patch.bind(app) } as Any)
}, 60_000)
afterAll(async () => {
  G.fetch = realFetch
  await db.drop()
})
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
beforeEach(async () => {
  await db.owner.sql.unsafe('truncate portal.memos restart identity')
  ;[up, asked, answer] = [true, [], null]
  use(browser())
  dom.window.sessionStorage.clear()
  G.fetch = async (path: string, init: Any = {}) => {
    asked.push(`${init.method ?? 'GET'} ${path.split('?')[0].replace(/[0-9a-f-]{36}/, '<uid>')}`)
    if (!up) throw new TypeError('닿지 않음')
    const made = answer?.(path, init)
    if (made) return made
    const { signal: _, ...rest } = init
    const res = await app.request(path, rest)
    if (init.signal?.aborted) throw new Error('끊김')
    return res
  }
})
afterEach(() => cleanup())

const until = async (ok: () => unknown) => {
  for (let i = 0; i < 200; i++) {
    if (await ok()) return
    await act(() => new Promise((r) => setTimeout(r, 5)))
  }
  throw new Error('기다려도 되지 않았다')
}
const rows = async () => [...(await db.owner.sql`select uid, persona, text, rev, deleted_at is not null as gone from portal.memos order by id`)] as Any[]
const at = (persona = 'ceo', props: object = {}) => render(h(MockProvider, null, h(MemoryRouter, null, h(MemoPad, { key: persona, persona, id: 'f', labelledBy: 't', ...props }))))
const field = (id = 'f'): Any => document.getElementById(id)
const type = (v: string, id = 'f') => fireEvent.change(field(id), { target: { value: v } })
const press = (ui: Any, name: string) => fireEvent.click(ui.getAllByRole('button', { name })[0])
const keep = (ui: Any, text: string) => {
  type(text)
  press(ui, '남기기')
}
const head = (ui: Any) => ui.container.querySelector('.memo-pad__head').textContent
const texts = (persona = 'ceo') => listMemos(persona).map((m) => m.text).sort()
const back = () => act(() => void dom.window.dispatchEvent(new dom.window.Event('focus')))
const open = (ui: Any, t: string) => fireEvent.click([...ui.container.querySelectorAll('.memo-row__open')].find((e: Any) => e.textContent.includes(t)))
const edit = async (ui: Any, from: string, to: string) => {
  open(ui, from)
  type(to, 'f-edit')
  await act(async () => press(ui, '저장'))
}
const calm = async (ui: Any) => until(() => ui.container.querySelector('.memo-pad__head')?.dataset.reach === 'ok' && !head(ui).includes('안 옮김'))
const marks = () => [...now.data.keys()].filter((k) => k.startsWith('madeleine.memo.gone.')).length

describe('옮기기', () => {
  it('API를 끈 채 두 건 → 켜고 돌아오면 정확히 두 줄. 그동안 글은 목록에 있다', async () => {
    up = false
    const ui = at()
    keep(ui, '첫 글')
    keep(ui, '둘째 글')
    await until(() => head(ui).includes('아직 안 옮김 2 · 저장하는 프로그램에 닿지 않는다'))
    expect([texts(), await rows()]).toEqual([['둘째 글', '첫 글'], []])
    up = true
    back()
    await calm(ui)
    const n = asked.length
    back()
    back()
    await until(() => asked.length > n + 1)
    expect((await rows()).map((r) => [r.text, r.persona, r.rev])).toEqual([['첫 글', 'ceo', 1], ['둘째 글', 'ceo', 1]])
    expect(listMemos('ceo').every(isMoved)).toBe(true)
  })

  it('브라우저에 전부터 있던 메모도 저절로 옮긴다 — 지금 보이지 않는 사람의 것과 공통 메모까지', async () => {
    addMemo('ceo', '옛 메모')
    addMemo('parent', '부모의 옛 메모')
    addMemo(WIDGET_MEMO_ID, '공통 옛 메모')
    const ui = at()
    await calm(ui)
    expect((await rows()).map((r) => [r.persona, r.text]).sort()).toEqual([['ceo', '옛 메모'], ['parent', '부모의 옛 메모'], [null, '공통 옛 메모']].sort())
  })

  it('답을 받기 전에 끊기면 다시 보내도 한 줄이고 rev가 늘지 않는다. 그사이 고친 글도 갈라지지 않는다', async () => {
    let cut = 1
    const lose = async (path: string, init: Any) => {
      up = false
      await app.request(path, { ...init, signal: undefined })
      throw new TypeError('끊김')
    }
    answer = (path, init) => (init.method === 'PUT' && cut-- > 0 ? lose(path, init) : null)
    const ui = at()
    keep(ui, '처음')
    await until(() => head(ui).includes('안 옮김 1 · 저장하는 프로그램에 닿지 않는다'))
    up = true
    back()
    await calm(ui)
    expect((await rows()).map((r) => [r.text, r.rev])).toEqual([['처음', 1]])
    cut = 1
    keep(ui, '둘째')
    await until(async () => (await rows()).length === 2)
    await until(() => head(ui).includes('닿지 않는다'))
    up = false
    await edit(ui, '둘째', '둘째 고침')
    up = true
    back()
    await calm(ui)
    expect((await rows()).map((r) => [r.text, r.rev])).toEqual([['처음', 1], ['둘째 고침', 2]])
  })

  it('두 브라우저에서 같은 메모를 고치면 두 글이 모두 남고, 두 브라우저에 같은 목록이 선다', async () => {
    const [A, B] = [browser(), browser()]
    use(A)
    let ui = at()
    keep(ui, '처음')
    await calm(ui)
    cleanup()
    use(B)
    ui = at()
    await until(() => texts().includes('처음')) // 다른 브라우저의 메모가 보인다
    up = false
    await edit(ui, '처음', 'B의 고침')
    cleanup()
    up = true
    use(A)
    ui = at()
    await calm(ui)
    await edit(ui, '처음', 'A의 고침')
    await calm(ui)
    cleanup()
    use(B)
    ui = at()
    await until(() => texts().length === 2)
    await calm(ui)
    expect([texts(), (await rows()).map((r) => r.text).sort()]).toEqual([['A의 고침', 'B의 고침'], ['A의 고침', 'B의 고침']])
    expect([ui.container.textContent.includes('새 줄로 남겼다'), [...ui.container.querySelectorAll('.memo-row')].find((r: Any) => r.textContent.includes('B의 고침')).textContent.includes('다른 곳에서 먼저 바뀐 글')]).toEqual([true, true])
    cleanup()
    use(A)
    ui = at()
    await until(() => texts().length === 2)
    expect(texts()).toEqual(['A의 고침', 'B의 고침'])
  })

  it('API를 끈 채 지운 메모는 켜도 되살아나지 않는다. 지웠다는 표시에는 글이 없다 (M11)', async () => {
    const ui = at()
    keep(ui, '지울 비밀 목업')
    await calm(ui)
    up = false
    open(ui, '지울 비밀 목업')
    type('지울 비밀 목업을 고치던 글', 'f-edit')
    press(ui, '지우기')
    expect([texts(), marks()]).toEqual([[], 1])
    const left = [now.data, new Map(Object.entries({ ...dom.window.sessionStorage }))].flatMap((m) => [...m].flat()).join('\n')
    expect(left.includes('비밀 목업')).toBe(false)
    expect(Object.keys(JSON.parse([...now.data].find(([k]) => k.includes('memo.gone'))![1])).sort()).toEqual(['at', 'persona', 'rev'])
    cleanup() // 새로 고침
    up = true
    const again = at()
    await calm(again)
    expect([texts(), marks(), (await rows()).map((r) => r.gone)]).toEqual([[], 0, [true]])
  })

  it('보내거나 읽는 사이에 고친 글은 남고, 이어서 옮긴다', async () => {
    const ui = at()
    keep(ui, '처음')
    await calm(ui)
    for (const [method, from, to] of [['PUT', '둘째', '보내는 사이에 고침'], ['GET', '보내는 사이에 고침', '읽는 사이에 고침']]) {
      let go = (): void => undefined
      const gate = new Promise<void>((ok) => (go = ok))
      let held = false
      answer = (path, init) => {
        if ((init.method ?? 'GET') !== method || held) return null
        held = true
        const { signal: _, ...rest } = init
        const res = app.request(path, rest)
        return gate.then(() => res)
      }
      if (method === 'PUT') keep(ui, from)
      else back()
      await until(() => held)
      await edit(ui, from, to)
      go()
      await calm(ui)
      expect([texts(), (await rows()).map((r) => r.text).sort()]).toEqual([['처음', to].sort(), ['처음', to].sort()])
    }
  })

  it('지운 것을 되돌리면 표에서도 되살아난다 — 옮긴 뒤에도, 닿지 않는 동안에도', async () => {
    const ui = at()
    keep(ui, '되돌릴 글')
    await calm(ui)
    const [{ uid }] = await rows()
    open(ui, '되돌릴 글')
    press(ui, '지우기')
    await until(async () => (await rows())[0].gone)
    press(ui, '되돌리기')
    await until(async () => !(await rows())[0].gone)
    await calm(ui)
    up = false
    open(ui, '되돌릴 글')
    press(ui, '지우기')
    press(ui, '되돌리기')
    up = true
    back()
    await calm(ui)
    expect([(await rows()).map((r) => [r.uid, r.text, r.gone, r.rev]), texts(), marks()]).toEqual([[[uid, '되돌릴 글', false, 3]], ['되돌릴 글'], 0])
  })

  it('답을 기다리는 사이에 지운 메모는 어느 답이 와도 브라우저에 다시 쓰이지 않고, 표에서도 휴지통으로 간다', async () => {
    const ui = at()
    const hold = (hit: (path: string, init: Any) => boolean, made?: () => Any) => {
      let go = (): void => undefined
      const gate = new Promise<void>((ok) => (go = ok))
      const h = { held: false, go }
      answer = (path, init) => {
        if (h.held || !hit(path, init)) return null
        h.held = true
        const { signal: _, ...rest } = init
        const res = made ? made() : app.request(path, rest)
        return gate.then(() => res)
      }
      return h
    }
    const drop = (t: string) => {
      open(ui, t)
      press(ui, '지우기')
    }
    const put = (_: string, init: Any) => init.method === 'PUT'
    for (const [t, made] of [['넣는 사이', undefined], ['거절되는 사이', () => reply({ detail: '지어낸 까닭' }, 400)]] as const) {
      const h = hold(put, made)
      keep(ui, t)
      await until(() => h.held)
      drop(t)
      h.go()
      await until(() => marks() === 0)
      await calm(ui)
      expect([t, texts(), [...now.data.values()].join('').includes(t)]).toEqual([t, [], false])
    }
    answer = null
    keep(ui, '되살리는 사이')
    await calm(ui)
    drop('되살리는 사이')
    await until(() => marks() === 0)
    const h = hold((path) => path.endsWith('/restore'))
    press(ui, '되돌리기')
    await until(() => h.held)
    drop('되살리는 사이')
    h.go()
    await until(() => marks() === 0)
    await calm(ui)
    expect([texts(), [...now.data.values()].join('').includes('되살리는 사이'), (await rows()).every((r) => r.gone)]).toEqual([[], false, true])
  })

  it('지우는 사이 다른 곳에서 고친 글이면 지우지 않고 말한다', async () => {
    const ui = at()
    keep(ui, '처음')
    await calm(ui)
    up = false
    open(ui, '처음')
    press(ui, '지우기')
    await db.owner.sql`update portal.memos set text = '다른 곳의 고침', rev = 2`
    up = true
    back()
    await until(() => ui.container.textContent.includes('다른 곳에서 고친 글이라 지우지 않았다'))
    await until(() => texts().length === 1)
    expect([texts(), (await rows())[0].gone, marks()]).toEqual([['다른 곳의 고침'], false, 0])
  })

  it('다른 곳에서 지운 메모: 손대지 않은 사본은 걷고, 고치던 글은 새 줄로', async () => {
    const ui = at()
    keep(ui, '가')
    keep(ui, '나')
    await calm(ui)
    up = false
    await edit(ui, '나', '나를 고침')
    await db.owner.sql`update portal.memos set deleted_at = now()`
    up = true
    back()
    await until(() => ui.container.textContent.includes('휴지통에 있는 메모를 고친 글이라 새 줄로 남겼다'))
    await calm(ui)
    expect([texts(), (await rows()).filter((r) => !r.gone).map((r) => r.text)]).toEqual([['나를 고침'], ['나를 고침']])
  })

  it('표에 없는 사본은 다시 옮기고(되돌린 DB), 더 옛것이 표에 있으면 두 글을 모두 남긴다', async () => {
    const ui = at()
    keep(ui, '가')
    keep(ui, '나')
    await calm(ui)
    await edit(ui, '나', '나의 새 글')
    await until(async () => (await rows()).some((r) => r.text === '나의 새 글'))
    await db.owner.sql`delete from portal.memos where text = '가'`
    await db.owner.sql`update portal.memos set text = '나', rev = 1`
    back()
    await until(async () => (await rows()).length === 3)
    await calm(ui)
    expect([texts(), (await rows()).map((r) => r.text).sort()]).toEqual([['가', '나', '나의 새 글'], ['가', '나', '나의 새 글']])
  })
})

describe('겹치는 때 — 글을 잃지 않는다', () => {
  const wait = () => act(() => new Promise((r) => setTimeout(r, 60)))
  const drop = (ui: Any, t: string) => {
    open(ui, t)
    press(ui, '지우기')
  }
  const copy = (t: string): [string, Any] => {
    const [k, v] = [...now.data].find(([k, v]) => k.includes('memo.kept') && JSON.parse(v).text === t)!
    return [k, JSON.parse(v)]
  }

  it('고치는 칸을 연 뒤에 옮겨진 메모를 지우고 되돌려도 글이 남는다', async () => {
    const ui = at()
    keep(ui, '처음')
    await calm(ui)
    up = false
    await edit(ui, '처음', '고친 글')
    open(ui, '고친 글')
    up = true
    back()
    await calm(ui)
    press(ui, '지우기')
    await until(() => marks() === 0)
    press(ui, '되돌리기')
    await until(async () => !(await rows())[0].gone)
    await calm(ui)
    expect([texts(), (await rows()).map((r) => [r.text, r.gone])]).toEqual([['고친 글'], [['고친 글', false]]])
  })
  it('되살리기가 409를 받아도 되돌린 글을 걷지 않는다 — 휴지통의 rev로 한 번 더', async () => {
    const ui = at()
    keep(ui, '글')
    await calm(ui)
    drop(ui, '글')
    await until(() => marks() === 0)
    await db.owner.sql`update portal.memos set rev = 5`
    press(ui, '되돌리기')
    await calm(ui)
    expect([texts(), (await rows()).map((r) => [r.text, r.rev, r.gone])]).toEqual([['글'], [['글', 6, false]]])
  })
  it('길에서 늦어진 지우기가 되돌린 메모를 다시 휴지통에 넣지 않는다', async () => {
    const ui = at()
    keep(ui, '글')
    await calm(ui)
    let late: (() => Promise<Any>) | null = null
    answer = (path, init) => {
      if (!path.endsWith('/trash') || late) return null
      const { signal: _, ...rest } = init
      late = () => app.request(path, rest)
      up = false
      return Promise.reject(new TypeError('끊김'))
    }
    drop(ui, '글')
    await until(() => late && head(ui).includes('닿지 않는다'))
    press(ui, '되돌리기')
    up = true
    back()
    await calm(ui)
    expect((await late!()).status).toBe(409)
    expect((await rows()).map((r) => [r.text, r.gone])).toEqual([['글', false]])
  })
  it('넣기의 답을 못 들은 채 지우고 되돌려도, 늦어진 지우기가 새로 들어간 글을 휴지통에 넣지 않는다', async () => {
    const ui = at()
    await calm(ui)
    let late: (() => Promise<Any>) | null = null
    answer = (path, init) => {
      if (init.method === 'PUT') return Promise.reject(new TypeError('가지 못함'))
      if (!path.endsWith('/trash') || late) return null
      const { signal: _, ...rest } = init
      late = () => app.request(path, rest)
      return Promise.reject(new TypeError('끊김'))
    }
    keep(ui, '글')
    await until(() => head(ui).includes('닿지 않는다'))
    drop(ui, '글')
    await until(() => late)
    answer = null
    press(ui, '되돌리기')
    await calm(ui)
    expect((await late!()).status).toBe(409)
    expect((await rows()).map((r) => [r.text, r.gone])).toEqual([['글', false]])
  })
  it('넣기의 답을 잃은 채 지워도 표에서 휴지통으로 간다', async () => {
    const ui = at()
    await calm(ui)
    answer = (path, init) => {
      if (init.method !== 'PUT') return null
      const { signal: _, ...rest } = init
      return app.request(path, rest).then(() => {
        up = false
        throw new TypeError('끊김')
      })
    }
    keep(ui, '글')
    await until(() => head(ui).includes('닿지 않는다'))
    drop(ui, '글')
    up = true
    back()
    await until(async () => (await rows())[0].gone)
    await until(() => marks() === 0)
    expect(texts()).toEqual([])
  })
  it('끊긴 첫 넣기가 서버에서 늦게 처리돼도 새 글을 덮지 않는다', async () => {
    let late: (() => Promise<Any>) | null = null
    answer = (path, init) => {
      if (init.method !== 'PUT' || late) return null
      const { signal: _, ...rest } = init
      late = () => app.request(path, rest)
      up = false
      return Promise.reject(new TypeError('끊김'))
    }
    const ui = at()
    keep(ui, '처음')
    await until(() => late && head(ui).includes('닿지 않는다'))
    await edit(ui, '처음', '고친 새 글')
    up = true
    back()
    await calm(ui)
    expect((await late!()).status).toBe(409)
    back()
    await wait()
    await calm(ui)
    expect([texts(), (await rows()).map((r) => r.text)]).toEqual([['고친 새 글'], ['고친 새 글']])
  })
  it('답을 잃은 글이 여럿이어도 앞서 보낸 내 글을 알아보아 갈라지지 않는다', async () => {
    const ui = at()
    const lost = (text: string) => {
      answer = (path, init) => {
        if (init.method !== 'PUT' || !init.body.includes(text)) return null
        const { signal: _, ...rest } = init
        return app.request(path, rest).then(() => {
          up = false
          throw new TypeError('끊김')
        })
      }
    }
    lost('첫 글')
    keep(ui, '첫 글')
    await until(() => head(ui).includes('닿지 않는다'))
    answer = (_, init) => (init.method === 'PUT' ? Promise.reject(new TypeError('가지도 못함')) : null)
    up = true
    await edit(ui, '첫 글', '둘째 글')
    await wait()
    answer = null
    await edit(ui, '둘째 글', '셋째 글')
    await calm(ui)
    expect([texts(), (await rows()).map((r) => [r.text, r.rev])]).toEqual([['셋째 글'], [['셋째 글', 2]]])
  })
  it('되돌린 DB에 두 브라우저가 겹쳐도 두 글이 모두 남는다', async () => {
    const [A, B] = [browser(), browser()]
    use(A)
    let ui = at()
    keep(ui, '옛 글')
    await calm(ui)
    cleanup()
    use(B)
    ui = at()
    await until(() => texts().length === 1)
    await calm(ui)
    await edit(ui, '옛 글', 'B의 새 글')
    await calm(ui)
    cleanup()
    await db.owner.sql.unsafe('delete from portal.memos')
    use(A)
    answer = (_, init) => (init.method === 'PUT' ? Promise.reject(new TypeError('끊김')) : null)
    ui = at()
    const n = asked.length
    await until(() => asked.slice(n).some((x) => x.startsWith('PUT')))
    await wait()
    cleanup()
    answer = null
    for (const S of [B, A, B]) {
      use(S)
      ui = at()
      await calm(ui)
      cleanup()
    }
    expect((await rows()).map((r) => r.text).sort()).toEqual(['B의 새 글', '옛 글'])
  })
  it('되돌린 DB의 휴지통에 있는 옛 글이 더 새 글을 걷지 않는다', async () => {
    const ui = at()
    keep(ui, '가')
    await calm(ui)
    await edit(ui, '가', '되살려 고친 새 글')
    await until(async () => (await rows())[0].rev === 2)
    await calm(ui)
    await db.owner.sql`update portal.memos set text = '가', rev = 1, deleted_at = now()`
    back()
    await until(async () => (await rows()).length === 2)
    await calm(ui)
    expect([texts(), (await rows()).map((r) => [r.text, r.gone])]).toEqual([['되살려 고친 새 글'], [['가', true], ['되살려 고친 새 글', false]]])
  })
  it('옛 코드로 열린 탭이 고친 글도 고친 것으로 알아본다 (그 탭은 표시를 바꾸지 않는다)', async () => {
    const ui = at()
    keep(ui, '가')
    await calm(ui)
    const old = (from: string, to: string) => {
      const [k, m] = copy(from)
      now.setItem(k, JSON.stringify({ ...m, text: to }))
    }
    old('가', '옛 탭의 고침')
    back()
    await until(async () => (await rows())[0].text === '옛 탭의 고침')
    await calm(ui)
    old('옛 탭의 고침', '옛 탭의 둘째 고침')
    await db.owner.sql`update portal.memos set text = '다른 브라우저', rev = rev + 1`
    back()
    await until(async () => (await rows()).length === 2)
    expect((await rows()).map((r) => r.text).sort()).toEqual(['다른 브라우저', '옛 탭의 둘째 고침'])
  })
  it('다른 곳에서 고치고 지운 것을 여기서도 지우면 목록에 되살아나지 않는다', async () => {
    const ui = at()
    keep(ui, '가')
    await calm(ui)
    await db.owner.sql`update portal.memos set text = '고침', rev = 2, deleted_at = now()`
    drop(ui, '가')
    expect(texts()).toEqual([])
    const seen: string[][] = []
    await until(() => (seen.push(texts()), marks() === 0))
    await wait()
    expect([seen.flat(), texts(), ui.container.textContent.includes('지우지 않았다')]).toEqual([[], [], false])
  })
  it('한 메모만 늘 500이면 그것만 남기고 나머지를 옮기며 목록도 읽는다. 지우기도 같다', async () => {
    addMemo('ceo', '탈 난 글')
    for (const t of ['나', '다']) addMemo('ceo', t)
    answer = (_, init) => (init.method === 'PUT' && init.body.includes('탈 난 글') ? reply({ detail: 'x' }, 500) : null)
    const ui = at()
    await until(() => head(ui).includes('아직 안 옮김 1') && !head(ui).includes('닿지 않는다') && asked.some((a) => a.startsWith('GET')))
    await until(async () => (await rows()).length === 2)
    answer = (path) => (path.endsWith('/trash') ? reply({ detail: 'x' }, 500) : null)
    drop(ui, '나')
    keep(ui, '뒤의 글')
    await until(async () => (await rows()).length === 4)
    expect([marks(), texts()]).toEqual([1, ['다', '뒤의 글', '탈 난 글']])
  })
  it('읽은 것으로 사본을 바꾸기 전에 잠그고 다시 읽는다 — 잠금을 기다리는 사이 다른 탭이 고친 글을 덮지 않는다', async () => {
    const ui = at()
    for (const t of ['새로 쓸 것', '걷을 것', '표에 없는 것']) keep(ui, t)
    await calm(ui)
    await db.owner.sql`update portal.memos set text = '다른 곳의 글', rev = 2 where text = '새로 쓸 것'`
    await db.owner.sql`update portal.memos set deleted_at = now() where text = '걷을 것'`
    await db.owner.sql`delete from portal.memos where text = '표에 없는 것'`
    const was = Object.getOwnPropertyDescriptor(navigator, 'locks')
    const done = new Set<string>()
    const first = new Set([...now.data.keys()].filter((k) => k.includes('memo.kept')))
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: {
        async request(key: string, f: () => unknown) {
          const raw = first.has(key) && !done.has(key) ? now.getItem(key) : null
          if (raw) {
            done.add(key)
            const m = JSON.parse(raw)
            now.setItem(key, JSON.stringify({ ...m, text: `${m.text} — 다른 탭` }))
          }
          return f()
        },
      },
    })
    try {
      back()
      await until(() => done.size === 3)
      await calm(ui)
      const all = (await rows()).map((r) => r.text)
      for (const t of ['새로 쓸 것', '걷을 것', '표에 없는 것']) expect([t, all.includes(`${t} — 다른 탭`)]).toEqual([t, true])
    } finally {
      if (was) Object.defineProperty(navigator, 'locks', was)
      else delete (navigator as Any).locks
    }
  })
  it('지문: 글이 다르면 다르고, 글이 담기지 않는다', () => {
    const all = Array.from({ length: 20_000 }, (_, i) => printOf(`글 ${i}`))
    expect([new Set(all).size, printOf('가') === printOf('가'), printOf('비밀 목업').includes('비밀')]).toEqual([20_000, true, false])
  })
})

describe('믿을 수 없는 답 (M12)', () => {
  const uid = `00000000-0000-4000-8000-${'1'.repeat(12)}`
  const row = { uid, persona: 'ceo', text: '남의 글', rev: 1, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', deletedAt: null }
  const marksOf = () => listMemos('ceo').map((m) => ({ uid: m.id, rev: m.rev ?? 1 }))
  const odd: [string, () => Any][] = [
    ['rev 없는 휴지통', () => reply({ items: [], more: false, live: [], trash: listMemos('ceo').map((m) => ({ uid: m.id })) })],
    ['빈 목록', () => reply({ items: [], more: false, live: [], trash: [] })],
    ['깨진 꼴', () => reply({ items: 'x', trash: ['*'] })],
    ['휴지통만 있는 반쪽 답', () => reply({ trash: listMemos('ceo').map((m) => m.id) })],
    ['칸 하나만 틀린 휴지통', () => reply({ items: [], more: 'x', live: [], trash: marksOf() })],
    ['살아 있는 것과 휴지통에 함께 든 답', () => reply({ items: [], more: true, live: marksOf(), trash: marksOf() })],
    ['null', () => reply(null)],
    ['JSON이 아님', () => new Response('<html>', { status: 200 })],
    ['403', () => reply({ detail: '막힘' }, 403)],
    ['404', () => reply({ detail: '없는 주소' }, 404)],
    ['500', () => reply({ detail: '오류' }, 500)],
    ['503', () => reply({ detail: '아직', notYet: true }, 503)],
    ['다른 uid의 성공', () => reply({ uid, rev: 1 })],
    ['다른 uid의 409', () => reply({ detail: 'x', row: { ...row, deletedAt: '2026-12-02T00:00:00.000Z' } }, 409)],
  ]
  for (const [name, make] of odd)
    it(`${name} → 글이 모두 그대로`, async () => {
      const ui = at()
      keep(ui, '옮긴 글')
      await calm(ui)
      answer = (_, init) => ((init.method ?? 'GET') === 'GET' ? make() : null) // 읽기에만
      const before = asked.length
      back()
      await until(() => asked.length > before)
      await act(() => new Promise((r) => setTimeout(r, 30)))
      expect(texts()).toEqual(['옮긴 글'])
      answer = make
      keep(ui, '안 옮긴 글')
      back()
      const n = asked.length
      await until(() => asked.length > n)
      await act(() => new Promise((r) => setTimeout(r, 30)))
      expect([texts(), marks(), isMoved(listMemos('ceo').find((m) => m.text === '안 옮긴 글')!)]).toEqual([['안 옮긴 글', '옮긴 글'], 0, false])
      answer = null
      back()
      await calm(ui)
      expect((await rows()).map((r) => r.text).sort()).toEqual(['안 옮긴 글', '옮긴 글'])
    })

  it('표가 아직 없으면 "이 브라우저에만"이고 글은 기다린다', async () => {
    answer = () => reply({ detail: '아직', notYet: true }, 503)
    const ui = at()
    keep(ui, '기다리는 글')
    await until(() => head(ui).includes('이 브라우저에만'))
    answer = null
    back()
    await calm(ui)
    expect((await rows()).length).toBe(1)
  })

  it('받지 않는 글(400 · 413 · 너무 긺)은 목록에 그대로, 까닭이 보이고 되풀이하지 않는다. 다른 글은 옮긴다. 고치면 다시 보낸다', async () => {
    addMemo('ceo', '가'.repeat(100_001))
    answer = (_, init) => (init.method === 'PUT' && init.body.includes('거절할') ? reply({ detail: '지어낸 까닭' }, 400) : null)
    const ui = at()
    keep(ui, '거절할 글')
    keep(ui, '보통 글')
    await until(() => ui.container.textContent.includes('옮기지 못함: 지어낸 까닭') && ui.container.textContent.includes('옮기지 못함: 너무 길다'))
    await until(async () => (await rows()).length === 1)
    expect([texts().length, head(ui).includes('아직 안 옮김 2')]).toEqual([3, true])
    const puts = () => asked.filter((a) => a.startsWith('PUT')).length
    const before = puts()
    const n = asked.length
    back()
    await until(() => asked.length > n)
    expect(puts()).toBe(before)
    await edit(ui, '거절할 글', '고친 글')
    await until(async () => (await rows()).some((r) => r.text === '고친 글'))
  })
})

describe('보낼 때 (M10)', () => {
  const capture = (on: boolean) => {
    const value = on ? '{"v":1,"seed":5}' : null
    if (value) now.setItem(CAPTURE_KEY, value)
    else now.removeItem(CAPTURE_KEY)
    act(() => void dom.window.dispatchEvent(new dom.window.StorageEvent('storage', { key: CAPTURE_KEY, newValue: value })))
  }
  const quiet = async () => {
    back()
    act(() => void dom.window.dispatchEvent(new dom.window.Event('pageshow')))
    act(() => void dom.window.document.dispatchEvent(new dom.window.Event('visibilitychange')))
    await act(() => new Promise((r) => setTimeout(r, 40)))
  }
  it('갈무리 보기를 켜면 가던 요청을 끊고 답을 버리며, 켠 동안 요청 0 · 글과 개수 0. 끄면 이어서 옮긴다', async () => {
    addMemo(WIDGET_MEMO_ID, '비밀 목업')
    let cut = false
    let late = (): void => undefined
    answer = (_, init) => (init.method === 'PUT' ? new Promise((ok) => {
      init.signal.addEventListener('abort', () => (cut = true))
      late = () => ok(reply({ uid: 'x', rev: 1 }))
    }) : null)
    const ui = render(h(MockProvider, null, h(MemoryRouter, null, inBar(MEMO_DRAWER.body))))
    await until(() => asked.includes('PUT /api/memos/<uid>'))
    capture(true)
    expect(cut).toBe(true)
    late()
    asked = []
    await quiet()
    expect([asked, ui.container.textContent.includes('비밀 목업'), ui.container.textContent.includes('남긴 메모'), texts(WIDGET_MEMO_ID)]).toEqual([[], false, false, ['비밀 목업']])
    answer = null
    capture(false)
    await calm(ui)
    expect((await rows()).map((r) => [r.persona, r.text])).toEqual([[null, '비밀 목업']])
    capture(true)
    cleanup()
    asked = []
    render(h(MockProvider, null, h(MemoryRouter, null, inBar(MEMO_DRAWER.body))))
    await quiet()
    expect(asked).toEqual([])
    capture(false)
  })
  it('기다리던 다시 해 보기(5초)도 켠 동안에는 가지 않는다', async () => {
    const real = G.setTimeout
    const later: (() => void)[] = []
    G.setTimeout = (f: () => void, ms: number, ...a: Any[]) => (ms === 5000 ? (later.push(f), 0) : real(f, ms, ...a))
    try {
      up = false
      const body = () => h(MockProvider, null, h(MemoryRouter, null, inBar(MEMO_DRAWER.body)))
      addMemo(WIDGET_MEMO_ID, '글')
      render(body())
      await until(() => later.length > 0)
      capture(true)
      asked = []
      up = true
      for (const f of later) f()
      await quiet()
      expect(asked).toEqual([])
      capture(false)
    } finally {
      G.setTimeout = real
    }
  })
  it('닿지 않으면 5초 · 30초 · 2분 뒤에 다시 하고 그만둔다. 돌아오면 다시 센다', async () => {
    const real = G.setTimeout
    const waits: number[] = []
    const later: (() => void)[] = []
    G.setTimeout = (f: () => void, ms: number, ...a: Any[]) => ([5000, 30000, 120000].includes(ms) ? (waits.push(ms), later.push(f), 0) : real(f, ms, ...a))
    try {
      up = false
      addMemo('ceo', '글')
      at()
      for (let i = 0; i < 3; i++) {
        await until(() => later.length > i)
        later[i]()
      }
      await act(() => new Promise((r) => real(r, 30)))
      expect(waits).toEqual([5000, 30000, 120000])
      back()
      await until(() => later.length > 3)
      expect(waits[3]).toBe(5000)
    } finally {
      G.setTimeout = real
    }
  })
  it('부르는 화면이 입력부를 내리지 않아도, 갈무리 보기에서는 스스로 멈춘다', async () => {
    addMemo('ceo', '글')
    render(h(MockProvider, { forceSeed: 1 }, h(MemoryRouter, null, h(MemoPad, { persona: 'ceo', id: 'f', labelledBy: 't' }))))
    await quiet()
    expect(asked).toEqual([])
  })
  it('입력부가 내려가면 요청도 멈춘다', async () => {
    const ui = at()
    await calm(ui)
    cleanup()
    asked = []
    await quiet()
    expect(asked).toEqual([])
  })
})

describe('자리와 화면', () => {
  it('자리가 모자라면 옮긴 사본만 오래된 것부터 걷는다. 안 옮긴 글은 남고, 걷힌 것도 목록에는 선다', async () => {
    const ui = at()
    for (const t of ['가', '나', '다']) keep(ui, `${t}`.repeat(300))
    await calm(ui)
    up = false
    now.room = [...now.data].reduce((n, [k, v]) => n + k.length + v.length, 0) + 50
    keep(ui, '급한 글 '.repeat(60))
    const kept = [...now.data.values()].join('\n')
    expect([kept.includes('급한 글'), kept.includes('가가가'), kept.includes('다다다'), ui.container.querySelector('[role=alert]').textContent]).toEqual([true, false, true, ''])
    expect(texts().length).toBe(4)
    now.room = Infinity
    up = true
    back()
    await calm(ui)
    expect((await rows()).length).toBe(4)
  })
  it('저장이 막힌 브라우저에서도 표의 메모가 보이고, 지우지 못하면 지웠다고 하지 않는다', async () => {
    let ui = at()
    keep(ui, '표에 있는 글')
    await calm(ui)
    cleanup()
    use(browser(0))
    ui = at()
    await until(() => texts().length === 1)
    open(ui, '표에 있는 글')
    press(ui, '지우기')
    expect([texts(), ui.container.textContent.includes('지우지 못했다')]).toEqual([['표에 있는 글'], true])
  })
  it('메모 화면의 목록: 이 사람의 것과 공통 메모가 함께, 줄마다 누구의 것인지. 공통 메모를 고쳐도 공통이다', async () => {
    addMemo(WIDGET_MEMO_ID, '서랍의 글')
    addMemo('parent', '부모의 글')
    addMemo('ceo', '대표의 글')
    const ui = at('ceo', { withCommon: 'CEO' })
    await calm(ui)
    const lines = () => [...ui.container.querySelectorAll('.memo-row')].map((r: Any) => [r.querySelector('.memo-row__title').textContent, r.querySelector('[data-whose]').textContent]).sort()
    expect(lines()).toEqual([['대표의 글', 'CEO · '], ['서랍의 글', '공통 메모 · ']])
    await edit(ui, '서랍의 글', '서랍의 글 고침')
    await calm(ui)
    expect((await rows()).find((r) => r.text === '서랍의 글 고침').persona).toBe(null)
    expect(lines()).toEqual([['대표의 글', 'CEO · '], ['서랍의 글 고침', '공통 메모 · ']])
  })
  it('서랍의 "모두 보기"는 지금 페르소나의 메모 화면으로 간다', () => {
    const ui = render(h(MockProvider, null, h(MemoryRouter, null, inBar(MEMO_DRAWER.body))))
    expect(ui.getByRole('link', { name: '모두 보기' }).getAttribute('href')).toBe('/cns/ceo/memo')
  })
  it('글은 글자로만 그린다. 바깥 요청 0 (M13)', async () => {
    const text = '<img src=https://x.example/a.png onerror=alert(1)> javascript:alert(1) https://x.example/b'
    const ui = at()
    addMemo('ceo', text)
    back()
    await calm(ui)
    expect(ui.container.querySelectorAll('img, script, iframe, a, [src]').length).toBe(0)
    expect([...new Set([...ui.container.querySelectorAll('[title]')].map((e: Any) => e.title))]).toEqual(['복사'])
    expect([...ui.container.querySelectorAll('*')].flatMap((e: Any) => [...e.attributes]).filter((a: Any) => a.value.includes('x.example'))).toEqual([])
    expect([ui.container.querySelector('.memo-row__title').textContent, asked.every((a) => a.includes('/api/memos'))]).toEqual([text, true])
  })
  it('한 줄 제목에서 방향을 바꾸는 글자를 빼고, 이모지는 그대로. 글 칸은 브라우저가 기억하지 않는다 (M21 · M23)', () => {
    const rlo = String.fromCharCode(0x202e)
    const zwsp = String.fromCharCode(0x200b)
    expect([titleOf(`${zwsp}\n가${rlo}나\n다`), titleOf('👨\u200d👩\u200d👧 가족').title]).toEqual([{ title: '가나', more: 1 }, '👨\u200d👩\u200d👧 가족'])
    at()
    expect(field().getAttribute('autocomplete')).toBe('off')
  })
  it('열쇠의 꼴은 앞과 같다 — 있던 메모를 잃지 않는다', () => {
    const made = addMemo('ceo', '글') as Any
    expect(keptKey(made.memo)).toBe(`madeleine.memo.kept.ceo.${made.memo.id}`)
  })
})
