// 홈 카드의 거름과 세기 시험 (docs/plan/plan-persona-home-next.md 새 2 "검사의 빈틈" · 새 4 · 새 8 조각 2). 값은 모두 목업이다. 두 덩이:
// 1. 늘 돈다 — DB 없이: 시간대마다 하루 · 한 주의 경계 · 거름 글 · 레이블 이름 찾기 · 주소
// 2. 두 DB에서 — 내장 DB로는 늘, 시험용 임시 PostgreSQL 클러스터로는 MADELEINE_TEST_PG_PORT(43900 ~ 43999만)를 준 때만 (db-lab.ts). 사용자의 클러스터 · DB에는 닿지 않는다
import { PgDialect } from '../../../packages/db/node_modules/drizzle-orm/pg-core/index.js'
import { getTableColumns } from '../../../packages/db/node_modules/drizzle-orm/index.js'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { mountCount } from '../../core-api/src/pages.ts'
import { answerError, errorDetail, errorLog } from '../../core-api/src/error-detail.ts'
import { countRows, labelFinder, listRows } from '../../../packages/db/src/data.ts'
import { readKeywordsOf } from '../../../packages/db/src/home-keywords.ts'
import { gatherCues } from '../../../packages/db/src/cue.ts'
import { filterWhere, lensWhere, parseFilters, startOfDay, type LabelLook } from '../../../packages/db/src/row-filter.ts'
import { HOME_LENS, homeLensOf } from '../../../schemas/home-reads.ts'
import { keywordLinks } from '../../../packages/db/src/tables/portal/keyword-links.ts'
import { keywords } from '../../../packages/db/src/tables/portal/keywords.ts'
import { memos } from '../../../packages/db/src/tables/portal/memos.ts'
import { links } from '../../../packages/db/src/tables/portal/links.ts'
import { shopping } from '../../../packages/db/src/tables/parent/shopping.ts'
import { getCount, getRows } from '../src/entities/page-data'
import { matchLabels } from '../src/entities/label/model/types'
import { readSection } from '../src/pages/schema-page/model/read-section'
import { LABS, openLab, type LabDb } from './db-lab'

const ZONE = process.env.TZ
const inZone = <T>(zone: string, fn: () => T): T => {
  process.env.TZ = zone
  try {
    return fn()
  } finally {
    if (ZONE === undefined) delete process.env.TZ
    else process.env.TZ = ZONE
  }
}

const sqlOf = (table: unknown, filters: string[], today?: string, look?: LabelLook) =>
  filterWhere(getTableColumns(table as never) as never, parseFilters(filters), today, look).map((s) => {
    const q = new PgDialect().sqlToQuery(s as never)
    return [q.sql, q.params]
  })
const spanOf = (zone: string, is: 'today' | 'week', day: string) => inZone(zone, () => (sqlOf(links, [`updatedAt:${is}`], day)[0][1] as string[]).map((v) => new Date(v).toISOString()))

