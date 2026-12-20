// 책의 진척 파일을 읽는 길 (이슈 #162 걸음 2, docs/security/security-book-dashboard.md BD1 ~ BD9 · BD12). 파일은 모두 임시 폴더의 지어낸 것
import { mkdirSync, realpathSync, symlinkSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BOOK_ID, bookFile, manifestPath, tilde } from '@madeleine/db'
import { FILE_MAX, issueBaseOf, LIMITS, parseDashboard } from '../api/dashboard'
import { mountBooks } from '../api/books'
import { BOOK_ID as SET_BOOK_ID } from '../api/sets/read'
import { okOf, sample, sweep, world } from './dashboard-world'

afterEach(sweep)
const parse = (v: unknown) => parseDashboard(typeof v === 'string' ? v : JSON.stringify(v))
// 원본 하나를 고쳐 읽는다
const tweak = (edit: (d: any) => void) => {
  const d = sample()
  edit(d)
  return parse(d)
}

describe('지어낸 파일 다섯', () => {
  it('저마다 제 상태 낱말로', () => {
    const w = world()
    expect(w.read('wind-map')?.state).toBe('ok')
    const gates = okOf(w.read('winter-notes'))
    expect([gates.gates.length, gates.items, gates.posts, gates.issueBase]).toEqual([2, [], [], null])
    expect(w.read('salt-road')).toEqual({ state: 'missing' })
    expect(w.read('paper-boat')).toEqual({ state: 'bad', why: 'shape', at: 'items[0].tasks.draft' })
    expect(w.read('far-lamp')).toEqual({ state: 'blocked', why: 'path' })
    expect(w.read('blank-page')).toEqual({ state: 'none' })
  })
  it('새 칸(version · turn · issues · key · provisional)이 없는 지금의 꼴도 읽힌다', () => {
    const d = okOf(tweak((v) => {
      delete v.version
      delete v.issues
      for (const g of v.book.gates) delete g.turn
      for (const p of v.posts) delete p.key
      for (const t of v.postTasks) delete t.provisional
    }))
    expect([d.issueBase, d.gates.map((g) => g.turn), d.posts.map((p) => p.key).filter(Boolean), d.postSteps.some((s) => s.provisional)]).toEqual([null, [null, null, null, null, null], [], false])
    expect(okOf(parse('{}')).items).toEqual([])
  })
})

