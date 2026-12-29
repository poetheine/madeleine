// 작가의 책 (docs/spec/spec-neurolens-db.md · spec-gliam-forms.md). 고칠 수 있는 칸은 @madeleine/db의 updatePost · updateGroup이 정한다 (잠금에 닿는 칸은 거절)
import { lstatSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { BOOK_ID, EditError, exportManifest, listEdits, manifestStates, openByBook, OvertakenError, readBooks, tilde, updateGroup, updatePost, SHELF_NAME, type BookPlaces, type Db } from '@madeleine/db'
import { BOOKS_FOLDER } from '@madeleine/db/book-places'
import { PUBLIC } from '@madeleine/db/user-folder'
import { CONFIG } from '@madeleine/db/user-dir'
import { jsonBody, type Road } from '@madeleine/gate'
import { readDashboard } from './dashboard.ts'
import { exampleIn } from './make/make.ts'
import { inLine } from './make/mount.ts'

// 문서 서버로 읽게 지어 둔 것이 있나 (이슈 #217 걸음 5, docs/spec/spec-book-reading.md 3절). 있음 · 없음만 — 글 · 이름 · 자리는 읽지도 싣지도 않는다. 가는 길에 고리가 있으면 없는 것으로 본다
export type BookDocs = { desk: boolean; draft: boolean }
export function docsOf(data: string, id: string): BookDocs {
  const kind = (...at: string[]) => lstatSync(join(data, BOOKS_FOLDER, ...at), { throwIfNoEntry: false })
  const has = (place: string) => {
    try {
      return BOOK_ID.test(id) && [[], [id], [id, place]].every((at) => kind(...at)?.isDirectory()) && !!kind(id, place, 'index.html')?.isFile()
    } catch {
      return false
    }
  }
  return { desk: has('desk'), draft: has('draft') }
}

// closed = 만들기 · 들이기의 단추가 눌리지 않는 까닭 (make/mount.ts의 문과 같은 답) · docs = 지어 둔 책을 찾을 자료 폴더. 쓰는 사이트에서만 준다 — 없으면 칸도 없다 (part.ts)
export function mountBooks(app: Road, db: Db, places: BookPlaces, closed?: string, docs?: string) {
  // 책 목록: 순서 · 칸은 books.json 파일(원본)에서, DB 사본의 상태(들여온 시각 · 파일과 같은지 · 파일에 안 들어간 고침 · 정말 다른 칸의 수)를 덧붙인다. differs는 수만이고, 파일을 못 읽으면 null (docs/security/security-book-drift.md BD3). seat는 들인 자리가 지금 파일과 같은지의 낱말 하나 (security-book-drift BD6). 진척 파일은 자리를 싣지 않고 있나만 (docs/security/security-book-dashboard.md BD12)
  // root는 화면에 보이는 글이다: 홈은 ~로 줄인다 — 화면을 찍어 올리면 계정 이름이 남는다. 파일은 이 값으로 열지 않는다
  app.get('/books', async (c) => {
    const { books: list, places: seen } = readBooks(places)
    const open = await openByBook(db)
    const states = await manifestStates(db, list, open)
    const books = list.map(({ row: { dashboard, ...b }, place, clash }) => {
      const id = String(b.id)
      const state = Object.hasOwn(states, id) ? states[id] : undefined // 책 id가 constructor여도
      // 자리 · 가려짐은 줄을 편 뒤에 — 파일에 같은 이름의 칸을 적어도 바꾸지 못한다 (docs/security/security-first-book.md FB18)
      return { ...b, hasDashboard: dashboard != null, hasManifest: !!state, importedAt: state?.importedAt ?? null, fresh: state?.fresh ?? null, pendingEdits: open.get(id)?.length ?? 0, differs: open.has(id) ? (state?.waiting?.length ?? null) : 0, seat: state?.seat, place, clash, noSet: state?.noSet, docs: docs !== undefined && place === 'given' ? docsOf(docs, id) : undefined }
    })
    const first = places.given === null && seen.every((p) => p.state === 'none')
    const example = exampleIn(list)
    return c.json({
      root: tilde(places.given ?? places.shelf),
      source: 'neurolens',
      books,
      places: seen.map((p) => ({ ...p, root: tilde(p.root) })),
      ...(places.from && { from: places.from }),
      ...(PUBLIC && { settings: tilde(join(dirname(places.shelf), CONFIG)) }),
      ...(example && { example: String(example.id) }), // 예시 책이 이미 있으면 그 id
      ...(first && { none: true }),
      ...(closed && { closed }),
    })
  })

  // 책 한 권의 매니페스트: DB에서 다시 짠 것 (화면에서 고친 값이 들어 있다)
  app.get('/books/:id/manifest', async (c) => {
    const id = c.req.param('id')
    const manifest = await exportManifest(db, id)
    if (!manifest) return c.json({ detail: '글 목록을 아직 들이지 않았다 → 책 화면의 “파일에서 다시 들이기”' }, 404)
    return c.json(manifest)
  })

  // 책 한 권의 진척 파일 (이슈 #162 걸음 2): 열 때마다 파일을 바로 읽고 사본을 두지 않는다. 요청은 책 id만 준다 — 파일의 자리는 books.json에서.
  // 파일이 없거나 틀려도 200에 상태 낱말 — 책 화면은 그것 없이도 선다
  app.get('/books/:id/dashboard', (c) => {
    const answer = readDashboard(readBooks(places).books, c.req.param('id'))
    c.header('Cache-Control', 'no-store')
    return answer ? c.json(answer) : c.json({ detail: '책 목록에 없는 책' }, 404)
  })

  // differs = 이 고침이 다른 칸의 마지막 것이다 (작가 홈의 카드가 이 줄만 보인다, security-book-drift.md BD1). 파일을 읽지 못해 모르면 칸마다 마지막 것 모두 — 숨기지 않는다
  app.get('/books/:id/edits', async (c) => {
    const id = c.req.param('id')
    const rows = await listEdits(db, id)
    const open = rows.filter((e) => e.settledAt === null).reverse()
    const book = open.length ? readBooks(places).books.find((b) => b.row.id === id) : undefined
    const waiting = book && (await manifestStates(db, [book], new Map([[id, open]])))[id]?.waiting
    const last = new Set(waiting ?? new Map(open.map((e) => [JSON.stringify([e.target, e.field]), e.id])).values())
    return c.json(rows.map((e) => ({ ...e, ...(last.has(e.id) && { differs: true }) })))
  })

  // 같은 id의 책이 두 자리에 있고 DB 사본이 보이는 책의 것이 아니면, 고침이 가려진 책의 사본에 쌓인다 → 먼저 들이게 한다 (FB19)
  async function rightCopy(id: string) {
    const { books, places: seen } = readBooks(places)
    // 못 읽은 쪽에 같은 id가 있는지 모른다
    const bad = seen.find((p) => p.state === 'bad')
    if (bad) throw new EditError(409, `${bad.name === 'given' ? '원고 폴더' : SHELF_NAME}의 책 목록을 읽지 못해 고치지 않았다. 어느 책의 것인지 알 수 없다. 책 목록 화면에서 까닭을 본다`)
    const book = books.find((b) => b.row.id === id)
    if (!book?.clash) return
    const states = await manifestStates(db, [book])
    if (!Object.hasOwn(states, id) || !states[id].fresh) throw new EditError(409, `같은 id의 책이 ${SHELF_NAME}에도 있고, DB 사본이 지금 보이는 책의 파일과 다르다. 먼저 “파일에서 다시 들이기”를 누른다`)
  }
  app.patch('/books/:id/posts/:key', async (c) => {
    const body = await jsonBody(c)
    try {
      return c.json(await inLine(async () => (await rightCopy(c.req.param('id')), updatePost(db, c.req.param('id'), c.req.param('key'), body))))
    } catch (e) {
      if (e instanceof OvertakenError) return c.json({ detail: e.message, now: e.now }, 409) // 지금 메모를 함께 준다 — 화면이 보이고 작가가 고른다
      throw e
    }
  })
  app.patch('/books/:id/groups/:slug', async (c) => {
    const body = await jsonBody(c)
    return c.json(await inLine(async () => (await rightCopy(c.req.param('id')), updateGroup(db, c.req.param('id'), c.req.param('slug'), body))))
  })
}
