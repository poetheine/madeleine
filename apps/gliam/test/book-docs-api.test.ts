// 책과 책의 문서를 오가는 길 (이슈 #217 걸음 5, docs/spec/spec-book-reading.md 3절). 책 · 폴더는 모두 지어낸 것이고 임시 폴더에만 있다
import { mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { bookSites } from '../../docs-server/books'
import { BOOKS, DOCS_EDITION } from '../../docs-server/edition'
import { docsOf } from '../api/books'
import type { BookList } from '../src/entities/book'
import { bookDocsPath, bookPath } from '../src/shared/lens'

const ID = 'post-office'
const TMP = realpathSync(mkdtempSync(join(tmpdir(), 'book-docs-')))
afterAll(() => rmSync(TMP, { recursive: true, force: true }))
const put = (at: string, text = 'PLANTED') => {
  mkdirSync(dirname(at), { recursive: true })
  writeFileSync(at, text)
}
let n = 0
const data = (...places: string[]) => {
  const at = join(TMP, `d${n++}`)
  for (const p of places) put(join(at, 'docs-books', ID, p, 'index.html'))
  return at
}

describe('지어 둔 것이 있나', () => {
  it('자리마다 있음 · 없음만. 첫 쪽이 없거나 가는 길에 고리가 있거나 이름이 이상하면 없음', () => {
    expect([docsOf(data(), ID), docsOf(data('desk'), ID), docsOf(data('desk', 'draft'), ID)]).toEqual([{ desk: false, draft: false }, { desk: true, draft: false }, { desk: true, draft: true }])
    const empty = data()
    mkdirSync(join(empty, 'docs-books', ID, 'desk'), { recursive: true })
    put(join(empty, 'docs-books', ID, 'desk-ledger.json'))
    expect(docsOf(empty, ID).desk).toBe(false)
    for (const at of ['', ID, `${ID}/desk`, `${ID}/desk/index.html`]) {
      const d = data('desk')
      const p = join(d, 'docs-books', at)
      renameSync(p, join(d, 'real'))
      symlinkSync(join(d, 'real'), p)
      expect([at, docsOf(d, ID).desk]).toEqual([at, false])
    }
    const d = data('desk')
    for (const id of ['..', '', '.', `x/../${ID}`, `../docs-books/${ID}`, 'nobody']) expect([id, docsOf(d, id).desk]).toEqual([id, false])
  })

  // 선언(part.ts)을 임시 자리로 열어 책 목록을 묻는다
  async function asked(site: 'author' | 'team', isPublic: boolean) {
    const d = data('desk')
    const given = join(d, 'given')
    put(join(given, 'books/books.json'), JSON.stringify([{ id: ID, title: '우체국 만들기', status: 'drafting', version: '1', path: `books/${ID}`, docs: { desk: true, draft: true, PLANTED: 1 } }, { id: 'nobody', title: '없음', status: 'seed', version: '1', path: 'books/nobody' }]))
    vi.resetModules()
    vi.doMock('@madeleine/db/book-places', async (real) => ({ ...(await real<object>()), bookPlaces: () => ({ shelf: join(d, 'writing'), given, from: 'env' }) }))
    vi.doMock('@madeleine/db/user-folder', async (real) => ({ ...(await real<object>()), PUBLIC: isPublic }))
    try {
      const { default: part } = await import('../api/part')
      const none: any = new Proxy(() => none, { get: (_, k) => (k === 'then' ? (done: (v: unknown[]) => void) => done([]) : none), apply: () => none })
      const roads = new Map<string, (c: unknown) => Promise<unknown>>()
      const add = (path: string, f: (c: unknown) => Promise<unknown>) => void roads.set(path, f)
      part.open(none, { id: site } as never).mount({ get: add, patch: () => undefined, post: () => undefined, put: () => undefined, delete: () => undefined, use: () => undefined } as never)
      return (await roads.get('/books')!({ json: (b: unknown) => JSON.parse(JSON.stringify(b)) })) as BookList
    } finally {
      vi.doUnmock('@madeleine/db/book-places')
      vi.doUnmock('@madeleine/db/user-folder')
    }
  }
  it('쓰는 사이트의 책 목록에만 칸이 있다. 개발 사이트와 공개판에는 지어져 있어도 없고, 파일에 적은 같은 이름의 칸은 나가지 않는다', async () => {
    const list = await asked('author', false)
    expect(list.books.map((b) => b.docs)).toEqual([{ desk: true, draft: false }, { desk: false, draft: false }])
    expect(JSON.stringify(list)).not.toMatch(/PLANTED|docs-books/)
    for (const [site, pub] of [['team', false], ['author', true], ['team', true]] as const) expect([site, pub, (await asked(site, pub)).books.map((b) => 'docs' in b)]).toEqual([site, pub, [false, false]])
  })
})

it('책에서 나가는 길: 데스크와 원문이 서로를 가리키고, 그 책의 Gliam 화면으로 돌아간다. 우리 문서에는 책으로 가는 고리가 없다 (명세 3절)', () => {
  for (const b of BOOKS)
    for (const s of b.sites) {
      const [{ words }] = s.edition.locales
      const out = [...words.top, ...words.end].filter((i) => i.to.startsWith('/') && i.to !== '/').map((i) => [i.label, i.to])
      const [other, label] = s.place === 'desk' ? ['draft', '원문'] : ['desk', '데스크']
      expect(out).toEqual([[label, bookDocsPath(b.id, other as 'desk')], ['책 화면으로', bookPath(b.id)]])
      expect(bookDocsPath(b.id, s.place)).toBe(bookSites([b]).find((x) => x.id === s.place)!.prefix)
    }
  expect(JSON.stringify(DOCS_EDITION)).not.toContain('/docs/books/')
})