describe('책 id와 경로 (BD1 ~ BD3)', () => {
  it('책 id의 꼴은 세트 쪽과 같다', () => expect(String(BOOK_ID)).toBe(String(SET_BOOK_ID)))
  it('목록에 없거나 폴더 이름으로 못 쓰는 id는 null(404) — 목록 안에 ..이 적혀 있어도', () => {
    const w = world()
    for (const id of ['..', '.', 'a/b', '', 'no-such-book', '__proto__']) expect([id, w.read(id)]).toEqual([id, null])
    for (const id of ['..', '.', 'wind-map/desk']) expect([id, w.read(id, 'books.json')]).toEqual([id, null])
  })
  it('칸 값의 꼴이 다르면 거절', () => {
    const w = world()
    w.put('x.json', '{}')
    w.put('books/wind-map/.claude/x.json', '{}')
    for (const v of ['../x.json', '/x.json', join(w.root, 'x.json'), 'a/../x.json', './desk/progress.json', 'desk//progress.json', '.claude/x.json', 'C:\\x.json', 'C:/x.json', 'a.md', '', 'x.json\0', 5, ['desk/progress.json'], {}, true])
      expect([v, w.read('wind-map', v)]).toEqual([v, { state: 'blocked', why: 'path' }])
    expect(w.read('wind-map', 'desk/progress.json')?.state).toBe('ok')
  })
  it('실제 경로로 책 폴더 밖이면 거절하고 바깥 글을 싣지 않는다 — 고리 파일 · 고리 폴더 · 고리로 된 책 폴더 · 앞 글자가 같은 옆 폴더 · 폴더', () => {
    const w = world()
    const secret = JSON.stringify({ meta: { note: 'OUTSIDE' } })
    w.put('out/x.json', secret)
    w.put('books/wind-map-2/x.json', secret)
    w.put('books/wind-map/note.md', secret)
    w.put('books/wind-map/.claude/s.json', secret)
    mkdirSync(join(w.dir, 'wind-map/dir.json'))
    symlinkSync(join(w.root, 'out/x.json'), join(w.dir, 'wind-map/link.json'))
    symlinkSync(join(w.root, 'out'), join(w.dir, 'wind-map/linked'))
    symlinkSync(join(w.dir, 'wind-map-2/x.json'), join(w.dir, 'wind-map/near.json'))
    symlinkSync(join(w.dir, 'wind-map/note.md'), join(w.dir, 'wind-map/md.json'))
    symlinkSync(join(w.dir, 'wind-map/.claude/s.json'), join(w.dir, 'wind-map/dot.json'))
    symlinkSync(join(w.root, 'out'), join(w.dir, 'linked-book'))
    symlinkSync(join(w.dir, 'wind-map/desk/progress.json'), join(w.dir, 'wind-map/inner.json'))
    const answers = [...['link.json', 'linked/x.json', 'near.json', 'md.json', 'dot.json', 'dir.json'].map((v) => w.read('wind-map', v)), w.read('linked-book', 'x.json')]
    expect(answers.map((a) => a?.state === 'blocked' && a.why)).toEqual(['outside', 'outside', 'outside', 'path', 'path', 'open', 'outside'])
    expect(JSON.stringify(answers)).not.toContain('OUTSIDE')
    expect(w.read('wind-map', 'inner.json')?.state).toBe('ok') // 폴더 안을 가리키는 고리는 괜찮다
  })
  it('대소문자 · NFC와 NFD가 다른 이름에 던지지 않는다', () => {
    const w = world()
    w.put('books/wind-map/진척.json', '{}')
    for (const v of ['진척.json'.normalize('NFC'), '진척.json'.normalize('NFD'), 'DESK/Progress.json']) expect(['ok', 'missing']).toContain(w.read('wind-map', v)?.state)
  })
  it('매니페스트의 자리도 같은 함수를 지난다 (F1)', () => {
    const w = world()
    w.put('out.json', '{}')
    w.put('books/wind-map/manifest.json', '{}')
    mkdirSync(join(w.dir, 'wind-map/dir.json'))
    symlinkSync(join(w.root, 'out.json'), join(w.dir, 'wind-map/link.json'))
    expect(manifestPath({ id: 'wind-map', manifest: 'manifest.json' }, w.dir)).toBe(realpathSync(join(w.dir, 'wind-map/manifest.json')))
    for (const [id, manifest] of [['wind-map', 'link.json'], ['wind-map', 'dir.json'], ['wind-map', 'none.json'], ['..', 'out.json'], ['wind-map', '../books.json'], ['wind-map', null]] as const) expect([id, manifest, manifestPath({ id, manifest }, w.dir)]).toEqual([id, manifest, null])
    expect(bookFile('wind-map', 'manifest.json', join(w.root, 'nowhere'))).toEqual({ ok: false, why: 'missing' })
  })
})

