// @vitest-environment jsdom
// 작가가 고를 것을 실제로 그려 본다 (이슈 #212 걸음 1, docs/spec/spec-book-choices.md 4절, docs/security/security-book-dashboard.md BD14 ~ BD24). 응답은 API의 해석을 지난 지어낸 것
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router'
import { PUBLIC } from '@madeleine/db/user-folder'
import { MockProvider } from '@madeleine/foundry/lib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseDashboard } from '../api/dashboard'
import { BooksProvider } from '../src/entities/book'
import { postFinder, type Choice, type DashboardAnswer, type Part } from '../src/entities/dashboard'
import type { Manifest, ManifestPost } from '../src/entities/manifest'
import { BookMainPage } from '../src/pages/book-main'
import { Choices } from '../src/pages/book-main/ui/Choices'
import { writerPath } from '../src/shared/lens'
import { okOf, sample, sweep, world } from './dashboard-world'

vi.mock('@madeleine/db', () => import('../../../packages/db/src/writing.ts'))

const post = (key: string, title: string, no: number): ManifestPost => ({
  key, title, episode: null, file: null, authorship: 'author', checks: null,
  brunch: { no, url: `https://brunch.example/@x/${no}`, published: '2026-01-02T03:04:05Z', fileName: null, fixed: false },
})
const MANIFEST: Manifest = { title: '바람의 지도', groups: [{ title: '섬의 편지', kind: 'magazine', slug: 'island', url: null, include: true, posts: [post('letter-12', '등대지기의 달력', 12), post('letter-15', '바람이 바뀌는 시각', 15)] }] }
// 판마다 다른 말 (Choices.tsx WORDS)
const SAID = PUBLIC ? { whose: '물은 사람의 의견이다', pick: '제안', answered: '파일에 적힌 답', hidden: '내용을 숨긴 물음이다' } : { whose: '편집장(AI)의 의견이다', pick: '편집장 제안', answered: '책 쪽 기록', hidden: '편집장 기록에서 본다' }
const LINE = 'wind-map Q7: (나) 12를 15 뒤로 옮긴다'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let root: Root | null = null
let copies: string[] = []
let clip: (text: string) => Promise<void>
const CAPTURE = 'madeleine.capture-view'
const capture = async (on: boolean) => {
  if (on) localStorage.setItem(CAPTURE, JSON.stringify({ v: 1, seed: 4242 }))
  else localStorage.removeItem(CAPTURE)
  await act(async () => void window.dispatchEvent(new Event('focus')))
}
const clear = async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
}
beforeEach(() => {
  localStorage.clear()
  copies = []
  clip = async (text) => void copies.push(text)
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (text: string) => clip(text) } })
})
afterEach(async () => {
  await capture(false)
  await clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  sweep()
})

const show = async (node: ReactNode) => {
  const at = document.body.appendChild(document.createElement('div'))
  root ??= createRoot(at)
  await act(async () => root!.render(<MockProvider>{node}</MockProvider>))
  return at
}
let answer: DashboardAnswer
let asked: string[] = []
async function draw(given: DashboardAnswer, manifest = MANIFEST) {
  answer = given
  asked = []
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    asked.push(`${init?.method ?? 'GET'} ${path}`)
    const line = { id: 'wind-map', title: '바람의 지도', status: 'drafting', version: '0.3.0', path: 'books/wind-map', hasDashboard: true, hasManifest: true, importedAt: null, fresh: true, pendingEdits: 0 }
    const body = path === '/api/books' ? { root: '/mock', source: 'mock', books: [line] } : path === '/api/sets' ? { from: 'file', dropped: 0, sets: [] } : path.endsWith('/edits') ? [] : path.endsWith('/manifest') ? manifest : answer
    return new Response(JSON.stringify(body), { status: 200 })
  })
  await show(
    <MemoryRouter initialEntries={[writerPath('/books/wind-map')]}>
      <BooksProvider>
        <Routes>
          <Route path={writerPath('/books/:bookId')} element={<BookMainPage />} />
        </Routes>
      </BooksProvider>
    </MemoryRouter>,
  )
  await settled()
}
const settled = () =>
  vi.waitFor(() => {
    if (!text() || text().includes('불러오는 중')) throw new Error('아직')
  })
