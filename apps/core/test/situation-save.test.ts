// @vitest-environment jsdom
// 저장할 때 담기 — 화면 (이슈 #196 걸음 3-2, docs/spec/spec-situations.md 4-2절, docs/security/security-situations.md SI9 · SI13 · SI14).
// 요청은 모두 가로챈 지어낸 답이다. 서버의 규칙은 situation-into.test.ts
import { createElement as h } from 'react'
import { flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PERSONAS } from '../src/app/personas'
import { SituationLens } from '../src/app/situation'
import { SituationsProvider, type Situation } from '../src/entities/situation'
import { SchemaPage } from '../src/pages/schema-page'
import { MemoPad } from '../src/widgets/memo-pad'
import { CellsProvider } from '@madeleine/foundry/ui'
import { CAPTURE_KEY } from '../../../packages/foundry/src/shared/lib/capture'
import { MockProvider } from '@madeleine/foundry/lib'
import { PersonaListProvider, PersonaPrefsProvider } from '@madeleine/foundry/persona'
import { adapterNative, LigandAdapterProvider } from '@madeleine/ligand'
import keywordsPage from '../../../schemas/pages/ceo/keywords.json'
import linksPage from '../../../schemas/pages/ceo/links.json'

const [A, B] = ['s-aaaaaa', 's-bbbbbb']
const situation = (id: string, label: string, away?: string): Situation => ({ id, label, badge: label[0], seen: '0'.repeat(64), held: { links: 0, keywords: 0 }, ...(away && { away }) })
const T = '2026-12-01T00:00:00.000Z'
const URL_A = 'https://mock.example/a'
const CAP = '/api/data/portal.links/capture'
type R = Record<string, unknown> & { id: number; situationIds: string[] }
type Body = Record<string, unknown> & { situationIds?: string[] }

let list: Situation[]
let tables: Record<string, R[]>
let sent: { path: string; body: Body }[]
let was: string[] | null // 그 주소의 링크에 이미 담긴 것. null = 없는 링크
const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })
const open = (ids: string[] = []) => ids.filter((id) => list.some((s) => s.id === id && !s.away))
const lookOf = (body: Body) => {
  const situationIds = open(body.situationIds).filter((id) => !was?.includes(id))
  const plan = { how: was ? 'had' : 'new', why: null, url: URL_A, place: 'mock.example', id: null, name: '', note: '', labels: [], fresh: [], situationIds, was: was && { name: '', note: '', received: false, labels: [], situationIds: was }, left: [], risky: false }
  return { plan, seal: JSON.stringify([body.text, plan]) }
}
beforeEach(() => {
  list = [situation(A, '봄'), situation(B, '가을')]
  const row = (id: number, over: object) => ({ id, note: '', lens: [], labelIds: [], situationIds: id === 1 ? [A] : [], createdAt: T, updatedAt: T, ...over })
  tables = { 'portal.links': [1, 2].map((id) => row(id, { url: `https://site${id}.example/`, label: `링크 ${id}` })), 'portal.keywords': [1, 2].map((id) => row(id, { term: `낱말 ${id}`, aliases: [] })) }
  sent = []
  was = null
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const { pathname } = new URL(url, 'http://x')
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as Body
      sent.push({ path: pathname.replace(CAP, ''), body })
      if (pathname === `${CAP}/look`) return json(lookOf(body))
      if (pathname === CAP) return json(lookOf(body).seal === body.seal ? { result: 'saved', receipt: 'r', first: false } : { result: 'changed', ...lookOf(body) })
      if (pathname === `${CAP}/undo`) return json({ result: 'undone', how: was ? 'had' : 'new', kept: 0 })
      const table = tables[pathname.replace('/api/data/', '')]
      if (!table) throw new Error(`쓰는 요청: ${pathname}`)
      if (open(body.situationIds).length !== (body.situationIds ?? []).length) return json({ detail: '그사이 치워 둔 상황이다. 저장하지 않았다' }, 409)
      const row = { id: table.length + 1, note: '', lens: [], labelIds: [], situationIds: [], aliases: [], createdAt: T, updatedAt: T, ...body } as R
      table.push(row)
      return json(row)
    }
    if (pathname === '/api/situations') return json({ situations: list, problems: [] })
    if (pathname === '/api/pages') return json({ pages: [linksPage, keywordsPage], homes: [], errors: [] })
    return json(tables[pathname.replace('/api/data/', '')] ?? [])
  })
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  Object.assign(HTMLElement.prototype, { scrollIntoView() {} })
  window.localStorage.clear()
  window.history.replaceState(null, '', '/')
})
const roots: Root[] = []
let box: HTMLElement
const clear = () => {
  roots.splice(0).forEach((r) => r.unmount())
  document.body.replaceChildren()
}
afterEach(() => {
  clear()
  vi.unstubAllGlobals()
})

