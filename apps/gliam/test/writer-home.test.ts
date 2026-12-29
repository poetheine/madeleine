// 작가 홈의 줄 시험 (docs/plan/plan-persona-home.md 단위 4). 돌리는 길은 related.test.ts와 같다. 값은 목업이다
import { bookRows, editRows, publishedRows } from '../src/widgets/writer-home'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (v: unknown) => { toBe: (x: unknown) => void; toEqual: (x: unknown) => void }

const book = (id: string, over: object = {}) => ({ id, title: `책 ${id}`, status: 'seed', version: '0', path: '', hasManifest: false, importedAt: null, fresh: null, pendingEdits: 0, ...over })
const post = (key: string, title: string | null, no?: number, published: string | null = null) => ({
  key,
  title,
  episode: null,
  brunch: no === undefined ? null : { no, url: '', published, fileName: null, fixed: false },
  file: null,
  authorship: 'author',
  description: '본문이 아닌 메모',
})
const manifest = (...posts: ReturnType<typeof post>[]) => ({ title: 'm', groups: [{ title: '묶음 하나', kind: 'magazine', slug: 'one', url: null, include: true, posts }] })
const show = { status: (s: string) => `상태 ${s}`, when: (s: string) => s.slice(0, 10) }

describe('bookRows — 책 목록과 같은 차례', () => {
  it('사본이 있는 책만 글 수 · 들여온 때 · 파일과 같은지', () => {
    const a = book('a')
    const b = book('b', { hasManifest: true, importedAt: '2026-11-13T00:00:00Z', fresh: true })
    const c = book('c', { hasManifest: true, importedAt: '2026-11-14T00:00:00Z', fresh: false })
    const rows = bookRows([a, b, c], [{ book: b, manifest: manifest(post('x', 'x'), post('y', 'y')) }], show)
    expect(rows[0]).toEqual({ id: 1, title: '책 a', status: '상태 seed', posts: '', imported: '', fresh: '' })
    expect(rows[1]).toEqual({ id: 2, title: '책 b', status: '상태 seed', posts: '글 2', imported: '들여옴 2026-11-13', fresh: '파일과 같음' })
    expect(rows[2].fresh).toBe('파일이 바뀜')
  })
})

describe('editRows — 서버가 다른 칸이라고 한 것만, 최근 것부터', () => {
  const edit = (id: number, at: string, target: string, field: string, differs?: true) => ({ id, at, bookId: 'a', target, field, before: '앞', after: '뒤', settledAt: null, outcome: null, differs })
  it('같은 칸의 앞 고침 · 되돌아온 칸은 빠지고, 고친 값은 싣지 않는다', () => {
    const rows = editRows([
      {
        book: book('a'),
        manifest: manifest(post('k1', '글 하나', 12)),
        edits: [
          edit(1, '2026-11-20T00:00:00Z', 'post:k1', 'description', true),
          edit(2, '2026-11-22T00:00:00Z', 'group:one', 'include', true),
          edit(3, '2026-11-21T00:00:00Z', 'post:gone:1', 'checks.facts', true),
          edit(4, '2026-11-23T00:00:00Z', 'post:k1', 'description'),
        ],
      },
    ])
    expect(rows).toEqual([
      { id: 2, post: '묶음 하나', book: '책 a', field: '책에 넣음', at: '2026-11-22T00:00:00Z' },
      { id: 3, post: 'post:gone:1', book: '책 a', field: '사실 점검', at: '2026-11-21T00:00:00Z' },
      { id: 1, post: '12 글 하나', book: '책 a', field: '메모', at: '2026-11-20T00:00:00Z' },
    ])
  })
})

describe('publishedRows — 발행일이 있는 글만, 때로 견준다', () => {
  it('시간대가 다른 글자여도 최근 것부터', () => {
    const rows = publishedRows([
      { book: book('a'), manifest: manifest(post('1', '하나', 1, '2026-11-20T01:00:00+09:00'), post('2', '둘', 2), post('3', null, 3, '2026-11-19T20:00:00Z'), post('4', '넷')) },
    ])
    expect(rows).toEqual([
      { id: 1, no: '3', title: '제목 없음', book: '책 a', published: '2026-11-19T20:00:00Z' },
      { id: 2, no: '1', title: '하나', book: '책 a', published: '2026-11-20T01:00:00+09:00' },
    ])
  })
})