const all = <T extends Element = HTMLElement>(q: string) => [...document.body.querySelectorAll<T>(q)]
const text = () => document.body.textContent!
const block = () => all('section').find((s) => s.querySelector('h3')?.textContent?.startsWith('작가가 고를 것'))
const card = (id: string) => all('.bm-choice').find((c) => c.querySelector('.bm-choice__id')?.textContent === id)!
const radios = (id: string) => [...card(id).querySelectorAll<HTMLInputElement>('input[type=radio]')]
const button = (id: string) => card(id).querySelector('button')!
const press = (el: HTMLElement) => act(async () => el.click())
const off = (id: string) => button(id).getAttribute('aria-disabled') === 'true'

const read = (edit: (choices: any[], d: any) => void = () => undefined) => {
  const w = world()
  const d = JSON.parse(JSON.stringify(sample()))
  const c = okOf(w.read('wind-map', 'desk/choices.json')).choices
  if (c.state !== 'ok') throw new Error('예시')
  d.choices = c.rows.map((r) => (r.hidden ? r : { ...r, hidden: undefined }))
  d.posts = [{ title: '등대지기의 달력', post: 12, key: 'letter-12' }, { title: '바람이 바뀌는 시각', post: 15, key: 'letter-15' }]
  edit(d.choices, d)
  return parseDashboard(JSON.stringify(d))
}
const of = (list: any[], id: string) => list.find((c) => c.id === id)

describe('차례와 자리 (4-1절)', () => {
  it('Q7 → Q10 → 접힘(Q8 · Q9) → 접힘(Q5), 제목의 수는 4, "작가 차례"는 그 아래 그대로', async () => {
    await draw(read())
    expect(all('h3').slice(0, 2).map((h) => h.firstChild!.textContent)).toEqual(['작가가 고를 것 (4)', '작가 차례 (2)'])
    expect(all('.bm-choice__id').map((s) => s.textContent)).toEqual(['Q7', 'Q10', 'Q8', 'Q9', 'Q5'])
    const folds = [...block()!.querySelectorAll('details')]
    expect(folds.map((d) => [d.open, d.querySelector('summary')!.textContent, [...d.querySelectorAll('.bm-choice__id')].map((s) => s.textContent)])).toEqual([[false, '출간 뒤로 미뤄도 되는 것 (2)', ['Q8', 'Q9']], [false, '정한 것 (1)', ['Q5']]])
    expect([card('Q9').querySelector('h4 .bm-chip')?.textContent, card('Q8').querySelector('h4 .bm-chip')]).toEqual(['보류', null])
    expect(card('Q10').textContent).toBe(`Q10 다시 볼 대목— ${SAID.hidden}걸린 글:바람이 바뀌는 시각`)
    expect(card('Q5').textContent).toBe(`Q5 섬 이름의 표기정함 · (나) 띄어 쓴다 · 2026-12-20 · ${SAID.answered}세 글이 같은 섬을 다르게 적는다.`)
    expect(text()).toContain(SAID.whose)
    expect(/편집장|책 쪽/.test(block()!.textContent!)).toBe(!PUBLIC) // 받은 사람에게 없는 말
    expect(asked.filter((a) => !a.startsWith('GET '))).toEqual([])
  })
  it('급한 보류는 접지 않고 기다림 뒤에 · 답이 없는 정함 · 숨긴 채 정한 것', async () => {
    await draw(read((c) => ((of(c, 'Q9').must = true), (of(c, 'Q5').answer = null), (of(c, 'Q10').state = 'settled'))))
    expect(all('.bm-choice__id').map((s) => s.textContent)).toEqual(['Q7', 'Q9', 'Q8', 'Q5', 'Q10'])
    expect(card('Q5').textContent).toContain('정함 · 답이 적혀 있지 않다')
    expect([card('Q10').textContent!.includes(`정함 · ${SAID.hidden}`), card('Q10').querySelectorAll('button').length]).toEqual([true, 0])
  })
  it('칸이 없으면 아무것도 더 그리지 않고, 안 정한 것이 0개면 그렇게 적는다', async () => {
    await draw(parseDashboard(JSON.stringify(sample())))
    expect([block(), all('.bm-choices').length]).toEqual([undefined, 0])
    await clear()
    await draw(read((c) => c.splice(1)))
    expect([block()!.querySelector('h3')!.textContent, text().includes('기다리는 물음 없음'), block()!.querySelector('summary')!.textContent]).toEqual(['작가가 고를 것 (0)', true, '정한 것 (1)'])
  })
})