const until = (ok: () => unknown) => vi.waitFor(() => expect(ok()).toBeTruthy(), { timeout: 4000, interval: 5 })
function draw(at: string | undefined, inner: ReturnType<typeof h>, path = '') {
  clear()
  box = document.body.appendChild(document.createElement('div'))
  const root = createRoot(box)
  roots.push(root)
  const router = createMemoryRouter([{ path: '*', element: h(SituationLens, null, inner) }], { initialEntries: [`/cns/${at ?? 'ceo'}${path}`] })
  const tree = h(LigandAdapterProvider, { adapter: adapterNative, children: h(CellsProvider, { value: async () => adapterNative }, h(RouterProvider, { router })) })
  flushSync(() => root.render(h(MockProvider, null, h(PersonaListProvider, { value: PERSONAS }, h(PersonaPrefsProvider, null, h(SituationsProvider, { off: false }, tree))))))
}
async function board(name: 'links' | 'keywords', at?: string) {
  draw(at, h(SchemaPage, { persona: 'ceo', route: name, fallback: null } as never), `/${name}`)
  await until(() => box.querySelector('.kb-rows [role=option]'))
}
async function pad(at?: string) {
  draw(at, h('div', null, h('h1', { id: 't' }, '메모'), h(MemoPad, { persona: 'ceo', id: 'x', labelledBy: 't', recent: { rows: 0, all: '/cns/memo' } })))
  await until(() => $('#x'))
}
const $ = (q: string) => box.querySelector<HTMLElement>(q)
const press = (el: Element | null | undefined) => flushSync(() => void el!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
const button = (label: string) => [...box.querySelectorAll('button')].find((b) => b.textContent === label)
const type = (el: Element | null, v: string) => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, v)
  flushSync(() => void el!.dispatchEvent(new Event('input', { bubbles: true })))
}
// 이름 · 켬
const checks = () => [...box.querySelectorAll('.sit-checks label')].map((l) => [l.textContent!.trim().replace(/^\S+ /, ''), l.querySelector('input')!.checked])
const flip = (name: string) => press([...box.querySelectorAll('.sit-checks label')].find((l) => l.textContent!.includes(name))!.querySelector('input'))
const posted = () => sent.filter((s) => s.path.startsWith('/api/data/')).map((s) => s.body)
const scopeAll = () => $('[data-scope=all]')?.getAttribute('aria-pressed')

describe('새 링크 폼', () => {
  const fill = async (url: string) => {
    press(button('+ 새로'))
    await until(() => $('.row-editor input:not([type=checkbox])') && $('.sit-checks'))
    await until(() => document.activeElement?.matches('.row-editor input:not([type=checkbox])')) // 초점은 담을 상황이 아니라 폼의 첫 칸
    type(box.querySelector('.row-editor [aria-label=주소]')!, url)
  }
  it('상황 안: 지금 상황이 켜진 채. 저장하면 담기고 "담긴 것" 그대로다', async () => {
    await board('links', A)
    await fill(URL_A)
    expect(checks()).toEqual([['가을', false], ['봄 지금 여기', true]])
    press(button('저장'))
    await until(() => $('.kb-bar__said')?.textContent === '새로 적고 「봄」에 담음')
    expect([posted().map((b) => [b.url, b.situationIds]), scopeAll(), !!$('.kb-exp')]).toEqual([[[URL_A, [A]]], 'false', true])
  })
  it('끄면 본문에 싣지 않고, 다음 폼은 다시 켜진 채다', async () => {
    await board('links', A)
    await fill(URL_A)
    flip('봄')
    press(button('저장'))
    await until(() => $('.kb-bar__said')?.textContent === '새로 적음')
    expect([Object.hasOwn(posted()[0], 'situationIds'), scopeAll()]).toEqual([false, 'true']) // 담기지 않은 줄을 보이려고 전부로
    press(button('+ 새로'))
    await until(() => $('.row-editor'))
    expect(checks()).toEqual([['가을', false], ['봄 지금 여기', true]])
  })
  it('상황 밖: 모두 꺼진 채. 켜면 담긴다. 쓰는 중인 상황이 없으면 칸이 없다', async () => {
    await board('links')
    await fill(URL_A)
    expect(checks()).toEqual([['가을', false], ['봄', false]])
    flip('가을')
    press(button('저장'))
    await until(() => posted().length)
    expect(posted()[0].situationIds).toEqual([B])
    list = [situation(A, '봄', '2026-12-01')]
    await board('links')
    press(button('+ 새로'))
    await until(() => $('.row-editor input'))
    expect($('.sit-checks')).toBe(null)
  })
  it('그사이 치워 둔 상황이면 저장하지 않고 까닭을 말하며, 폼의 글은 남고 그 칸은 사라진다', async () => {
    await board('links', A)
    await fill(URL_A)
    flip('봄')
    flip('가을')
    list = list.map((s) => (s.id === B ? { ...s, away: '2026-12-23' } : s))
    press(button('저장'))
    await until(() => checks().length === 1)
    expect([$('.row-editor .error')!.textContent, checks(), tables['portal.links'].length]).toEqual(['저장하지 못함: 그사이 치워 둔 상황이다. 저장하지 않았다', [['봄 지금 여기', false]], 2])
    press(button('저장'))
    await until(() => tables['portal.links'].length === 3)
    expect(posted().at(-1)!.url).toBe(URL_A)
  })
})