describe('한도와 꼴 (BD4 · BD5)', () => {
  it('크기는 해석하기 전에', () => {
    const w = world()
    const fill = (n: number) => `{}${' '.repeat(n - 2)}`
    w.put('books/wind-map/edge.json', fill(FILE_MAX))
    w.put('books/wind-map/over.json', fill(FILE_MAX + 1).replace('{}', '{{'))
    expect([w.read('wind-map', 'edge.json')?.state, w.read('wind-map', 'over.json')]).toEqual(['ok', { state: 'bad', why: 'large' }])
  })
  it('개수와 글자 수: 한도는 되고 하나 더는 그 칸을 적어 알린다 · 141줄은 통과', () => {
    const many = (n: number, one: unknown) => Array.from({ length: n }, () => one)
    const post = { title: '글', tasks: {} }
    const cases: [number, string, (d: any, n: number) => void][] = [
      [LIMITS.posts, 'posts', (d, n) => (d.posts = many(n, post))],
      [LIMITS.items, 'items', (d, n) => (d.items = many(n, { title: '거리' }))],
      [LIMITS.gates, 'book.gates', (d, n) => (d.book.gates = many(n, { title: '관문' }))],
      [LIMITS.facts, 'book.facts', (d, n) => (d.book.facts = many(n, { label: '가', value: '나' }))],
      [LIMITS.steps, 'tasks', (d, n) => ((d.tasks = many(n, 0).map((_, i) => ({ key: `k${i}`, label: '단계' }))), (d.items = []))],
      [LIMITS.itemPosts, 'items[0].posts', (d, n) => (d.items = [{ title: '거리', posts: many(n, 1) }])],
      [LIMITS.text, 'meta.note', (d, n) => (d.meta.note = '가'.repeat(n))],
    ]
    for (const [max, at, set] of cases) {
      expect([at, tweak((d) => set(d, max)).state]).toEqual([at, 'ok'])
      expect(tweak((d) => set(d, max + 1))).toEqual({ state: 'bad', why: 'many', at })
    }
    expect(okOf(tweak((d) => (d.posts = many(141, post)))).posts.length).toBe(141)
  })
  it('값의 꼴이 틀리면 어느 칸인지까지만', () => {
    const at = (edit: (d: any) => void) => {
      const a = tweak(edit)
      return a.state === 'bad' ? `${a.why} ${a.at}` : a.state
    }
    for (const v of [101, -1, '50', true, [], {}]) expect([v, at((d) => (d.items[3].tasks.fact = v))]).toEqual([v, 'shape items[3].tasks.fact'])
    expect(at((d) => (d.version = 2))).toBe('version version')
    expect(at((d) => (d.book.gates[0].turn = 'me'))).toBe('shape book.gates[0].turn')
    expect(at((d) => (d.book.gates[1].issue = '1/../..'))).toBe('shape book.gates[1].issue')
    expect(at((d) => (d.posts[2].title = 5))).toBe('shape posts[2].title')
    expect(at((d) => (d.tasks[0].key = '<img>'))).toBe('shape tasks[0].key')
    expect(at((d) => (d.tasks[1].key = d.tasks[0].key))).toBe('shape tasks[1].key')
    expect(at((d) => (d.postTasks[1].from = 'elsewhere'))).toBe('shape postTasks[1].from')
    expect(at((d) => (d.items = {}))).toBe('shape items')
    for (const v of ['[]', 'null', '5']) expect([v, parse(v).state]).toEqual([v, 'bad'])
  })
  it('물려받은 이름을 값으로 읽지 않는다', () => {
    const raw = '{"tasks":[{"key":"constructor","label":"가"}],"items":[{"title":"거리","tasks":{"__proto__":{"constructor":50}}}]}'
    expect(okOf(parse(raw)).items[0].values).toEqual([null])
    expect(parse('{"tasks":[{"key":"__proto__","label":"가"}]}').state).toBe('bad')
  })
})