describe('답에 choices 칸이 아예 없을 때 (옛 API)', () => {
  // useId가 짓는 이름은 그릴 때마다 다를 수 있어 뺀다
  const page = () => document.body.innerHTML.replace(/ (?:id|aria-labelledby)="[^"]*"/g, '')
  for (const on of [false, true])
    it(`갈무리 ${on ? '켬' : '끔'}: 책별 메인이 칸 없는 책과 똑같이 선다`, async () => {
      await capture(on)
      const now = parseDashboard(JSON.stringify(sample()))
      await draw(now)
      const before = page()
      await clear()
      const old = JSON.parse(JSON.stringify(now))
      delete old.dashboard.choices
      await draw(old)
      expect([page() === before, block(), all('h3').length]).toEqual([true, undefined, 8])
    })
})

describe('고르고 복사하기 (4-2 · 4-3절, BD14 · BD15 · BD21)', () => {
  it('처음에는 고른 것 0 · 단추 꺼짐. 보이는 줄과 복사된 글이 같고, 다른 칸의 글은 들지 않는다', async () => {
    await draw(read((c, d) => {
      Object.assign(of(c, 'Q7'), { title: 'PLANTED', why: 'PLANTED', pickWhy: 'PLANTED' })
      of(c, 'Q7').options[0].label = 'PLANTED'
      d.meta.note = d.posts[0].title = 'PLANTED'
    }))
    expect([all<HTMLInputElement>('input:checked').length, off('Q7'), card('Q7').querySelector('.bm-line')]).toEqual([0, true, null])
    expect(document.getElementById(button('Q7').getAttribute('aria-describedby')!)!.textContent).toBe('쪽을 고르면 켜진다')
    await press(button('Q7'))
    expect(copies).toEqual([])
    expect(card('Q7').textContent).toContain(SAID.pick)
    const before = [JSON.stringify(localStorage), JSON.stringify(sessionStorage), location.href, JSON.stringify(history.state)]
    await press(radios('Q7')[1])
    const line = document.getElementById(button('Q7').getAttribute('aria-describedby')!)!
    button('Q7').focus()
    await press(button('Q7'))
    expect([copies, line.textContent]).toEqual([[LINE], LINE])
    expect([card('Q7').querySelector('[role=status]')!.textContent, document.activeElement === button('Q7'), radios('Q7')[1].checked]).toEqual(['복사함', true, true])
    expect([JSON.stringify(localStorage), JSON.stringify(sessionStorage), location.href, JSON.stringify(history.state)]).toEqual(before)
    // 다른 쪽을 고르면 "복사함"이 사라지고 줄이 바뀐다
    await press(radios('Q7')[2])
    expect([card('Q7').querySelector('[role=status]')!.textContent, line.textContent]).toEqual(['', 'wind-map Q7: (다) 15의 한 문장을 고친다'])
    expect(asked.filter((a) => !a.startsWith('GET '))).toEqual([])
  })
  it('빈칸이 여럿이어도 그대로', async () => {
    await draw(read((c) => (of(c, 'Q7').options[1].label = ' 12를   옮긴다 ')))
    await press(radios('Q7')[1])
    await press(button('Q7'))
    expect([copies[0], card('Q7').querySelector('.bm-line p')!.textContent]).toEqual(Array(2).fill('wind-map Q7: (나)  12를   옮긴다 '))
  })
  it('복사하지 못하면 까닭 글 없이 알리고, 늦게 온 앞 복사의 답은 새로 고른 쪽에 붙지 않는다', async () => {
    await draw(read())
    await press(radios('Q7')[0])
    clip = async () => {
      throw new Error('LEAKY')
    }
    await press(button('Q7'))
    expect(card('Q7').querySelector('[role=status]')!.textContent).toBe('복사하지 못했다 — 위의 줄을 직접 골라 복사한다')
    expect(text()).not.toContain('LEAKY')
    let finish = () => undefined as void
    clip = () => new Promise((done) => (finish = done))
    await press(button('Q7'))
    await press(radios('Q7')[1])
    await act(async () => finish())
    expect(card('Q7').querySelector('[role=status]')!.textContent).toBe('')
  })
  it('정한 물음과 숨긴 물음에는 라디오도 단추도 없다', async () => {
    await draw(read())
    for (const id of ['Q5', 'Q10']) expect([id, card(id).querySelectorAll('button, input').length]).toEqual([id, 0])
    expect(['Q7', 'Q8', 'Q9'].map((id) => card(id).querySelectorAll('button').length)).toEqual([1, 1, 1])
  })
  it('다시 읽어 고르지 않은 쪽의 글이 바뀌어도 고른 것이 풀리고, 그대로면 남는다', async () => {
    const part = (label: string): Part<Choice> => okOf(read((c) => (of(c, 'Q7').options[0].label = label))).choices
    const at = (p: Part<Choice>) => show(<MemoryRouter><Choices bookId="wind-map" part={p} postOf={() => ({ title: '글', href: null })} /></MemoryRouter>)
    await at(part('그대로 둔다'))
    await press(radios('Q7')[1])
    await at(part('그대로 둔다'))
    expect(radios('Q7').map((r) => r.checked)).toEqual([false, true, false])
    await at(part('고치지 않는다'))
    expect([radios('Q7').map((r) => r.checked), off('Q7')]).toEqual([[false, false, false], true])
  })
  it('물음의 이름만 바뀌어도 풀린다', async () => {
    const part = (title: string): Part<Choice> => okOf(read((c) => (of(c, 'Q7').title = title))).choices
    const at = (p: Part<Choice>) => show(<MemoryRouter><Choices bookId="wind-map" part={p} postOf={() => ({ title: '글', href: null })} /></MemoryRouter>)
    await at(part('둘째 장의 순서'))
    await press(radios('Q7')[1])
    expect(radios('Q7')[1].checked).toBe(true)
    await at(part('셋째 장의 순서'))
    expect([radios('Q7').some((r) => r.checked), off('Q7')]).toEqual([false, true])
  })
  it('"새로 보기"를 누르면 풀리고, 책 쪽이 답을 적었으면 정한 것으로 내려간다', async () => {
    await draw(read())
    await press(radios('Q7')[1])
    const again = all('button').find((b) => b.textContent === '새로 보기')!
    await press(again)
    await settled()
    expect(radios('Q7').some((r) => r.checked)).toBe(false)
    answer = read((c) => Object.assign(of(c, 'Q7'), { state: 'settled', answer: { key: '나', label: '12를 15 뒤로 옮긴다', date: '2026-12-23' } }))
    await press(again)
    await vi.waitFor(() => expect(text()).toContain('작가가 고를 것 (3)'))
    expect([text().includes('정한 것 (2)'), card('Q7').querySelectorAll('button').length]).toEqual([true, 0])
  })
})