describe('때 칸의 하루 · 한 주 — 이 PC의 시간대', () => {
  it('서울: 자정 바로 앞뒤', () => {
    expect(spanOf('Asia/Seoul', 'today', '2026-12-16')).toEqual(['2026-12-15T15:00:00.000Z', '2026-12-16T15:00:00.000Z'])
    expect(sqlOf(links, ['updatedAt:today'], '2026-12-16')[0][0]).toBe('("portal"."links"."updated_at" >= $1 and "portal"."links"."updated_at" < $2)')
  })
  it('한 주는 월요일의 첫 순간부터 다음 월요일 앞까지 — 첫날 · 끝날에 물어도 같다', () => {
    for (const d of ['2026-12-14', '2026-12-16', '2026-12-20']) expect(spanOf('Asia/Seoul', 'week', d)).toEqual(['2026-12-13T15:00:00.000Z', '2026-12-20T15:00:00.000Z'])
    expect(spanOf('Asia/Seoul', 'week', '2027-01-01')).toEqual(['2026-12-27T15:00:00.000Z', '2027-01-03T15:00:00.000Z'])
  })
  it('서머타임: 23시간 · 25시간인 날, 그 주', () => {
    expect(spanOf('America/New_York', 'today', '2026-03-08')).toEqual(['2026-03-08T05:00:00.000Z', '2026-03-09T04:00:00.000Z'])
    expect(spanOf('America/New_York', 'today', '2026-11-01')).toEqual(['2026-11-01T04:00:00.000Z', '2026-11-02T05:00:00.000Z'])
    expect(spanOf('America/New_York', 'week', '2026-11-01')).toEqual(['2026-10-26T04:00:00.000Z', '2026-11-02T05:00:00.000Z'])
  })
  it('자정이 없는 날(산티아고)은 01시부터, 자정이 두 번인 날(아바나)은 앞의 자정부터', () => {
    expect(inZone('America/Santiago', () => startOfDay('2026-09-06').toISOString())).toBe('2026-09-06T04:00:00.000Z')
    expect(inZone('America/Havana', () => startOfDay('2026-11-01').toISOString())).toBe('2026-11-01T04:00:00.000Z')
  })
  it('날짜 칸은 전과 같이 날짜 글자로', () => {
    expect(sqlOf(shopping, ['boughtOn:today'], '2026-12-16')).toEqual([['"parent"."shopping"."bought_on" = $1', ['2026-12-16']]])
  })
})

describe('빈 목록 · 레이블', () => {
  it('empty: 목록 칸은 빈 목록도, 글 · 날짜 칸은 전과 같다', () => {
    expect(sqlOf(links, ['lens:empty'])).toEqual([['("portal"."links"."lens" is null or cardinality("portal"."links"."lens") = 0)', []]])
    expect(sqlOf(links, ['labelIds:empty'], undefined, { find: () => 0, alive: [1, 4] })).toEqual([['("portal"."links"."label_ids" is null or not "portal"."links"."label_ids" && $1)', ['{1,4}']]])
    expect(sqlOf(links, ['labelIds:empty'], undefined, { find: () => 0, alive: [] })).toEqual([['true', []]])
    expect(sqlOf(shopping, ['boughtOn:empty'])).toEqual([['"parent"."shopping"."bought_on" is null', []]])
  })
  it('label은 찾은 id로만 들어간다. 다른 칸 · 이름 없음 · 다른 거름의 값은 거절', () => {
    const asked: string[] = []
    const find = { find: (n: string) => (asked.push(n), 7), alive: [7] }
    expect(sqlOf(links, ["labelIds:label:가:마' or 1=1"], undefined, find)).toEqual([['"portal"."links"."label_ids" @> $1', ['{7}']]])
    expect(asked).toEqual(["가:마' or 1=1"])
    for (const bad of ['labelIds:label', 'labelIds:label:', 'labelIds:label: ', 'note:empty:x', 'lens:label:a', 'note:label:a']) expect(() => sqlOf(links, [bad], undefined, find)).toThrow()
  })
  const all = [
    { id: 1, name: 'Kiln 가마', nameKey: 'kiln 가마', deletedAt: null },
    { id: 2, name: '비밀 이름', nameKey: '비밀 이름', deletedAt: null },
    { id: 3, name: '옛것', nameKey: '옛것', deletedAt: new Date() },
  ]
  it('이름은 레이블을 만들 때의 규칙으로 같게 본다 (대소문자 · 빈칸 · 전각 · 풀어 쓴 한글)', () => {
    const find = labelFinder(all)
    for (const n of ['Kiln 가마', ' kiln   가마 ', 'ＫＩＬＮ 가마', 'kiln 가마'.normalize('NFD')]) expect(find(n)).toBe(1)
  })
  it('이름이 바뀐 레이블: 옛 이름은 404이고, 비슷한 다른 레이블을 가리키지 않는다', () => {
    const renamed = [{ id: 1, name: '가마 온도', nameKey: '가마 온도', deletedAt: null }, { id: 4, name: '가마_터', nameKey: '가마_터', deletedAt: null }]
    for (const old of ['가마', '가마온도', '가마 터', '온도', '1']) {
      let status = 0
      try {
        labelFinder(renamed)(old)
      } catch (e) {
        status = (e as { status: number }).status
      }
      expect([old, status]).toEqual([old, 404])
    }
  })
  it('없는 이름 · 휴지통은 까닭으로 거절하고, 다른 이름은 싣지 않는다', () => {
    const why = (n: string) => {
      try {
        return String(labelFinder(all)(n))
      } catch (e) {
        return (e as Error).message
      }
    }
    expect(why('가마')).toContain('「가마」 레이블이 없다')
    expect(why('옛것')).toContain('휴지통에 있다')
    for (const n of ['가마', '옛것', 'x'.repeat(5000)]) expect([/비밀|Kiln/.test(why(n)), why(n).length < 120]).toEqual([false, true])
  })
})

