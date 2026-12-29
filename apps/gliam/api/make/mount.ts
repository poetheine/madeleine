// 책과 세트를 만드는 길 셋, 고친 것을 파일에 적거나 버리는 길, 파일에서 다시 들이는 길 (docs/security/security-first-book.md 5절 · 9절 FB1 · FB3 · FB10 · FB11 · FB14). 쓰는 사이트면 어느 판에서나 열리고 개발 사이트에서는 무엇으로도 열리지 않는다.
// 만든 것은 늘 Spring에 생기고, 원고 폴더에서는 고친 값을 적을 때 그 책의 매니페스트 하나만 바꾼다. 만드는 길은 DB 앞에서 끝나고, 들이기가 멈추면 파일을 되돌리지 않고 "파일은 생겼다"로 답한다. 답에 오류 글 · 파일의 값 · 절대 경로를 싣지 않는다
import { readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { EditError, exportManifest, importBook, ImportStop, readBooksToChange, storedBookIds, type BookPlaces, type Db } from '@madeleine/db'
import { manuscriptRoots } from '@madeleine/db/book-places'
import { overlaps } from '@madeleine/db/places'
import { PUBLIC } from '@madeleine/db/user-folder'
import { READ, readCapped, type Ask, type PartSite, type Road, type WriteDoor } from '@madeleine/gate'
import { listSets, readSetList } from '../sets.ts'
import type { Mine } from './files.ts'
import { makeBook, makeSample, makeSet, type Around, type Made } from './make.ts'
import { bodyOf, dropOf, MAKE_BODY_MAX, sealOf } from './names.ts'
import { MakeStop } from './stop.ts'
import { dropCell, HalfStop, previewOf, SeenStop, writeBack } from './write-back.ts'

export const MAKE_TEAM_REASON = '개발 사이트에서는 책의 파일을 만들거나 들이지 않는다 (쓰는 사이트와 같은 파일이다)'
// 닫혔으면 까닭. 화면의 단추도 이 답을 쓴다 (GET /books의 closed) — 화면이 막는 것은 안내이고, 막는 것은 아래의 문이다
export const closedOf = (site: Pick<PartSite, 'id'>): string | undefined => (site.id === 'team' ? MAKE_TEAM_REASON : undefined)

const is = (shape: RegExp) => (method: string, path: string) => method === 'POST' && shape.test(path)
export function makeDoors(site: PartSite) {
  const door = (shape: RegExp): WriteDoor => ({ kind: 'pressed', team: 'never', shape: is(shape), deny: (ask) => site.pressed(ask) ?? closedOf(site) ?? null })
  return {
    'POST /books': door(/^\/api\/books$/),
    'POST /books/example': door(/^\/api\/books\/example$/),
    'POST /books/:id/sets': door(/^\/api\/books\/[^/]+\/sets$/),
    'GET /books/:id/write': READ, // 적기 앞의 미리 보기
    'POST /books/:id/drop': door(/^\/api\/books\/[^/]+\/drop$/),
    'POST /books/:id/write': door(/^\/api\/books\/[^/]+\/write$/),
    'POST /books/:id/import': door(/^\/api\/books\/[^/]+\/import$/),
  } as const
}

const apartOf = (mine: Mine, places: BookPlaces) => () => {
  const { given } = places
  // Spring이 원고 폴더로 가는 고리면 자료 폴더와는 겹치지 않아도 Spring과 겹친다
  if (given !== null && (overlaps(given, mine.dir) || overlaps(given, places.shelf))) throw new MakeStop(409, '원고 폴더와 앱의 자료 폴더가 겹쳐 만들지 않았다. 원고 폴더를 자료 폴더 밖으로 옮긴다')
}

// 만들기에 앞서 읽는 것. 하나라도 못 읽으면 여기서 멈춘다
export function aroundOf(mine: Mine, places: BookPlaces, stored: string[]): Around {
  const { given } = places
  const apart = apartOf(mine, places)
  apart()
  const listed = readBooksToChange(places)
  const roots = manuscriptRoots(places)
  const file = join(mine.dir, 'sets.json')
  let folders: string[] = []
  try {
    if (given !== null) folders = readdirSync(join(given, 'books'))
  } catch {
    throw new MakeStop(409, '원고 폴더의 폴더 이름을 읽지 못해 만들지 않았다 (이름이 겹치는지 모른다)')
  }
  const titles = new Map(listSets(file, roots).sets.map((s) => [s.name, s.title]))
  return { mine, listed, folders, stored, apart, roots, sets: readSetList(file).entries.map((e) => ({ ...e, title: titles.get(e.name) ?? e.name })) }
}

// 한 줄로 세운다: 만들기 · 들이기 · 파일에 적기 · 화면 고치기(../books.ts)가 서로의 사이에 끼어들지 않게
let last: Promise<unknown> = Promise.resolve()
export function inLine<T>(go: () => Promise<T>): Promise<T> {
  const mine = last.then(go)
  last = mine.catch(() => undefined)
  return mine
}

type Req = { header: (name: string) => string | undefined; raw: Request; method: string }
type Reply = { json: (body: object, status?: 200 | 201 | 400 | 403 | 404 | 409 | 413) => Response; req: Req }

const [titleOf, nameOf, nothing] = (['title', 'name', null] as const).map((field) => (raw: string, type: string | undefined) => bodyOf(raw, type, field))

export function mountMake(road: Road, db: Db, doors: ReturnType<typeof makeDoors>, places: BookPlaces, mine: Mine = { dir: dirname(places.shelf), own: PUBLIC }) {
  async function answer<T>(c: Reply, door: WriteDoor, body: (raw: string, type: string | undefined) => T, go: (v: T) => Promise<[object, 200 | 201]>) {
    try {
      const ask: Ask = { method: c.req.method, secFetchSite: c.req.header('sec-fetch-site'), origin: c.req.header('origin') }
      const denied = 'deny' in door ? door.deny(ask) : null // 문지기에 이어 한 번 더
      if (denied) return c.json({ detail: denied }, 403)
      const raw = await readCapped(c.req.raw, MAKE_BODY_MAX)
      if (raw === null) throw new MakeStop(413, `본문은 ${MAKE_BODY_MAX / 1024}KB까지`)
      const text = body(raw, c.req.header('content-type'))
      return c.json(...(await inLine(() => go(text))))
    } catch (e) {
      // 그 밖의 오류는 server.ts의 손잡이가 낱말만 답한다
      if (e instanceof ImportStop) return c.json({ detail: e.message, why: e.why }, 409)
      if (e instanceof SeenStop) return c.json({ detail: e.message, preview: e.preview }, 409)
      if (e instanceof HalfStop) return c.json({ detail: e.message, wrote: e.wrote }, 409)
      if (e instanceof MakeStop) return c.json({ detail: e.message, ...(e.there && { there: e.there }) }, e.status as 409)
      throw e
    }
  }
  const around = async () =>
    aroundOf(
      mine,
      places,
      await storedBookIds(db).catch(() => {
        throw new MakeStop(409, 'DB를 읽지 못해 만들지 않았다 (남은 사본과 이름이 겹치는지 모른다)')
      }),
    )
  const listed = (id: string) => {
    const book = readBooksToChange(places).books.find((b) => b.row.id === id)
    if (!book) throw new MakeStop(404, '책 목록에 없는 책')
    return String(book.row.id)
  }
  // 파일은 이미 생겼다 → 들이기가 어떻게 멈추든 만든 것을 알린다
  async function bring(made: Made) {
    try {
      if (!made.existed || !(await exportManifest(db, made.id))) await importBook(db, made.id, places)
      return { ...made, imported: true }
    } catch (e) {
      const known = e instanceof EditError
      return { ...made, imported: false, detail: known ? e.message : '파일은 생겼지만 DB에 들이지 못했다' }
    }
  }

  road.post('/books', (c) => answer(c as Reply, doors['POST /books'], titleOf, async (title) => [await bring(makeBook(await around(), title)), 201]))
  road.post('/books/example', (c) =>
    answer(c as Reply, doors['POST /books/example'], nothing, async () => {
      const made = makeSample(await around())
      return [await bring(made), made.existed ? 200 : 201]
    }),
  )
  road.post('/books/:id/sets', (c) => answer(c as Reply, doors['POST /books/:id/sets'], nameOf, async (name) => [makeSet(await around(), listed(c.req.param('id')), name), 201]))
  // 고친 것을 파일에 적기 (10절): 미리 보기 → 본 것의 지문을 돌려주면 적고, 바로 들인다 — 고침이 "파일에 들어감"으로 닫힌다
  const who = (c: { req: { param: (name: 'id') => string } }): Parameters<typeof previewOf> => [db, places, mine, c.req.param('id'), apartOf(mine, places)]
  road.get('/books/:id/write', async (c) => {
    c.header('Cache-Control', 'no-store')
    return c.json(await inLine(() => previewOf(...who(c))))
  })
  road.post('/books/:id/write', (c) =>
    answer(c as Reply, doors['POST /books/:id/write'], sealOf, async (seal) => {
      const wrote = await writeBack(who(c), seal)
      try {
        const { filed } = await importBook(db, c.req.param('id'), places)
        return [{ ...wrote, filed }, 200]
      } catch (e) {
        if (wrote.file === null) throw e
        throw new HalfStop(wrote, e instanceof ImportStop ? (e.after ?? e.message) : e instanceof EditError ? e.message : undefined)
      }
    }),
  )
  road.post('/books/:id/drop', (c) =>
    answer(c as Reply, doors['POST /books/:id/drop'], dropOf, async (given) => {
      const { dropped } = await dropCell(who(c), given)
      return [{ dropped, preview: await previewOf(...who(c)) }, 200]
    }),
  )
  road.post('/books/:id/import', (c) =>
    answer(c as Reply, doors['POST /books/:id/import'], nothing, async () => {
      const { groups, posts } = await importBook(db, listed(c.req.param('id')), places)
      return [{ groups, posts }, 200]
    }),
  )
}