describe('걸린 글 (BD18)', () => {
  it('key가 있으면 key로만 찾는다. 없는 key면 번호가 같은 글이 있어도 고리 0', async () => {
    await draw(read((c, d) => {
      d.posts.push({ title: '파일에만 있는 글', post: null, key: 'only-file' })
      of(c, 'Q7').posts = [{ post: 99, key: 'letter-12' }, { post: 15, key: 'gone' }, { post: 15, key: null }, { post: null, key: 'only-file' }, { post: null, key: 'nowhere' }]
    }))
    const items = [...card('Q7').querySelectorAll('.bm-choice__posts li')].map((li) => [li.textContent, li.querySelector('a')?.getAttribute('href') ?? null])
    const to = (no: number) => writerPath(`/books/wind-map/posts/brunch/${no}`)
    expect(items).toEqual([['등대지기의 달력', to(12)], ['글 15', null], ['바람이 바뀌는 시각', to(15)], ['파일에만 있는 글', null], ['번호 없는 글', null]])
  })
  it('찾는 함수 하나 · 12개가 넘으면 나머지는 접는다', async () => {
    const find = postFinder([{ key: 'a', post: 1 }, { key: null, post: 2 }], (p) => p)
    expect([find({ key: 'a', post: 2 }), find({ key: 'b', post: 1 }), find({ key: null, post: 2 }), find({ key: null, post: 3 })]).toEqual([{ key: 'a', post: 1 }, undefined, { key: null, post: 2 }, undefined])
    await draw(read((c) => (of(c, 'Q7').posts = Array.from({ length: 14 }, (_, i) => ({ post: i + 100, key: null })))))
    expect([card('Q7').querySelectorAll('.bm-choice__posts > ul li').length, card('Q7').querySelector('summary')!.textContent, card('Q7').querySelectorAll('details li').length]).toEqual([12, '나머지 2개', 2])
  })
})