describe('새 키워드', () => {
  const write = (v: string) => type($('.kb-find__input'), v)
  const enter = () => flushSync(() => void $('.kb-find__input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))
  it('상황 안: 새 말을 치면 켜진 칸이 보이고, Enter로 담긴 채 더한다. "담긴 것" 그대로다', async () => {
    await board('keywords', A)
    expect($('.sit-checks')).toBe(null)
    write('새 낱말')
    expect([checks(), $('.kb-row--new .kb-row__meta')!.textContent!.includes('「봄」에 담긴다')]).toEqual([[['가을', false], ['봄 지금 여기', true]], true])
    enter()
    await until(() => $('.kb-notice')?.textContent?.includes('「새 낱말」 더함 · 「봄」에 담음'))
    expect([posted(), scopeAll()]).toEqual([[{ term: '새 낱말', situationIds: [A] }], 'false'])
  })
  it('끄거나 상황 밖이면 담지 않는다', async () => {
    await board('keywords', A)
    write('새 낱말')
    flip('봄')
    enter()
    await until(() => scopeAll() === 'true')
    await board('keywords')
    write('또 낱말')
    expect(checks()).toEqual([['가을', false], ['봄', false]])
    enter()
    await until(() => posted().length === 2)
    expect(posted()).toEqual([{ term: '새 낱말' }, { term: '또 낱말' }])
  })
})

describe('갈무리 보기 (SI9): 폼이나 담은 알림이 보이는 때에 켜도 이름 · id가 남지 않는다', () => {
  const hide = async () => {
    window.localStorage.setItem(CAPTURE_KEY, JSON.stringify({ v: 1, seed: 7 }))
    flushSync(() => void window.dispatchEvent(new Event('focus')))
    try {
      await until(() => !/표식|s-[ab]{6}/.test(document.documentElement.outerHTML))
      expect($('.sit-checks')).toBe(null)
    } finally {
      window.localStorage.removeItem(CAPTURE_KEY)
      flushSync(() => void window.dispatchEvent(new Event('focus')))
    }
  }
  beforeEach(() => void (list = [situation(A, '표식봄'), situation(B, '표식가을')]))
  it('새 링크 폼 · 저장 글', async () => {
    await board('links', A)
    press(button('+ 새로'))
    await until(() => $('.sit-checks'))
    await hide()
    await board('links', A)
    press(button('+ 새로'))
    await until(() => document.activeElement?.matches('.row-editor input:not([type=checkbox])'))
    type(box.querySelector('.row-editor [aria-label=주소]')!, URL_A)
    press(button('저장'))
    await until(() => $('.kb-bar__said')?.textContent?.includes('표식봄'))
    await hide()
  })
  it('새 키워드 칸 · 더한 알림', async () => {
    await board('keywords', A)
    type($('.kb-find__input'), '새 낱말')
    await until(() => $('.sit-checks'))
    await hide()
    await board('keywords', A)
    type($('.kb-find__input'), '새 낱말')
    flushSync(() => void $('.kb-find__input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))
    await until(() => $('.kb-notice')?.textContent?.includes('표식봄'))
    await hide()
  })
  it('옆 칸에서 담은 알림: 그 줄이 열려 있을 때 · 다른 줄로 옮긴 뒤', async () => {
    let free = () => {}
    const real = globalThis.fetch
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (!String(url).endsWith('/items')) return real(url, init)
      await new Promise<void>((done) => (free = done))
      return json({ added: ['link:2'], removed: [], had: 0 })
    })
    const row = (i: number) => box.querySelectorAll('.kb-rows [role=option] button')[i]
    for (const moved of [false, true]) {
      free = () => {}
      await board('links')
      press(row(1))
      await until(() => $('.sit-checks'))
      flip('표식봄')
      await until(() => String(free) !== '() => {}')
      if (moved) press(row(0))
      free()
      await until(() => box.textContent!.includes('「표식봄」에 담았다'))
      await hide()
    }
  })
})

describe('친 주소', () => {
  const save = () => $('[data-offer-save]')
  const said = () => $('.link-offer')!.textContent!
  const ready = () => until(() => save() && save()!.getAttribute('aria-disabled') !== 'true')
  it('상황 안: 켜진 채 본 것을 그대로 저장하고, 되돌리면 함께 사라진다', async () => {
    await pad(A)
    await until(() => sent.length === 0)
    type($('#x'), URL_A)
    await ready()
    expect([checks(), sent.at(-1)!.body]).toEqual([[['가을', false], ['봄 지금 여기', true]], { text: URL_A, situationIds: [A] }])
    press(save())
    await until(() => said().includes('링크로 저장했다. 「봄」에 담았다'))
    expect(sent.at(-1)!.body.situationIds).toEqual([A])
    press($('[data-offer-undo]'))
    await until(() => said().includes('링크를 휴지통으로 옮겼다. 「봄」에서도 빠졌다'))
    expect([sent.at(-2)?.path, ($('#x') as HTMLTextAreaElement).value].includes(URL_A)).toBe(true)
  })
  it('끄면 다시 보고 담지 않은 채 저장한다. 다시 보는 동안 칸과 초점은 그대로이고 저장만 막힌다', async () => {
    await pad(A)
    type($('#x'), URL_A)
    await ready()
    const c = [...box.querySelectorAll<HTMLInputElement>('.sit-checks input')][1]
    c.focus()
    flip('봄')
    expect([save()!.getAttribute('aria-disabled'), document.activeElement === c]).toEqual(['true', true])
    await ready()
    expect([document.activeElement === c, sent.at(-1)!.body]).toEqual([true, { text: URL_A }])
    press(save())
    await until(() => said().includes('링크로 저장했다'))
    expect([said().includes('담았다'), Object.hasOwn(sent.at(-1)!.body, 'situationIds')]).toEqual([false, false])
  })
  it('상황 밖: 꺼져 있고 요청이 지금과 같다. 쓰는 중인 상황이 없으면 칸도 없다', async () => {
    await pad()
    type($('#x'), URL_A)
    await ready()
    expect([checks(), sent[0].body]).toEqual([[['가을', false], ['봄', false]], { text: URL_A }])
    list = []
    window.localStorage.clear()
    await pad()
    type($('#x'), `${URL_A}?b`)
    await ready()
    expect($('.sit-checks')).toBe(null)
  })
  it('이미 저장한 링크: 담을 것이 있어야 단추가 선다. 이미 담긴 것은 여기서 빼지 않는다', async () => {
    was = [B]
    await pad(A)
    type($('#x'), URL_A)
    await ready()
    expect([save()!.textContent, checks()]).toEqual(['상황에 담기', [['가을 이미 담겨 있다', true], ['봄 지금 여기', true]]])
    flip('가을')
    expect(checks()[0][1]).toBe(true)
    flip('봄')
    await until(() => !save())
    flip('봄')
    await ready()
    press(save())
    await until(() => said().includes('이미 저장한 링크를 「봄」에 담았다'))
    press($('[data-offer-undo]'))
    await until(() => said().includes('이번에 더한 것을 빼고 「봄」에서도 뺐다'))
  })
  it('본 뒤에 치워 둔 상황이면 저장하지 않고 말한다. 다시 누르면 담지 않은 채 저장된다', async () => {
    await pad()
    type($('#x'), URL_A)
    await ready()
    flip('봄')
    await ready()
    list = [situation(A, '봄', '2026-12-23'), situation(B, '가을')]
    press(save())
    await until(() => said().includes('그사이 치워 둔 상황이 있어 저장하지 않았다'))
    await until(() => checks().length === 1)
    await ready()
    press(save())
    await until(() => said().includes('링크로 저장했다'))
    expect(Object.hasOwn(sent.at(-1)!.body, 'situationIds')).toBe(false)
  })
})