describe('잡지 않은 오류의 답 (security-home-cards.md F5)', () => {
  it('오류 글 · 경로 · 질의를 싣지 않고 낱말만', () => {
    const file = Object.assign(new Error("ENOENT: no such file, open '/srv/mock/secret.json'"), { code: 'ENOENT' })
    expect(errorDetail(file)).toBe('서버에서 오류가 났다 (ENOENT)')
    expect(errorDetail(new Error('Failed query: select secret', { cause: Object.assign(new Error('x'), { code: '42P01' }) }))).toBe('서버에서 오류가 났다 (42P01)')
    for (const e of ['/srv/mock', new Error('/srv/mock'), null, { code: '/srv/mock' }]) expect(errorDetail(e)).toBe('서버에서 오류가 났다')
    expect(errorLog(file).includes('/srv/mock/secret.json')).toBe(false)
    expect(errorLog(file)).toContain('home-filter.test')
  })
  it('server.ts의 onError가 이것을 쓴다', () => {
    const text = readFileSync(new URL('../../core-api/src/server.ts', import.meta.url), 'utf8')
    expect(/detail: String\(/.test(text)).toBe(false)
    expect(text).toContain('app.onError(answerError)')
  })
})

describe('거름 keyword — 키워드 하나에 붙은 링크', () => {
  it('번호는 매개 변수로, 사이트 내비게이션으로 붙은 것은 뺀다', () => {
    const [[text, params]] = sqlOf(links, ['id:keyword:keyword:12'])
    expect([text, params]).toEqual(['exists (select 1 from "portal"."keyword_links" where "portal"."keyword_links"."link_id" = "portal"."links"."id" and "portal"."keyword_links"."keyword_id" = $1 and "portal"."keyword_links"."role" <> \'nav\')', [12]])
  })
  it('이름 · 다른 꼴의 번호 · 다른 칸 · 다른 표는 거절', () => {
    for (const bad of ['id:keyword', 'id:keyword:가마', 'id:keyword:12', 'id:keyword:link:12', 'id:keyword:keyword:0', "id:keyword:keyword:1' or 1=1", 'labelIds:keyword:keyword:12']) expect(() => sqlOf(links, [bad])).toThrow()
    expect(() => sqlOf(shopping, ['id:keyword:keyword:12'])).toThrow()
  })
})

describe('거름 situation — 상황에 담긴 것 (security-situations.md SI3)', () => {
  it('링크와 키워드의 situationIds에서만. id는 매개 변수로', () => {
    expect(sqlOf(links, ['situationIds:situation:s-aaaaaa'])).toEqual([['"portal"."links"."situation_ids" @> $1', ['{"s-aaaaaa"}']]])
    expect(sqlOf(keywords, ['situationIds:situation:s-aaaaaa'])).toEqual([['"portal"."keywords"."situation_ids" @> $1', ['{"s-aaaaaa"}']]])
  })
  it('값 없음 · 꼴이 틀림 · 다른 칸 · 다른 표는 400', () => {
    const why = (table: unknown, f: string) => {
      try {
        return sqlOf(table, [f])
      } catch (e) {
        return (e as { status: number }).status
      }
    }
    for (const bad of ['situationIds:situation', 'situationIds:situation:', 'situationIds:situation:writer', 'situationIds:situation:S-AAAAAA', 'situationIds:situation: s-aaaaaa', "situationIds:situation:s-aaaaaa' or 1=1", 'situationIds:situation:s-aaaaaa,s-bbbbbb', 'situationIds:label:s-aaaaaa', 'lens:situation:s-aaaaaa', 'note:situation:s-aaaaaa']) expect([bad, why(links, bad)]).toEqual([bad, 400])
    for (const table of [memos, shopping]) expect(why(table, 'situationIds:situation:s-aaaaaa')).toBe(400)
  })
})

describe('렌즈 — 홈 카드가 보이는 페르소나를 따른다 (새 9-15)', () => {
  it('정하는 값은 한 곳. 작가만, 링크와 키워드만', () => {
    expect([...HOME_LENS]).toEqual(['writer'])
    expect([['writer', 'portal.links'], ['writer', 'portal.keywords'], ['writer', 'writer.books'], ['ceo', 'portal.links'], ['parent', 'portal.links']].map(([p, t]) => homeLensOf(p, t))).toEqual(['writer', 'writer', undefined, undefined, undefined])
  })
  it('아는 페르소나와 자료가 아니면 거절한다. 안 적으면 거르지 않고, 페르소나는 매개 변수로 들어간다', () => {
    for (const p of ['ceo', 'parent', 'nope', '', "writer' or 1=1", 'constructor']) expect(() => lensWhere('portal.links', p)).toThrow()
    for (const t of ['portal.members', 'portal.keyword_links', 'parent.meals']) expect(() => lensWhere(t, 'writer')).toThrow()
    expect([lensWhere('portal.links', undefined), lensWhere('parent.meals', undefined)]).toEqual([[], []])
    const q = new PgDialect().sqlToQuery(lensWhere('portal.links', 'writer')[0] as never)
    expect([q.sql.includes('writer'), q.params]).toEqual([false, ['{"writer"}', '{"writer"}']])
  })
  it('줄 · 세기 · 딸린 것 세기가 같은 렌즈로 묻고, CEO의 주소는 전과 같다', async () => {
    const real = globalThis.fetch
    let paths: string[] = []
    globalThis.fetch = (async (u: string) => (paths.push(u), new Response(u.includes('/count') ? '{"count":1}' : '[]'))) as never
    const ask = async (persona: string, source: object) => {
      paths = []
      await readSection({ id: 'n', title: 'a', weight: 'normal', empty: 'a', source: { kind: 'table', ref: 'a', ...source } } as never, '2026-12-16', persona)
      return paths.map((p) => p.replace('/api/data/', ''))
    }
    const counts = { table: 'portal.keywords', row: { text: 'term', counts: [{ label: 'a', table: 'portal.keyword_links', by: 'keywordId', alive: { field: 'linkId', table: 'portal.links' } }] } }
    const one = { table: 'portal.links', filter: [{ field: 'id', is: 'keyword', value: 'keyword:12' }], show: 'count' }
    try {
      expect(await ask('writer', { table: 'portal.links', row: { text: 'label' } })).toEqual(['portal.links?lens=writer'])
      expect((await ask('writer', one)).map((p) => new URLSearchParams(p.split('?')[1]).get('lens'))).toEqual(['writer'])
      expect(await ask('writer', counts)).toEqual(['portal.keywords?lens=writer', 'portal.keyword_links', 'portal.links?lens=writer'])
      expect(await ask('ceo', counts)).toEqual(['portal.keywords', 'portal.keyword_links', 'portal.links'])
      expect((await ask('ceo', one)).join().includes('lens')).toBe(false)
    } finally {
      globalThis.fetch = real
    }
  })
})

describe('GET /api/data/<표>/count — 가짜 저장소', () => {
  const asked: { table: unknown; sql: string; params: unknown[] }[] = []
  const all = [{ id: 7, name: '가마', nameKey: '가마', deletedAt: null }]
  const db = {
    select: () => ({ from: () => Promise.resolve(all) }),
    $count: async (table: unknown, where: unknown) => (asked.push({ table, ...new PgDialect().sqlToQuery(where as never) }), 12),
  }
  const app = new Hono()
  mountCount(app as never, db as never)
  app.onError(answerError as never)
  const get = async (path: string) => {
    const r = await app.request(path)
    return [r.status, await r.json()]
  }
  it('거름 둘과 오늘을 넘기고, 휴지통 줄을 뺀다', async () => {
    expect(await get(`/data/portal.links/count?filter=${encodeURIComponent('labelIds:label:가마')}&filter=updatedAt:week&today=2026-12-16`)).toEqual([200, { count: 12 }])
    expect(asked.length).toBe(1)
    expect(asked[0].table === links).toBe(true)
    for (const part of ['"deleted_at" is null', '"label_ids" @>', '"updated_at" >=', '"updated_at" <']) expect(asked[0].sql).toContain(part)
    expect(asked[0].params[0]).toBe('{7}')
  })
  it('닫힌 표 · 없는 표 · 없는 레이블은 404, 틀린 거름은 400 — 세지 않는다', async () => {
    asked.length = 0
    for (const t of ['portal.received', 'portal.proposals', 'portal.local_services', 'portal.local_builtin_overrides', 'constructor']) expect((await get(`/data/${t}/count`))[0]).toBe(404)
    expect((await get(`/data/portal.links/count?filter=${encodeURIComponent('labelIds:label:없음')}`))[0]).toBe(404)
    for (const f of ['filter=nope:empty', 'filter=updatedAt:week', 'filter=note:empty&filter=note:empty&filter=note:empty', 'filter=id:keyword:keyword:2147483648', 'filter=situationIds:situation', 'filter=situationIds:situation:writer', 'lens=ceo', 'lens=parent', 'lens=nope', 'lens=']) expect([f, (await get(`/data/portal.links/count?${f}`))[0]]).toEqual([f, 400])
    expect((await get('/data/parent.meals/count?lens=writer'))[0]).toBe(400)
    expect(asked.length).toBe(0)
  })
  it('렌즈는 물을 때만 붙고, 휴지통 · 거름과 함께 간다', async () => {
    asked.length = 0
    await get('/data/portal.links/count')
    await get('/data/portal.links/count?lens=writer&filter=updatedAt:week&today=2026-12-16')
    await get('/data/portal.keywords/count?lens=writer')
    expect(asked.map((a) => /"lens"/.test(a.sql))).toEqual([false, true, true])
    for (const part of ['"deleted_at" is null', '"updated_at" >=', 'not exists']) expect(asked[1].sql).toContain(part)
  })
  it('안 보이는 키워드 · 휴지통 · 없는 번호는 까닭과 404. 렌즈를 안 물으면 보이는 키워드', async () => {
    const rows: Record<string, object[]> = { hidden: [{ id: 3, term: '비밀 낱말', lens: ['ceo'], deletedAt: null }], gone: [{ id: 3, term: '비밀 낱말', lens: [], deletedAt: new Date() }], none: [] }
    let now: object[] = []
    const one = new Hono()
    mountCount(one as never, { select: () => ({ from: () => ({ where: async () => now }) }), $count: async () => 5 } as never)
    one.onError(answerError as never)
    const ask = async (key: string, lens = '&lens=writer') => {
      now = rows[key]
      const r = await one.request(`/data/portal.links/count?filter=id:keyword:keyword:3${lens}`)
      return [r.status, JSON.stringify(await r.json())] as const
    }
    for (const [key, word] of [['hidden', '보이지 않는'], ['gone', '휴지통'], ['none', '없다']]) {
      const [status, text] = await ask(key)
      expect([key, status, text.includes(word), text.includes('비밀')]).toEqual([key, 404, true, false])
    }
    expect(await ask('hidden', '')).toEqual([200, '{"count":5}'])
  })
})

describe('화면이 부르는 주소', () => {
  it('세기 카드는 count 길만, 줄 카드는 줄 길을 부른다', async () => {
    const real = globalThis.fetch
    const paths: string[] = []
    globalThis.fetch = (async (u: string) => (paths.push(u), new Response(u.includes('/count') ? '{"count":1234}' : '[{"id":1},{"id":2}]'))) as never
    try {
      const card = { id: 'n', title: '수', weight: 'normal' as const, empty: 'a' }
      const source = { kind: 'table' as const, ref: 'a', table: 'portal.links', filter: [{ field: 'updatedAt', is: 'week' as const }] }
      expect((await readSection({ ...card, source: { ...source, show: 'count' } }, '2026-12-16', 'ceo')).count).toBe(1234)
      expect(paths).toEqual(['/api/data/portal.links/count?filter=updatedAt%3Aweek&today=2026-12-16'])
      expect((await readSection({ ...card, source: { ...source, row: { text: 'label' } } }, '2026-12-16', 'ceo')).count).toBe(2)
      expect(paths[1]).toBe('/api/data/portal.links?filter=updatedAt%3Aweek&today=2026-12-16')
    } finally {
      globalThis.fetch = real
    }
  })
  it('거름 값은 이름 그대로, 세기는 count 길로', async () => {
    const real = globalThis.fetch
    const asked: URL[] = []
    globalThis.fetch = (async (u: string) => (asked.push(new URL(u, 'http://mock')), new Response('{"count":3}'))) as never
    try {
      const filter = [{ field: 'labelIds', is: 'label' as const, value: '가:마&x=1' }, { field: 'updatedAt', is: 'week' as const }]
      expect(await getCount('portal.links', filter, '2026-12-16')).toEqual({ count: 3 })
      await getRows('portal.links', { filter, today: '2026-12-16' })
      await getCount('portal.links')
    } finally {
      globalThis.fetch = real
    }
    expect(asked.map((u) => u.pathname)).toEqual(['/api/data/portal.links/count', '/api/data/portal.links', '/api/data/portal.links/count'])
    for (const u of asked.slice(0, 2)) expect([u.searchParams.getAll('filter'), u.searchParams.get('today')]).toEqual([['labelIds:label:가:마&x=1', 'updatedAt:week'], '2026-12-16'])
    expect(asked[2].search).toBe('')
  })
})

const DBNAME = 'home_filter_test'
describe.each(LABS)('$name — 실제로 거르고 센다', (lab) => {
  let db: LabDb
  let c: LabDb['owner']
  beforeAll(async () => {
    db = await openLab(lab, DBNAME)
    c = db.owner
    const stamps = 'created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz'
    await c.sql.unsafe(`create schema portal;
      create table portal.labels (id serial primary key, name text not null, name_key text not null, color text not null default 'gray', description text not null default '', position integer not null default 0, ${stamps});
      create table portal.links (id serial primary key, url text not null, label text not null default '', origin text not null default 'hand', label_ids integer[] not null default '{}', note text not null default '', lens text[] not null default '{}', situation_ids text[] not null default '{}', fetched_at timestamptz, ${stamps});
      create table portal.keywords (id serial primary key, term text not null, term_key text not null, lens text[] not null default '{}', deleted_at timestamptz);
      create table portal.keyword_links (id serial primary key, keyword_id integer not null references portal.keywords, link_id integer not null references portal.links, role text not null default 'saved', under integer, position integer not null default 0);
      insert into portal.labels (name, name_key, deleted_at) values ('가마', '가마', null), ('옛것', '옛것', now());`)
    const day = startOfDay('2026-12-16').getTime()
    const at = [day - 1, day, day + 86_400_000 - 1, day + 86_400_000, startOfDay('2026-12-14').getTime(), startOfDay('2026-12-14').getTime() - 1]
    for (const [i, t] of at.entries()) await c.sql`insert into portal.links (url, label_ids, updated_at) values (${`https://mock.example/${i}`}, ${i % 2 ? [1, 2] : []}, ${new Date(t).toISOString()})`
    for (const [i, ids] of [[6, [2]], [7, [2, 99]]] as const) await c.sql`insert into portal.links (url, label_ids, updated_at) values (${`https://mock.example/${i}`}, ${[...ids]}, ${'2020-01-01T00:00:00Z'})` // 휴지통 · 없는 레이블만
    await c.sql`insert into portal.links (url, label_ids, updated_at, deleted_at) values ('https://mock.example/gone', ${[1]}, ${new Date(day).toISOString()}, now())`
  }, 30_000)
  afterAll(() => db?.drop())
  const both = async (...filter: string[]) => {
    const q = { filter, today: '2026-12-16' }
    const rows = (await listRows(c.db, 'portal.links', q)).map((r) => Number(String(r.url).split('/').at(-1)))
    expect(await countRows(c.db, 'portal.links', q)).toEqual({ count: rows.length })
    return rows
  }
  it('오늘 · 이번 주의 경계 · 빈 목록 · 레이블 · 둘 다 맞는 것. 세기 = 줄의 수, 휴지통은 빠짐', async () => {
    expect(await both()).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    expect(await both('updatedAt:today')).toEqual([1, 2])
    expect(await both('updatedAt:week')).toEqual([0, 1, 2, 3, 4])
    expect(await both('labelIds:empty')).toEqual([0, 2, 4, 6, 7]) // 휴지통 레이블만 붙은 줄도 "레이블 없음"
    const everything = await listRows(c.db, 'portal.links')
    expect(everything.flatMap((r, i) => (matchLabels(r.labelIds as number[], { none: true, ids: [] }, new Set([1])) ? [i] : []))).toEqual([0, 2, 4, 6, 7]) // 화면의 거르기와 같은 줄
    expect(await both('labelIds:label: 가마 ')).toEqual([1, 3, 5])
    expect(await both('labelIds:label:가마', 'updatedAt:today')).toEqual([1])
  })
  it('없는 · 휴지통 레이블은 빈 목록이 아니라 404', async () => {
    for (const n of ['없음', '옛것']) for (const read of [listRows, countRows]) expect(await read(c.db, 'portal.links', { filter: [`labelIds:label:${n}`] }).catch((e: { status: number }) => e.status)).toBe(404)
  })
  it('키워드 하나: 붙은 것만 한 번씩. 뗀 것 · 휴지통의 링크 · 내비게이션은 빠지고, 이름을 바꿔도 같은 키워드, 휴지통의 키워드는 404', async () => {
    await c.sql.unsafe(`insert into portal.keywords (term, term_key) values ('가마', '가마'), ('물레', '물레'), ('빈 것', '빈 것');
      insert into portal.keyword_links (keyword_id, link_id, role) values (1, 2, 'saved'), (1, 2, 'repo'), (1, 3, 'home'), (1, 4, 'nav'), (1, 5, 'saved'), (1, 9, 'saved'), (2, 1, 'saved'), (2, 2, 'saved')`)
    expect(await both('id:keyword:keyword:1')).toEqual([1, 2, 4]) // 링크의 주소 끝 수 = id - 1
    expect(await both('id:keyword:keyword:2')).toEqual([0, 1])
    expect(await both('id:keyword:keyword:3')).toEqual([])
    expect(await both('id:keyword:keyword:1', 'labelIds:label:가마')).toEqual([1])
    expect(await both('id:keyword:keyword:1', 'updatedAt:today')).toEqual([1, 2])
    await c.sql`delete from portal.keyword_links where keyword_id = 1 and link_id = 3` // 뗌
    await c.sql`update portal.keywords set term = '가마 온도', term_key = '가마 온도' where id = 1`
    await c.sql`update portal.keywords set term = '가마', term_key = '가마' where id = 2`
    expect([await both('id:keyword:keyword:1'), await readKeywordsOf(c.db)([1, 2])]).toEqual([[1, 4], [{ id: 1, term: '가마 온도', lens: [], deletedAt: null }, { id: 2, term: '가마', lens: [], deletedAt: null }]])
    await c.sql`update portal.keywords set deleted_at = now() where id = 1`
    for (const [n, word] of [[1, '휴지통'], [77, '없다']] as const) for (const read of [listRows, countRows]) {
      const e = await read(c.db, 'portal.links', { filter: [`id:keyword:keyword:${n}`] }).catch((x: Error & { status: number }) => x)
      expect([(e as { status: number }).status, (e as Error).message.includes(word), (e as Error).message.includes('가마')]).toEqual([404, true, false])
    }
  })
  it('렌즈: lensShows · linkShows로 거른 것(gatherCues)과 같은 줄 — 렌즈와 붙임의 모든 짝', async () => {
    // 앞 시험의 줄 위에 더한다. 견주는 것은 표 전체라 앞의 줄이 있어도 된다
    const LENS = [[], ['writer'], ['ceo'], ['ceo', 'writer'], ['writers']]
    const kw: number[] = []
    for (const dead of [false, true])
      for (const [i, lens] of LENS.entries()) {
        const [r] = await c.sql`insert into portal.keywords (term, term_key, lens, deleted_at) values (${`낱말 ${i} ${dead}`}, ${`${i} ${dead}`}, ${lens}, ${dead ? '2026-12-01T00:00:00Z' : null}) returning id`
        kw.push(r.id)
      }
    const sets = [[], ...kw.map((a) => [a]), ...kw.flatMap((a) => kw.filter((b) => b > a).map((b) => [a, b]))]
    let n = 0
    for (const lens of LENS)
      for (const on of sets) {
        n++
        const [r] = await c.sql`insert into portal.links (url, label, lens, deleted_at) values (${`https://mock.example/lens/${n}`}, ${`링크 ${n}`}, ${lens}, ${n % 17 ? null : '2026-12-01T00:00:00Z'}) returning id`
        for (const k of on) await c.sql`insert into portal.keyword_links (keyword_id, link_id, role) values (${k}, ${r.id}, ${n % 5 ? 'saved' : 'nav'})`
      }
    const kws = ((await c.sql`select id, term, lens, deleted_at as "deletedAt" from portal.keywords`) as unknown as object[]).map((k) => ({ expansion: '', searchWith: '', aliases: [], note: '', labelIds: [], createdAt: new Date(0), updatedAt: new Date(0), ...k })) // 시험의 표에 없는 칸은 판정에 쓰이지 않는다
    const want = gatherCues({ keywords: kws as never, links: await c.db.select().from(links), keywordLinks: await c.db.select().from(keywordLinks), shortcuts: [], placeNotes: [] }, { types: null, persona: 'writer', labels: [] })
    const idsOf = (t: string) => want.flatMap((x) => (x.ref.startsWith(`${t}:`) ? [Number(x.ref.split(':')[1])] : [])).sort((a, b) => a - b)
    const lens = 'writer'
    const got = (await listRows(c.db, 'portal.links', { lens })).map((r) => Number(r.id)).sort((a, b) => a - b)
    expect([n, got.length > 50, got.length < (await listRows(c.db, 'portal.links')).length]).toEqual([280, true, true])
    expect(got).toEqual(idsOf('link'))
    expect(await countRows(c.db, 'portal.links', { lens })).toEqual({ count: got.length })
    expect(await countRows(c.db, 'portal.keywords', { lens })).toEqual({ count: idsOf('keyword').length })
    // 키워드 하나 카드: 같은 조건이 겹친다. 안 보이는 키워드는 까닭
    const one = { lens, filter: [`id:keyword:keyword:${kw[0]}`] }
    const mine = (await listRows(c.db, 'portal.links', one)).map((r) => Number(r.id))
    expect([mine.length > 0, mine.every((id) => got.includes(id)), (await countRows(c.db, 'portal.links', one)).count]).toEqual([true, true, mine.length])
    const hidden = [`id:keyword:keyword:${kw[2]}`]
    expect(await listRows(c.db, 'portal.links', { lens, filter: hidden }).catch((e: { status: number }) => e.status)).toBe(404)
    expect((await listRows(c.db, 'portal.links', { filter: hidden })).length > 0).toBe(true)
  })
  it('닫힌 표는 세지도 못한다', async () => {
    expect(await countRows(c.db, 'portal.received').catch((e: { status: number }) => e.status)).toBe(404)
  })
})