describe('틀렸을 때와 남의 글 (BD17 · BD22 ~ BD24)', () => {
  it('틀리면 자리를 적고 없다는 뜻이 아니라고 말한다. 나머지 칸은 그대로, 심은 값 0', async () => {
    const said = (['log', 'warn', 'error', 'info'] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => undefined))
    await draw(read((c) => (of(c, 'Q7').pick = 'PLANTED')))
    expect(block()!.textContent).toBe('작가가 고를 것읽지 못했다: 값의 꼴이 다르다 (choices[4].pick). 기다리는 물음이 없다는 뜻이 아니다')
    expect(all('h3').slice(1, 3).map((h) => h.firstChild!.textContent)).toEqual(['작가 차례 (2)', '사실 점검'])
    expect([document.body.outerHTML.includes('PLANTED'), JSON.stringify(said.flatMap((s) => s.mock.calls)).includes('PLANTED')]).toEqual([false, false])
  })
  it('숨긴 것에 남은 글은 자리만', async () => {
    await draw(read((c) => (of(c, 'Q10').why = 'PLANTED')))
    expect([block()!.textContent!.includes('숨긴 것에 글이 남아 있다 (choices[2])'), document.body.outerHTML.includes('PLANTED')]).toEqual([true, false])
  })
  it('꺾쇠 · 마크다운 고리 · 주소는 글자로만, 안 보이는 글자는 보이게', async () => {
    const evil = '<img src=x onerror=alert(1)> [글](javascript:alert(1)) https://evil.example/x'
    await draw(read((c) => {
      const q = of(c, 'Q7')
      q.title = q.why = q.pickWhy = q.options[0].label = q.options[1].label = of(c, 'Q5').answer.label = of(c, 'Q10').title = evil
      q.posts = []
      of(c, 'Q8').why = `앞\u202e뒤\n다음 줄`
    }))
    expect([all('img').length, block()!.querySelectorAll('a[href*="evil"], a[href^="javascript"]').length, text().split(evil).length - 1]).toEqual([0, 0, 7])
    expect(card('Q8').textContent).toContain('앞⟦U+202E⟧뒤\n다음 줄')
  })
  it('파일의 글을 id · name · value · aria-label · title에 쓰지 않는다', async () => {
    await draw(read((c) => {
      const q = of(c, 'Q7')
      Object.assign(q, { id: 'PLANTED-1', title: 'PLANTED', why: 'PLANTED', pickWhy: 'PLANTED', pick: 'PLANT', options: [{ key: 'PLANT', label: 'PLANTED' }] })
    }))
    await press(radios('PLANTED-1')[0])
    const attrs = [...block()!.querySelectorAll('*')].flatMap((el) => [...el.attributes].map((a) => a.value))
    expect([attrs.filter((v) => v.includes('PLANT')), text().includes('PLANTED')]).toEqual([[], true])
  })
})

describe('갈무리 보기 (BD20)', () => {
  const planted = () =>
    read((c) => {
      c.forEach((q, i) => {
        q.id = `CANARY-${i}`
        q.title = `CANARY-title-${i}`
        q.posts = [{ post: 12, key: 'letter-12' }]
        if (q.hidden) return void (q.why = 'CANARY')
        Object.assign(q, { why: 'CANARY-why', pickWhy: 'CANARY-pick' })
        q.options.forEach((o: any, n: number) => Object.assign(o, { key: `CANARY${n}`, label: `CANARY-label-${n}` }))
        q.pick = 'CANARY1'
        if (q.answer) q.answer = { key: 'CANARY1', label: 'CANARY-answer', date: '2026-12-20' }
      })
    })
  it('쪽을 고른 뒤 켜도 새 칸의 글 0, 공개된 글의 제목도 카드 안에 없다. 숨긴 것은 개수도 없고 라디오 · 줄 · 단추 0', async () => {
    await draw(planted())
    expect(document.body.outerHTML.split('CANARY').length).toBeGreaterThan(20)
    expect(block()!.textContent).toContain('등대지기의 달력')
    await press(radios('CANARY-4')[1])
    await capture(true)
    const html = document.body.outerHTML
    expect([/canary/i.test(html), html.includes('2026-12-20')]).toEqual([false, false])
    expect([block()!.textContent!.includes('등대지기의 달력'), text().includes('등대지기의 달력')]).toEqual([false, true])
    expect(block()!.querySelector('h3')!.firstChild!.textContent).toBe('작가가 고를 것 (3)')
    expect(all('.bm-choice__id').map((s) => s.textContent)).toEqual(['4', '3', '2', '1']) // 숨긴 것을 뺀 차례 번호
    expect([block()!.querySelectorAll('input, button, .bm-line, [data-hidden], .bm-choice__posts').length, /숨긴|편집장 기록/.test(block()!.textContent!)]).toEqual([0, false])
    expect([card('4').querySelectorAll('.bm-option').length, card('4').textContent!.includes('(2) ')]).toEqual([3, true])
  })
  it('틀렸으면 자리 없이', async () => {
    await draw(read((c) => (of(c, 'Q7').must = 1)))
    expect(text()).toContain('choices[4]')
    await capture(true)
    expect([text().includes('choices'), block()!.textContent]).toEqual([false, '작가가 고를 것읽지 못했다: 값의 꼴이 다르다. 기다리는 물음이 없다는 뜻이 아니다'])
  })
})