describe('답에 싣지 않는 것 (BD5 · BD7 · BD12)', () => {
  it('모르는 칸 · 그리지 않는 칸(credit · source · id …)의 글 0', () => {
    const a = tweak((d) => {
      for (const o of [d, d.meta, d.book, d.issues, d.book.gates[0], d.book.facts[0], d.posts[0], d.posts[0].tasks, d.items[0], d.items[0].tasks, d.tasks[0]]) o.extra = 'PLANTED'
      d.meta.source = ['PLANTED']
      d.book.credit = d.book.title = d.items[0].from = d.items[0].id = 'PLANTED'
    })
    expect(a.state).toBe('ok')
    expect(JSON.stringify(a)).not.toContain('PLANTED')
  })
  it('오류의 답과 터미널에 파일의 글 · 경로 0', () => {
    const said = (['log', 'warn', 'error', 'info'] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => undefined))
    const w = world()
    w.put('books/wind-map/a.json', '{"PLANTED": oops')
    w.put('books/wind-map/b.json', JSON.stringify({ items: [{ title: ['PLANTED'] }] }))
    const text = JSON.stringify([w.read('wind-map', 'a.json'), w.read('wind-map', 'b.json'), w.read('wind-map', 'PLANTED.json'), w.read('wind-map', '../PLANTED.json')])
    expect(text).not.toMatch(/PLANTED|gliam-dash|oops/)
    expect(said.flatMap((s) => s.mock.calls)).toEqual([])
    vi.restoreAllMocks()
  })
  it('두 길: 목록에는 있나만, 진척 길은 200 · 모르는 책은 404 — 어느 답에도 적힌 경로 0', async () => {
    const w = world()
    const roads = new Map<string, (c: unknown) => unknown>()
    const add = (path: string, f: (c: unknown) => unknown) => void roads.set(path, f)
    // 표가 빈 DB: 어떤 물음에도 줄 0
    const none: any = new Proxy(() => none, { get: (_, k) => (k === 'then' ? (done: (v: unknown[]) => void) => done([]) : none), apply: () => none })
    mountBooks({ get: add, patch: () => undefined } as never, none, w.places)
    const ask = async (path: string, id = '') => {
      const out = { status: 200, body: undefined as any, heads: {} as Record<string, string> }
      await roads.get(path)!({ req: { param: () => id }, header: (k: string, v: string) => (out.heads[k] = v), json: (body: unknown, status = 200) => Object.assign(out, { body, status }) })
      return out
    }
    const list = await ask('/books')
    expect(list.body.books.map((b: { id: string; hasDashboard: boolean }) => [b.id, b.hasDashboard])).toEqual([['wind-map', true], ['winter-notes', true], ['salt-road', true], ['paper-boat', true], ['far-lamp', true], ['blank-page', false]])
    expect([list.body.root, list.body.none]).toEqual([tilde(w.root), undefined])
    mountBooks({ get: add, patch: () => undefined } as never, none, { shelf: join(homedir(), '.no-such-folder-of-mine/writing'), given: null, from: null })
    expect((await ask('/books')).body).toMatchObject({ root: '~/.no-such-folder-of-mine/writing', books: [], none: true }) // 보이는 값에 홈의 절대 경로가 없다
    mountBooks({ get: add, patch: () => undefined } as never, none, w.places)
    const all = await Promise.all(w.books.map((b) => ask('/books/:id/dashboard', b.id)))
    expect(all.map((a) => [a.status, a.body.state])).toEqual([[200, 'ok'], [200, 'ok'], [200, 'missing'], [200, 'bad'], [200, 'blocked'], [200, 'none']])
    expect(all[0].heads).toEqual({ 'Cache-Control': 'no-store' })
    expect(JSON.stringify([list.body.books, all])).not.toMatch(/progress\.json|desk\/|gliam-dash/)
    expect((await ask('/books/:id/dashboard', '..')).status).toBe(404)
  })
})

describe('이슈 번호 앞 주소 (BD8)', () => {
  it('http · https, 계정 · ? · # 없음, 300자까지. 끝에 / 를 붙인다', () => {
    expect(issueBaseOf('https://git.example.com/mock/issues')).toBe('https://git.example.com/mock/issues/')
    expect(issueBaseOf('http://127.0.0.1:43999/mock/issues/')).toBe('http://127.0.0.1:43999/mock/issues/')
    for (const v of ['javascript:alert(1)', 'data:text/html,x', '//host/x', '/x', 'https://git.example@evil.example/', `https://${'a:b'}@host/`, 'https://host/?x=', 'https://host/#', 'https://', 'https:\\\\host', 'https://host/ x', '', null, 5, `https://host/${'a'.repeat(300)}`]) expect([v, issueBaseOf(v)]).toEqual([v, null])
  })
  it('틀린 주소는 파일을 막지 않는다', () => expect(okOf(tweak((d) => (d.issues = { base: 'javascript:alert(1)' }))).issueBase).toBe(null))
})
