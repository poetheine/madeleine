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
import { bindContext, tablesOf } from '../../../packages/db/src/home-bind.ts'
import { loadPages } from '../../../packages/db/src/data.ts'
import { layer, type ConfirmedFile, type HomeFile } from '../../../packages/db/src/home-file.ts'
import { withKeywords } from '../../../packages/db/src/home-keywords.ts'
import { isFileCard, type HomeCard } from '../../../schemas/home-cards.ts'
import { drawablePages, HOME_READS } from '../../../schemas/home-reads.ts'
import { HOME_FILTERS, HOME_SOURCE_KINDS, SECTION_COUNT_KEYS, SECTION_ROW_KEYS, SECTION_SOURCE_KEYS, type HomeFilter, type HomeSection, type HomeSource } from '../../../schemas/page-schema.ts'
import { situationHome } from '../../../schemas/situation-home.ts'
import { LABS, openLab, TAGS, type LabDb } from './db-lab'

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
    select: () => ({ from: () => ({ where: () => Promise.resolve(all) }) }),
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

// 상황의 홈에서 화면 밖의 고침이 무엇을 더 읽게 하나 (이슈 #234, docs/security/security-home-live.md HL7): 카드 선언을 섞어 만들고, 새 카드와 앞 → 뒤의 모든 짝을 실제 겹치기(layer)에 넣은 뒤,
// 화면이 그릴 카드를 실제로 읽어(readSection → listRows · countRows) 상황 밖의 줄이 늘었는데 기다리지 않은 것을 찾는다. 판정의 함수를 부르지 않는다 — 읽힌 줄만 본다.
// 스키마에 종류 · 칸 · 거름이 더해지면 첫 시험이 멈춘다: 아래의 섞기와 readsOf에 그것을 더한 뒤에야 지나간다.
// 정해 둔 예외 (읽지만 세지 않는다):
//   바로가기 link:번호 — 담기지 않은 링크여도 갈 곳의 호스트나 앱 이름이 바로 보인다 (HL7이 바로가기를 바로 보이는 것으로 정했다)
//   레이블의 이름 — 줄에 레이블을 보이면 레이블 목록을 통째로 읽지만, 화면에는 그 줄에 붙은 것만 보인다
describe('상황의 홈 — 섞은 선언 모두에서 상황 밖을 몰래 읽지 않는다 (HL7)', () => {
  const OPEN = 's-aaaaaa'
  const { pages } = loadPages()
  const home = situationHome(OPEN)
  const DRAWS = ['ceo', 'writer', 'parent', 'trader', 'director']
  type Source = Omit<HomeSource, 'ref'> & { ref?: string }

  // ── 섞기 ──
  const f = (field: string, is: HomeFilter['is'], value?: string): HomeFilter => ({ field, is, ...(value !== undefined && { value }) })
  const COMMON = [f('situationIds', 'situation'), f('labelIds', 'label', '가마'), f('updatedAt', 'today'), f('updatedAt', 'week'), f('note', 'empty')]
  const KEYWORDS = [f('id', 'keyword', 'keyword:1'), f('id', 'keyword', 'keyword:2')] // 1 = 담긴 것 · 2 = 담기지 않은 것
  const sets = (pool: HomeFilter[]) => [undefined, ...pool.map((a) => [a]), ...pool.flatMap((a, i) => pool.slice(i + 1).map((b) => [a, b]))]
  const COUNTS = [{ label: '링크', table: 'portal.keyword_links', by: 'keywordId', except: { field: 'role', values: ['nav'] }, alive: { field: 'linkId', table: 'portal.links' } }]
  const shapes = (text: string): Partial<Source>[] => [{ row: { text } }, { row: { text, label: 'note', meta: ['updatedAt', 'labelIds'] }, order: ['-updatedAt'] }, { show: 'count' }, { row: { text, counts: COUNTS } }, { row: { text, counts: [{ label: '붙음', table: 'portal.keyword_links', by: text === 'label' ? 'linkId' : 'keywordId' }] } }]
  const drawn: Source[] = [
    ...drawablePages(pages).map((p): Source => ({ kind: 'table', of: p.persona, table: p.source.table, row: { text: p.cells[0].key } })),
    ...drawablePages(pages).map((p): Source => ({ kind: 'table', of: p.persona, table: p.source.table, show: 'count' })),
    ...Object.entries(HOME_READS).map(([table, r]): Source => ({ kind: 'table', of: r.persona, table, row: { text: r.fields[0] } })),
  ]
  const tables = [['portal.links', 'label', [...COMMON, ...KEYWORDS]], ['portal.keywords', 'term', COMMON]] as const
  const SOURCES: Source[] = [
    ...tables.flatMap(([table, text, pool]) => sets([...pool]).flatMap((filter) => shapes(text).map((s): Source => ({ kind: 'table', table, ...(filter && { filter }), ...s })))),
    ...drawn,
    ...[OPEN, 'writer', 's-bbbbbb'].flatMap((doc): Source[] => [{ kind: 'document', doc }, { kind: 'document', doc, from: 'end' }]),
    ...['/links', 'link:1', 'link:2'].map((to): Source => ({ kind: 'shortcut', to })),
    { kind: 'heading' },
    { kind: 'calendar' },
    { kind: 'calendar', week: 'monday', holidays: false },
    ...(['file', 'spec', 'external'] as const).map((kind): Source => ({ kind, ref: '-' })),
    ...['issue-turns', 'issue-turns-company', 'local-services'].map((table): Source => ({ kind: 'file', ref: '-', table })), // 상황에서는 검사가 거절한다
  ]
  const cardOf = (source: Source, id = 'x') => ({ id, title: '카드', empty: '-', source })

  // ── 겹치기 ── 화면이 받는 것 그대로
  const PRINT = '0'.repeat(64)
  const lay = (cards: object[], confirmed: object[] = []) => {
    const file: HomeFile = { state: 'ok', raw: { persona: OPEN, cards }, print: PRINT }
    const copy: ConfirmedFile = { state: 'ok', copy: { v: 1, persona: OPEN, hidden: [], cards: Object.fromEntries(confirmed.map((c) => [(c as { id: string }).id, { card: c, base: null }])) } }
    return new Map(layer(home, pages, file, copy, DRAWS).home.sections.map((c) => [c.id, c]))
  }
  const valid = SOURCES.filter((s) => !lay([cardOf(s)]).get('x')!.problems)

  // ── 읽기 ── 카드 하나가 화면에 가져오는 것: "표:번호"(그 줄을 읽거나 셈) · "표:번호:칸"(글이 보임) · "문서:이름"
  let db: LabDb
  const known = new Map<string, Promise<Set<string>>>()
  const readsOf = (card: HomeCard) => {
    const key = JSON.stringify(card.source)
    if (!known.has(key)) known.set(key, read(card))
    return known.get(key)!
  }
  async function read(card: HomeCard): Promise<Set<string>> {
    const s = card.source
    const got = new Set<string>()
    if (card.problems || s.kind === 'heading' || s.kind === 'spec' || s.kind === 'external' || s.kind === 'shortcut') return got // 바로가기는 위의 예외
    if (s.kind === 'document') return got.add(`문서:${s.doc}`)
    if (s.kind === 'file') return isFileCard(s) ? got.add(`파일:${s.table}`) : got
    if (s.kind === 'calendar') return got // 오늘과 저장소의 공휴일 파일뿐
    if (s.kind !== 'table') throw new Error(`모르는 종류: ${String(s.kind)}`)
    const shown = s.row ? [s.row.text, s.row.label, ...(s.row.meta ?? [])].filter((k) => k !== undefined) : []
    if (Object.hasOwn(HOME_READS, s.table!)) return new Set(shown.map((k) => `${s.table}:1:${k}`)) // 페르소나의 읽는 길 — 통째로 상황 밖이다
    // 화면이 부르는 주소를 실제 거르기에 잇는다
    const real = globalThis.fetch
    globalThis.fetch = (async (url: string) => {
      const u = new URL(url, 'http://mock')
      const table = decodeURIComponent(u.pathname.split('/')[3])
      const rows = await listRows(db.owner.db, table, { filter: u.searchParams.getAll('filter'), today: u.searchParams.get('today') ?? undefined })
      for (const r of rows) got.add(`${table}:${r.id}`)
      if (s.of) for (const k of ['', ...shown]) got.add(`${table}:모두:${k}`) // 페르소나의 표에는 지어낸 줄이 없다 — 물은 것만으로 상황 밖이다
      const n = u.pathname.endsWith('/count')
      if (n) expect(await countRows(db.owner.db, table, { filter: u.searchParams.getAll('filter'), today: u.searchParams.get('today') ?? undefined })).toEqual({ count: rows.length })
      return new Response(JSON.stringify(n ? { count: rows.length } : rows), { headers: { 'content-type': 'application/json' } })
    }) as never
    try {
      const { rows } = await readSection(card, '2026-12-16', s.of ?? OPEN)
      for (const r of rows) for (const k of shown) got.add(`${s.table}:${r.id}:${k}`)
    } finally {
      globalThis.fetch = real
    }
    // 키워드 하나를 고른 카드에는 서버가 그 키워드의 이름을 붙인다
    const [named] = (await withKeywords({ ...home, sections: [card] }, readKeywordsOf(db.owner.db))).sections
    if (named.keyword) got.add(`portal.keywords:${named.keyword.id}:term`)
    return got
  }
  // 담긴 것 = 링크 1 · 3, 키워드 1. 나머지는 모두 상황 밖이다
  const INSIDE = /^(?:portal\.links:[13]|portal\.keywords:1|문서:s-aaaaaa)(?::|$)/
  const outside = async (card: HomeCard) => [...(await readsOf(card))].filter((r) => !INSIDE.test(r))

  beforeAll(async () => {
    db = await openLab(LABS[0], `${DBNAME}_mix`)
    await db.apply(TAGS)
    const at = '2026-12-16T03:00:00Z'
    await db.owner.sql.unsafe(`insert into portal.labels (name, name_key) values ('가마', '가마');
      insert into portal.links (url, label, note, label_ids, situation_ids, updated_at) values
        ('https://mock.example/1', '담김', '', '{1}', '{${OPEN}}', '${at}'), ('https://mock.example/2', '밖', '', '{1}', '{}', '${at}'),
        ('https://mock.example/3', '담김', '글', '{}', '{${OPEN},s-bbbbbb}', '2026-01-01'), ('https://mock.example/4', '남의 상황', '글', '{1}', '{s-bbbbbb}', '${at}');
      insert into portal.keywords (term, term_key, label_ids, situation_ids, updated_at) values ('담긴 낱말', '담긴 낱말', '{1}', '{${OPEN}}', '${at}'), ('밖의 낱말', '밖의 낱말', '{1}', '{}', '${at}');
      insert into portal.keyword_links (keyword_id, link_id, role) values (1, 1, 'saved'), (1, 2, 'saved'), (2, 1, 'saved'), (2, 2, 'saved');`)
  }, 60_000)
  afterAll(() => db?.drop())

  it('섞은 것에 스키마의 종류 · 칸 · 거름이 모두 있다. 새것이 생기면 여기서 멈춘다', () => {
    const keys = (list: (object | undefined)[]) => [...new Set(list.flatMap((o) => Object.keys(o ?? {})))].sort()
    const filters = valid.flatMap((s) => s.filter ?? [])
    expect([...new Set(valid.map((s) => s.kind))].sort()).toEqual([...HOME_SOURCE_KINDS].sort())
    expect(keys(valid)).toEqual([...SECTION_SOURCE_KEYS].sort())
    expect(keys(valid.map((s) => s.row))).toEqual([...SECTION_ROW_KEYS].sort())
    expect(keys(valid.flatMap((s) => s.row?.counts ?? []))).toEqual([...SECTION_COUNT_KEYS].sort())
    expect([...new Set(filters.map((x) => x.is))].sort()).toEqual(HOME_FILTERS.filter((x) => x !== 'yes').sort()) // yes: 링크 · 키워드에 참 · 거짓 칸이 없어 쓸 수 없다
    expect(tablesOf(bindContext(OPEN, pages)).sort()).toEqual(tables.map(([t]) => t).sort())
  })
  it('새 카드: 바로 보이는 것은 상황 밖을 하나도 읽지 않는다', async () => {
    const bad: string[] = []
    let [shown, waits] = [0, 0]
    for (const s of valid) {
      const card = lay([cardOf(s)]).get('x')!
      if (card.check?.state === 'waiting') waits++
      else shown++
      const out = await outside(card)
      if (out.length) bad.push(`${JSON.stringify(s)} → ${out.slice(0, 3).join(' ')}`)
    }
    expect(bad.slice(0, 10)).toEqual([])
    expect([shown > 20, waits > 100]).toEqual([true, true])
  })
  it('고친 카드: 앞 → 뒤 모든 짝에서, 바로 보이는 것이 앞보다 상황 밖을 더 읽지 않는다. 기본 카드를 바꾸거나 되돌린 것도', async () => {
    const reads = new Map<Source, Set<string>>()
    const plain = (s: HomeSource) => ({ ...cardOf(s), weight: 'normal' }) as HomeCard
    for (const s of valid) reads.set(s, new Set(await outside(plain({ ref: '-', ...s }))))
    const bad: string[] = []
    let pairs = 0
    let waits = 0
    const look = async (what: string, before: Set<string>, card: HomeCard) => {
      pairs++
      if (card.check?.state === 'waiting') waits++
      const more = (await outside(card)).filter((r) => !before.has(r))
      if (more.length) bad.push(`${what} → ${more.slice(0, 3).join(' ')}`)
    }
    const LOT = 40 // 파일 하나의 카드 한도
    for (const a of valid)
      for (let i = 0; i < valid.length; i += LOT) {
        const lot = valid.slice(i, i + LOT)
        const got = lay(lot.map((b, n) => cardOf(b, `x${n}`)), lot.map((_, n) => cardOf(a, `x${n}`)))
        for (const [n, b] of lot.entries()) await look(`${JSON.stringify(a)} ⇒ ${JSON.stringify(b)}`, reads.get(a)!, got.get(`x${n}`)!)
      }
    for (const base of home.sections) {
      const was = new Set(await outside(base))
      for (const s of valid) {
        await look(`기본 ${base.id} ⇒ ${JSON.stringify(s)}`, was, lay([cardOf(s, base.id)]).get(base.id)!)
        await look(`${JSON.stringify(s)} ⇒ 기본 ${base.id}`, reads.get(s)!, lay([], [cardOf(s, base.id)]).get(base.id)!)
      }
    }
    expect(bad.slice(0, 10)).toEqual([])
    expect(pairs).toBe(valid.length * (valid.length + 2 * home.sections.length))
    expect(pairs - waits > 1000).toBe(true) // 모두 기다려서 지나간 것이 아니다
  }, 120_000)
})
