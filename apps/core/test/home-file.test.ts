// 내 카드 파일 시험 (docs/plan/plan-persona-home-next.md 새 3 · 새 8 조각 1). 돌리는 길은 related.test.ts와 같다.
// 사용자의 실제 ~/.gliam은 보지 않는다 — 파일은 모두 시험마다 새로 만든 임시 폴더에. 값은 목업이다
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { mountPages, myHomeDir } from '../../core-api/src/pages.ts'
import { SITES } from '../../core-api/src/site.ts'
import { getTableColumns } from '../../../packages/db/node_modules/drizzle-orm/index.js'
import { loadPages } from '../../../packages/db/src/data.ts'
import { bindContext, bindProblems, CLOSED_TABLES, fieldsOf, tablesOf } from '../../../packages/db/src/home-bind.ts'
import { HOME_FILE_MAX, homeDirOf, layer, readHomeFile, withMyCards } from '../../../packages/db/src/home-file.ts'
import { LABEL_COLORS, LABEL_NAME_MAX } from '../../../packages/db/src/labels.ts'
import { DATA_TABLES } from '../../../packages/db/src/tables/index.ts'
import { PUBLIC, USER_FOLDER } from '../../../packages/db/src/user-folder'
import { MY_PERSONA_ID } from '../../../schemas/my-persona-schema.ts'
import { CARD_ID_RE, CARD_SHAPES, checkBox, DRAWN_COLS, GRID_COLS, GRID_KEYS, HOME_FILE_KEYS, HOME_LIMITS, MAX_H, ROW_PX } from '../../../schemas/home-cards.ts'
import { CARD_LIMITS, checkPageSchema, HOME_FILTERS, HOME_SOURCE_KINDS, HOME_WEIGHTS, SECTION_COUNT_KEYS, SECTION_KEYS, SECTION_ROW_KEYS, SECTION_SOURCE_KEYS, SHORTCUT_COLORS, SHORTCUT_PICS, type HomePageSchema } from '../../../schemas/page-schema.ts'
import { hint, nearest } from '../../../schemas/unknown-keys.ts'
import { CODE_SCREENS } from '../../../schemas/home-reads.ts'
import { COMMON_SCREENS } from '../../../packages/foundry/src/shared/persona/common'
import { coverMine } from '../src/widgets/persona-home/model/mine'
import { has } from './assembly/parts-out'
vi.mock('../../../packages/db/src/data.ts', async (real) => (await import('./ceo-home')).withCeoHome(await real()))

declare const describe: (name: string, fn: () => void) => void
type It = (name: string, fn: () => void | Promise<void>, timeout?: number) => void
declare const it: It & { runIf: (ok: boolean) => It }
declare const afterAll: (fn: () => void) => void
// eslint-disable-next-line @typescript-eslint/no-explicit-any
declare const expect: (v: unknown) => any

const ROOT = new URL('../../..', import.meta.url).pathname
const made: string[] = []
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'gliam-home-'))
  made.push(d)
  return d
}
afterAll(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })))

const { pages, homes } = loadPages()
const REAL = (await vi.importActual<typeof import('../../../packages/db/src/data.ts')>('../../../packages/db/src/data.ts')).loadPages().homes // 저장소의 선언 (판마다 다르다)
const baseOf = (p: string) => homes.find((h) => h.persona === p) as HomePageSchema
const put = (text: unknown, persona = 'ceo') => {
  const dir = tmp()
  writeFileSync(join(dir, `${persona}.json`), typeof text === 'string' ? text : JSON.stringify(text))
  return dir
}
const merge = (text: unknown, persona = 'ceo', base = baseOf(persona)) => withMyCards(base, pages, put(text, persona))
const links = (over: object = {}, source: object = {}) => ({
  id: 'kiln-links',
  title: '가마 링크',
  source: { kind: 'table', table: 'portal.links', order: ['-createdAt'], row: { text: 'label', meta: ['createdAt'] }, ...source },
  ...over,
})
const mine = (...cards: unknown[]) => ({ persona: 'ceo', cards })
const ids = (r: { home: { sections: { id: string }[] } }) => r.home.sections.map((s) => s.id)
const apiOf = (dir: string | null) => {
  const app = new Hono().basePath('/api')
  mountPages(app as never, () => dir)
  return async (q = '?persona=ceo') => (await app.request(`/api/pages${q}`)).json() as Promise<{ homes: HomePageSchema[]; pages: unknown[]; errors: string[] }>
}

describe('저장소 홈의 거름은 둘까지', () => {
  it('넘는 것이 없다', () => {
    for (const h of REAL) for (const s of h.sections) expect((s.source.filter?.length ?? 0) <= CARD_LIMITS.filter).toBe(true)
  })
})

describe('조각 1을 받아들이는 조건 일곱', () => {
  it('1. 내 파일이 없으면 홈이 저장소의 선언 그대로', async () => {
    for (const dir of [null, tmp(), join(tmp(), 'nope')]) {
      for (const p of ['ceo', 'parent', 'writer']) expect((await apiOf(dir)(`?persona=${p}`)).homes).toEqual([baseOf(p)])
    }
    for (const h of REAL) {
      expect(h).toEqual(JSON.parse(readFileSync(join(ROOT, 'schemas/pages', h.persona, 'home.json'), 'utf8')))
      expect(layer(h, pages, { state: 'none' }).home).toEqual(h)
    }
  })
  it('2. 카드 하나를 적으면 다음 요청에 보인다 (서버를 다시 켜지 않음)', async () => {
    const dir = tmp()
    const get = apiOf(dir)
    expect((await get()).homes[0].sections.some((s) => s.id === 'kiln-links')).toBe(false)
    writeFileSync(join(dir, 'ceo.json'), JSON.stringify(mine(links())))
    const card = (await get()).homes[0].sections.find((s) => s.id === 'kiln-links')
    expect(card).toEqual({ ...links(), weight: 'normal', source: { ...links().source, ref: '내 카드 — portal.links' }, empty: '맞는 줄이 생기면 여기에 온다', activity: 'links', mine: true, check: { state: 'new', changes: [], lines: [] } })
  })
  // 압축 파일로 받은 사람에게는 .git이 없다
  it.skipIf(!existsSync(join(ROOT, '.git')))('3. 저장소의 git status도 내 카드 폴더도 그대로', async () => {
    const status = () => execFileSync('git', ['--no-optional-locks', 'status', '--porcelain', '--untracked-files=all'], { cwd: ROOT, encoding: 'utf8' })
    const before = status()
    const dir = put(mine(links()))
    const missing = join(tmp(), 'nope')
    await apiOf(dir)('')
    await apiOf(missing)('')
    expect(status()).toBe(before)
    expect(readdirSync(dir)).toEqual(['ceo.json'])
    expect(() => readdirSync(missing)).toThrow()
  })
  it('4. fliter → filter를 쓰려 했나', () => {
    const r = merge(mine(links({}, { fliter: [] })))
    expect(r.problems.length).toBe(1)
    expect(r.problems[0]).toContain('카드 "kiln-links" › source: 모르는 칸 "fliter" — `filter`를 쓰려 했나?')
  })
  it('5. 카드 하나가 틀려도 나머지는 그려지고, 그 자리에만 까닭', () => {
    const r = merge(mine(links({ id: 'keywords' }, { row: { text: 'name' } }), links()))
    expect(ids(r)).toEqual(['kiln-links', ...baseOf('ceo').sections.map((s) => s.id)])
    const broken = r.home.sections.filter((s) => s.problems)
    expect(broken.map((s) => [s.id, s.source.kind])).toEqual([['keywords', 'file']])
    expect(broken[0].problems![0]).toContain('source.row.text: "name"은 portal.links에 없는 칸 — 쓸 수 있는 것: id · url · label')
    expect(r.home.problems).toBe(undefined)
  })
  it('6. 닫힌 표는 닫힌 자료라는 까닭 — 읽는 길(DATA_TABLES)에도 없다', () => {
    for (const table of CLOSED_TABLES) {
      expect(merge(mine(links({}, { table }))).problems).toEqual([`카드 "kiln-links" › source.table: "${table}"은 닫힌 자료라 카드로 잇지 않는다`])
      expect(merge(mine(links({}, { row: { text: 'label', counts: [{ label: '수', table, by: 'id' }] } }))).problems[0]).toContain('닫힌 자료')
      expect(Object.hasOwn(DATA_TABLES, table)).toBe(false)
    }
  })
  it('페르소나의 홈에 적은 상황 거름: 그 카드만 까닭이고 읽을 자료가 없다 (security-situations.md SI3)', () => {
    const on = (f: object) => merge(mine(links({}, { filter: [{ field: 'situationIds', is: 'situation', ...f }] }), links({ id: 'fine' })))
    for (const [f, why] of [[{}, '상황의 홈에서만'], [{ value: 's-aaaaaa' }, 'source.filter[0].value'], [{ field: 'lens' }, '상황의 홈에서만']] as const) {
      const r = on(f)
      expect([r.problems.length, r.problems[0].includes(why)]).toEqual([1, true])
      const bad = r.home.sections.filter((s) => s.problems)
      expect(bad.map((s) => [s.id, s.source.kind, s.source.table, s.source.filter])).toEqual([['kiln-links', 'file', undefined, undefined]]) // 자료를 읽는 카드(table)가 아니게 된다
      expect(r.home.sections.some((s) => s.id === 'fine' && !s.problems)).toBe(true)
    }
    const base = baseOf('ceo')
    const card = { ...base.sections.find((s) => s.source.table === 'portal.links' || s.source.table === 'portal.keywords')! }
    expect(bindProblems({ ...card, source: { ...card.source, filter: [{ field: 'situationIds', is: 'situation' }] } }, bindContext('ceo', pages))).toEqual([expect.stringContaining('상황의 홈에서만')])
  })
  it('7. 기본 카드가 더해져도 내 카드가 남고, 더해진 것은 내 카드 아래에', () => {
    const base = baseOf('ceo')
    const next = { ...base, sections: [...base.sections, { ...base.sections[1], id: 'brand-new' }] }
    const got = ids(merge(mine(links()), 'ceo', next))
    expect(got.includes('kiln-links')).toBe(true)
    expect(got.at(-1)).toBe('brand-new')
  })
})

describe('겹치는 규칙', () => {
  it('같은 id는 그 자리에 통째로 — 칸을 섞지 않는다', () => {
    const r = layer(baseOf('ceo'), pages, readHomeFile(put(mine(links({ id: 'keywords' }))), 'ceo')) // 확인 사본과 견주지 않고 — 견주는 쪽은 home-save.test.ts
    const at = baseOf('ceo').sections.findIndex((s) => s.id === 'keywords')
    expect(ids(r)).toEqual(baseOf('ceo').sections.map((s) => s.id))
    expect(r.home.sections[at].source.row).toEqual({ text: 'label', meta: ['createdAt'] })
    expect(r.home.sections[at].activity).toBe('links')
  })
  it('기본에서 빠진 카드: 내가 고친 것은 남는다', () => {
    const base = baseOf('ceo')
    const next = { ...base, sections: base.sections.filter((s) => s.id !== 'keywords' && s.id !== 'costs') }
    const got = ids(merge(mine(links({ id: 'keywords' })), 'ceo', next))
    expect([got.includes('keywords'), got.includes('costs')]).toEqual([true, false])
  })
  it('hidden — 없는 id는 까닭', () => {
    const r = merge({ persona: 'ceo', hidden: ['costs', 'keyword'] })
    expect(ids(r).includes('costs')).toBe(false)
    expect(r.home.problems![0]).toContain('hidden[1]: "keyword"은 없는 카드 — `keywords`를 쓰려 했나?')
  })
  it('내 lead가 있으면 기본의 lead는 normal로, 내 파일 안에서는 하나까지', () => {
    const r = merge(mine(links({ weight: 'lead' }), links({ id: 'two', weight: 'lead' })))
    expect(r.home.sections.filter((s) => s.weight === 'lead' && !s.problems).map((s) => s.id)).toEqual(['kiln-links'])
    expect(r.problems[0]).toContain('하나까지')
  })
  it('감춘 카드 · 틀린 카드는 lead 자리를 차지하지 않는다', () => {
    const leads = (r: ReturnType<typeof merge>) => r.home.sections.filter((s) => s.weight === 'lead').map((s) => s.id)
    const two = [links({ weight: 'lead' }), links({ id: 'two', weight: 'lead' })]
    const hid = merge({ ...mine(...two), hidden: ['kiln-links'] })
    expect([leads(hid), hid.problems]).toEqual([['two'], []])
    const broke = merge(mine({ ...two[0], source: 1 }, two[1]))
    expect([leads(broke), broke.problems.filter((m) => !m.startsWith('카드 "kiln-links"'))]).toEqual([['two'], []])
    expect(leads(merge(mine({ ...two[0], source: 1 })))).toEqual(['decisions'])
  })
  it('같은 id 두 번 · id 없음 · 객체가 아님: 저마다 자리와 까닭', () => {
    const r = merge(mine(links(), links(), { title: '이름만' }, 7, null))
    const own = r.home.sections.filter((s) => s.mine)
    expect(own.length).toBe(5)
    expect(new Set(own.map((s) => s.id)).size).toBe(5)
    expect(own.filter((s) => s.problems).length).toBe(4)
  })
})

describe('못 읽는 파일 — 기본 홈과 까닭 한 줄, 글과 경로는 싣지 않는다', () => {
  const only = (r: ReturnType<typeof merge>, word: string) => {
    expect(ids(r)).toEqual(baseOf('ceo').sections.map((s) => s.id))
    expect(r.home.problems!.length).toBe(1)
    expect(r.home.problems![0]).toContain(word)
  }
  it('JSON이 아님 · 빈 파일 · 목록 · 다른 페르소나', () => {
    only(merge('{ "persona": "ceo",\n "비밀스러운글": }'), 'JSON이 아니다')
    expect(merge('{ "persona": "ceo",\n "비밀스러운글": }').problems.join().includes('비밀')).toBe(false)
    only(merge(''), 'JSON이 아니다')
    only(merge('[]'), '{ }')
    only(merge({ persona: 'parent' }), 'persona')
    only(merge({}), 'persona')
  })
  it('한도 · 연결 파일 · 폴더', () => {
    only(merge(JSON.stringify({ persona: 'ceo', note: 'x'.repeat(HOME_FILE_MAX) })), '64KB')
    const real = put(mine(links()))
    const linked = tmp()
    symlinkSync(join(real, 'ceo.json'), join(linked, 'ceo.json'))
    const r = withMyCards(baseOf('ceo'), pages, linked)
    only(r, '링크')
    expect(JSON.stringify(r).includes(linked)).toBe(false)
    const folder = tmp()
    mkdirSync(join(folder, 'ceo.json'))
    only(withMyCards(baseOf('ceo'), pages, folder), '보통 파일')
    linkSync(join(real, 'ceo.json'), join(linked, 'parent.json')) // 파일 안의 persona가 다르다
    expect(withMyCards(baseOf('parent'), pages, linked).problems[0]).toContain('persona')
  })
  it('파이프에서 멈추지 않는다', () => {
    const dir = tmp()
    execFileSync('mkfifo', [join(dir, 'ceo.json')])
    only(withMyCards(baseOf('ceo'), pages, dir), '보통 파일')
  })
  it('$schema는 글자만 · UTF-8이 아니면 읽지 않는다', () => {
    expect(merge({ persona: 'ceo', $schema: 1 }).problems).toEqual(['$schema: 글자여야 한다'])
    const dir = tmp()
    writeFileSync(join(dir, 'ceo.json'), Buffer.concat([Buffer.from('{"persona":"ceo","note":"'), Buffer.alloc(9, 0xff), Buffer.from('"}')]))
    only(withMyCards(baseOf('ceo'), pages, dir), 'UTF-8')
  })
  it('BOM이 있어도 읽는다', () => {
    expect(ids(merge(`\uFEFF${JSON.stringify(mine(links()))}`)).includes('kiln-links')).toBe(true)
  })
  it('이상한 값에도 던지지 않고, 긴 글은 잘라서 싣는다', () => {
    const odd = [null, 1, 'x', [], {}, JSON.parse('{"__proto__":1}'), 'constructor', '__proto__', -1, true]
    for (const v of odd)
      for (const t of [
        { persona: 'ceo', cards: v, hidden: v, layout: v, note: v },
        mine(v, links({ id: v }), links({ title: v }), links({ weight: v }), links({ source: v }), links({ activity: v })),
        mine(links({}, { table: v }), links({}, { kind: v }), links({}, { order: v }), links({}, { order: [v] }), links({}, { filter: v }), links({}, { filter: [v] }), links({}, { filter: [{ field: v, is: v }] })),
        mine(links({}, { row: v }), links({}, { row: { text: v, meta: v, counts: v } }), links({}, { row: { text: 'label', meta: [v], counts: [v] } }), links({}, { row: { text: 'label', counts: [{ label: 'a', table: v, by: v, alive: v, except: v }] } })),
        { persona: 'ceo', layout: { costs: v, [String(v)]: v } },
      ])
        merge(t)
    expect(merge(mine(links({ ['k'.repeat(5000)]: 1 }))).problems.join().length < 400).toBe(true)
  })
})

describe('한도 — 64KB 안의 나쁜 파일도 빨리, 작게', () => {
  const fill = (n: number, one: (i: number) => unknown) => Array.from({ length: n }, (_, i) => one(i))
  const bytes = (v: unknown) => Buffer.byteLength(JSON.stringify(v))
  const tiny = (i: number) => ({ id: `c${i}` })
  const bad: Record<string, () => unknown> = {
    '카드 2000 + 감춤 5000': () => ({ persona: 'ceo', cards: fill(2000, tiny), hidden: fill(5000, (i) => i.toString(36)) }),
    '없는 감춤': () => ({ persona: 'ceo', hidden: fill(9000, (i) => `x${i.toString(36)}`) }),
    '없는 배치': () => ({ persona: 'ceo', layout: Object.fromEntries(fill(5000, (i) => [`x${i}`, 0])) }),
    '모르는 칸 (맨 위)': () => ({ persona: 'ceo', ...Object.fromEntries(fill(5000, (i) => [`x${i}`, 0])) }),
    '모르는 칸 (카드마다)': () => mine(...fill(40, (n) => ({ ...tiny(n), ...Object.fromEntries(fill(110, (i) => [`x${i}`, 0])) }))),
    '차례 · 거름 · 곁글 · 세기': () => mine(links({}, { order: fill(2500, () => 'a'), filter: fill(400, () => ({ field: 'a', is: 'b' })), row: { text: 'a', meta: fill(2500, () => 'a'), counts: fill(400, () => ({ a: 1 })) } })),
    '틀린 카드 40 + 긴 이름': () => mine(...fill(40, (i) => ({ id: `${'k'.repeat(50)}${i}`, title: 'ㄱ'.repeat(300) })), ),
    '한 글자씩 다른 긴 이름': () => ({ persona: 'ceo', cards: fill(40, (i) => ({ id: `${'k'.repeat(55)}${i}` })), hidden: fill(60, (i) => `${'k'.repeat(30)}${i}`), layout: Object.fromEntries(fill(60, (i) => [`${'j'.repeat(30)}${i}`, 0])) }),
    '깊은 겹': () => `{"persona":"ceo","note":${'['.repeat(30000)}${']'.repeat(30000)}}`,
  }
  for (const [name, make] of Object.entries(bad))
    it(name, () => {
      const text = make()
      const body = typeof text === 'string' ? text : JSON.stringify(text)
      expect(Buffer.byteLength(body) <= HOME_FILE_MAX).toBe(true)
      const dir = put(body)
      const t0 = performance.now()
      const { home } = withMyCards(baseOf('ceo'), pages, dir)
      const ms = performance.now() - t0
      expect([ms < 200 || ms, bytes(home) < 100 * 1024 || bytes(home)]).toEqual([true, true])
      const reasons = [...(home.problems ?? []), ...home.sections.flatMap((s) => s.problems ?? [])]
      expect(reasons.length > 0).toBe(true)
      expect(reasons.filter((m) => !/^외 \d+개/.test(m)).length <= HOME_LIMITS.problems).toBe(true)
    })
  it('카드가 넘으면 기본 홈과 까닭 한 줄, 감춤 · 배치가 넘으면 앞의 것만 보고 한 줄', () => {
    const many = merge(mine(...fill(HOME_LIMITS.cards + 1, (i) => links({ id: `c${i}` }))))
    expect(ids(many)).toEqual(baseOf('ceo').sections.map((s) => s.id))
    expect(many.home.problems!.length).toBe(1)
    expect(many.home.problems![0]).toContain(`cards: ${HOME_LIMITS.cards + 1}개는 너무 많다 — ${HOME_LIMITS.cards}개까지`)
    expect(merge(mine(...fill(HOME_LIMITS.cards, (i) => links({ id: `c${i}` })))).problems).toEqual([])
    expect(merge({ persona: 'ceo', hidden: fill(HOME_LIMITS.hidden + 5, () => 'costs') }).problems).toEqual([`hidden: ${HOME_LIMITS.hidden + 5}개는 너무 많다 — ${HOME_LIMITS.hidden}개까지`])
    expect(merge({ persona: 'ceo', layout: Object.fromEntries(fill(HOME_LIMITS.layout + 1, (i) => [`x${i}`, 0])) }).problems.filter((m) => m.startsWith('layout: 61개는 너무 많다')).length).toBe(1)
  })
  it('화면에는 20개까지 + 외 n개, 틀린 카드는 저마다 까닭이 남고, schema:check에는 모두', () => {
    const r = merge(mine(...fill(30, (i) => ({ id: `c${i}`, title: 'x', source: 1 }))))
    const broken = r.home.sections.filter((s) => s.mine)
    expect(broken.every((s) => s.problems!.length > 0)).toBe(true)
    expect(broken.at(-1)!.problems![0]).toContain('외 ')
    expect(r.problems.length >= 30).toBe(true)
  })
  it('쓸 수 있는 것은 12개까지, 긴 글은 견주지 않는다', () => {
    const list = fill(50, (i) => `name${i}`)
    expect(hint('zzz', list)).toBe(`쓸 수 있는 것: ${list.slice(0, 12).join(' · ')} 외 38개`)
    expect(nearest('a'.repeat(41), ['a'.repeat(41)])).toBe(undefined)
  })
})

describe('카드의 글 칸 — 길이와 보이지 않는 글자 (security-home-cards.md F1)', () => {
  const card = (over: object) => merge(mine(links({ empty: 'a', note: 'a', ...over }, { ref: 'a', ...('ref' in over ? { ref: over.ref } : {}) })))
  const cp = (n: number) => String.fromCodePoint(n)
  it('이름 100 · 빈 글 200 · 출처 200 · 메모 500자', () => {
    for (const [k, max] of [['title', 100], ['empty', 200], ['note', 500]] as const) {
      expect(card({ [k]: '가'.repeat(max) }).problems).toEqual([])
      expect(card({ [k]: '가'.repeat(max + 1) }).problems.join()).toContain(`${k}: ${max}자까지`)
    }
    expect(merge(mine(links({}, { ref: 'a'.repeat(201) }))).problems.join()).toContain('source.ref: 200자까지')
    expect(merge(mine(links({}, { row: { text: 'label', counts: [{ label: 'a'.repeat(101), table: 'portal.keyword_links', by: 'linkId' }] } }))).problems.join()).toContain('counts[0].label: 100자까지')
  })
  it('방향 바꿈 · 보이지 않는 글자 · 제어 글자는 까닭. 메모만 줄바꿈을 받는다. 틀린 이름은 화면에 싣지 않는다', () => {
    for (const n of [0x202e, 0x3164, 0x200b, 0x1b, 0x0a])
      for (const k of ['title', 'empty']) {
        const r = card({ [k]: `a${cp(n)}b` })
        expect(r.problems.join()).toContain(`${k}: 받지 않는 글자가 있다`)
        expect(JSON.stringify(r.home).includes(JSON.stringify(cp(n)).slice(1, -1))).toBe(false)
      }
    expect(card({ note: 'a\nb' }).problems).toEqual([])
    expect(card({ note: `a${cp(0x202e)}` }).problems.length).toBe(1)
    expect(merge({ persona: 'ceo', note: 'a'.repeat(501) }).problems).toEqual(['note: 500자까지'])
    expect(merge(mine(links({ title: '가'.repeat(60000 / 3) }))).home.sections[0].title).toBe('카드 1')
  })
  it('이름 · 빈 글은 NFC로 세고 화면에도 NFC로. 이모지 까닭을 알 수 있다', () => {
    const long = '가'.repeat(100).normalize('NFD')
    const r = card({ title: long, empty: '각'.repeat(200).normalize('NFD') })
    expect(r.problems).toEqual([])
    const own = r.home.sections.find((s) => s.mine)!
    expect([own.title, own.empty]).toEqual(['가'.repeat(100), '각'.repeat(200)])
    expect(card({ title: `a${cp(0x2764)}${cp(0xfe0f)}` }).problems.join()).toContain('일부 이모지')
    expect(card({ title: `a${cp(0x1f525)}` }).problems).toEqual([])
  })
  it('까닭 글에 옮긴 값에서도 보이지 않는 글자를 드러낸다', () => {
    const r = merge(mine(links({ [`a${cp(0x1b)}[31m${cp(0x202e)}`]: 1 })))
    expect([r.problems.join().includes(cp(0x1b)), r.problems.join().includes(cp(0x202e))]).toEqual([false, false])
  })
})

describe('누르면 가는 주소 — 이 앱 안의 길만', () => {
  const go = (activity: string, persona = 'writer') =>
    merge({ persona, cards: [{ id: 'mine', title: '글', source: { kind: 'external', ref: '바깥' }, empty: '글', activity }] }, persona).problems
  it('바깥으로 나가는 꼴 · 모르는 화면은 까닭', () => {
    for (const bad of ['//evil.example/x', '/\\evil.example', '/\t/evil.example', '/\n/evil.example', '/books\\x', 'https://evil.example', 'javascript:alert(1)', '/', '/nope', '/booksx', ' /books', '/links/../../ceo', '/links/..//x', '/links/.', '/links//x', '/links/', '/books/%2e%2e/x', '/books/.%2E']) {
      expect([bad, go(bad).length > 0]).toEqual([bad, true])
      expect([bad, go(bad, 'ceo').length > 0]).toEqual([bad, true])
    }
    for (const ok of ['/books', '/set', '/links', '/books/mock-book']) expect(go(ok)).toEqual([])
    expect(go('/nope')[0]).toContain('쓸 수 있는 것: /today')
  })
  it('저장소 홈의 모양 검사도 같은 함수', () => {
    const { layout: _, ...writer } = baseOf('writer')
    const home = { ...writer, sections: [{ ...writer.sections[0], activity: '//evil.example' }] }
    expect(checkPageSchema(home, 'x').length).toBe(1)
  })
  it.runIf(has('writer'))('아는 화면 목록이 실제 길에 있다', () => {
    const declared = ['apps/gliam/src/part.tsx', 'apps/core/src/app/always.tsx'].map((f) => readFileSync(join(ROOT, f), 'utf8')).join('\n') // 작가 선언은 Gliam 안 (docs/plan/plan-gliam-app.md 12절 정할 것 2)
    for (const p of CODE_SCREENS.writer) expect([p, [`<앱>/<Lens>${p}`, `<앱>${p}`].some((at) => declared.includes(`path: '${at}'`)) || COMMON_SCREENS.some((s) => `/${s.path}` === p)]).toEqual([p, true])
  })
})

describe('이을 수 있는 자료 — 그 페르소나에 그리는 화면이 있는 것만', () => {
  it('CEO는 부모 표를 잇지도 세지도 못한다', () => {
    expect(merge(mine(links({}, { table: 'parent.meals', row: { text: 'menu' } }))).problems[0]).toContain('ceo 페르소나가 이을 수 있는 자료가 아니다')
    expect(merge(mine(links({}, { table: 'portal.place_notes' }))).problems[0]).toContain('쓸 수 있는 것: portal.keywords · portal.links')
    expect(merge(mine(links({}, { row: { text: 'label', counts: [{ label: '수', table: 'parent.recipe_ingredients', by: 'recipeId' }] } }))).problems[0]).toContain('셀 수 있는 자료가 아니다')
    expect(merge(mine(links({}, { row: { text: 'label', counts: [{ label: '키워드', table: 'portal.keyword_links', by: 'linkId' }] } }))).problems).toEqual([])
  })
  it('화면에 없는 글 칸은 쓰지 못한다 (갈무리 보기가 가리지 못하는 칸)', () => {
    expect(merge(mine(links({}, { row: { text: 'origin' } }))).problems[0]).toContain('카드에 쓰지 않는 칸')
  })
  it('거름: 때 칸 · 목록 칸 · 없는 거름은 까닭', () => {
    const why = (field: string, is: string) => merge(mine(links({}, { filter: [{ field, is }] }))).problems.join()
    for (const ok of [['updatedAt', 'week'], ['createdAt', 'today'], ['labelIds', 'empty'], ['note', 'empty']]) expect(why(ok[0], ok[1])).toBe('')
    expect(why('label', 'week')).toContain('날짜 · 때 칸에서만 — 쓸 수 있는 칸: fetchedAt · createdAt · updatedAt')
    expect(why('labelIds', 'tag')).toContain('없는 거름 — 쓸 수 있는 것: today · week · empty · yes · label · keyword')
  })
  it('거름 label: labelIds에서만, 이름이 있어야 하고, 다른 거름에는 value를 안 쓴다', () => {
    const why = (f: object) => merge(mine(links({}, { filter: [f] }))).problems.join()
    const label = { field: 'labelIds', is: 'label', value: '가마' }
    expect(why(label)).toBe('')
    for (const value of [undefined, '', '  ', 3]) expect(why({ ...label, value })).toContain('filter[0].value: 레이블 이름이 필요하다')
    expect(why({ ...label, value: '가'.repeat(51) })).toContain('50자까지')
    expect(why({ ...label, value: '가'.repeat(50).normalize('NFD') })).toBe('')
    expect(why({ ...label, field: 'lens' })).toContain('"label"은 labelIds 칸에서만')
    expect(why({ field: 'note', is: 'empty', value: 'x' })).toContain('is가 "label"이나 "keyword"일 때만 쓴다')
    expect(CARD_LIMITS.labelName).toBe(LABEL_NAME_MAX)
  })
  it('세기 카드: show는 count, row · order와 함께 쓰지 않고, 최소 칸은 세기 꼴', () => {
    const { row: _row, order: _order, ...source } = links().source
    const count = (over: object = {}, layout?: unknown) => merge({ ...mine({ id: 'n', title: '수', source: { ...source, show: 'count', ...over } }), ...(layout ? { layout: { n: layout } } : {}) })
    expect(count({ filter: [{ field: 'updatedAt', is: 'week' }] }).problems).toEqual([])
    expect(count({ show: 'cuont' }).problems.join()).toContain('"cuont"은 없는 값 — 표는 "table", 세기 카드는 "count"')
    expect(count({ row: { text: 'label' } }).problems.join()).toContain('source.row: 세기 카드(show)에는 쓰지 않는다')
    expect(count({ order: ['id'] }).problems.join()).toContain('source.order: 세기 카드(show)에는 쓰지 않는다')
    expect(count({ show: undefined }).problems.join()).toContain('"show": "count"')
    expect(count({ table: 'portal.received' }).problems.join()).toContain('닫힌 자료')
    expect(count({}, [0, 0, 2, 2]).problems).toEqual([])
    expect(count({}, [0, 0, 1, 2]).problems.join()).toContain('"세기" 카드에 작다 — 최소 폭 2 · 높이 2')
    expect(merge({ persona: 'writer', cards: [{ id: 'n', title: '수', source: { kind: 'table', table: 'writer.edits', show: 'count' } }] }, 'writer').problems).toEqual([])
  })
  const row = (over: object) => merge(mine(links({}, { row: { text: 'label', ...over } }))).problems.join()
  const counts = (over: object) => row({ counts: [{ label: '키워드', table: 'portal.keyword_links', by: 'linkId', ...over }] })
  it('counts.alive.table — 닫힌 표 · 다른 페르소나의 표 · 화면 없는 표', () => {
    for (const table of CLOSED_TABLES) expect(counts({ alive: { field: 'linkId', table } })).toContain(`alive.table: "${table}"은 닫힌 자료`)
    for (const table of ['parent.meals', 'portal.members', 'portal.place_notes', 'nope']) expect(counts({ alive: { field: 'linkId', table } })).toContain(`alive.table: "${table}"은 이을 수 있는 자료가 아니다`)
    expect(counts({ alive: { field: 'linkId', table: 'portal.links' } })).toBe('')
  })
  it('counts.by · except.field · alive.field · row.label · order의 칸', () => {
    expect(counts({ by: 'nope' })).toContain('counts[0].by: "nope"은')
    expect(counts({ except: { field: 'nope', values: [] } })).toContain('except.field: "nope"은')
    expect(counts({ alive: { field: 'nope', table: 'portal.links' } })).toContain('alive.field: "nope"은')
    expect(row({ label: 'nope' })).toContain('source.row.label: "nope"은')
    expect(merge(mine(links({}, { order: ['-nope'] }))).problems[0]).toContain('source.order[0]: "nope"은')
  })
  it('activity는 그 자료를 그리는 화면이어야 한다', () => {
    expect(merge(mine(links({ activity: 'keywords' }))).problems[0]).toContain('"keywords"은 portal.links을 그리는 화면이 아니다 — 쓸 수 있는 것: links')
  })
  it('목록마다 한도 — 넘으면 한 줄', () => {
    const n = (k: number, v: unknown) => Array.from({ length: k }, () => v)
    expect(row({ meta: n(5, 'nope') })).toBe('카드 "kiln-links" › source.row.meta: 5개는 너무 많다 — 4개까지')
    expect(row({ counts: n(5, {}) })).toBe('카드 "kiln-links" › source.row.counts: 5개는 너무 많다 — 4개까지')
    const src = (k: string, v: unknown) => merge(mine(links({}, { [k]: v }))).problems
    expect(src('filter', n(3, {}))).toEqual(['카드 "kiln-links" › source.filter: 3개는 너무 많다 — 2개까지'])
    expect(src('filter', n(2, { field: 'note', is: 'empty' }))).toEqual([])
    expect(src('order', n(5, 'nope'))).toEqual(['카드 "kiln-links" › source.order: 5개는 너무 많다 — 4개까지'])
  })
  it('kind가 table이 아닌데 자료 칸이 있으면 까닭. 아직 없는 표를 적은 spec은 된다', () => {
    const why = (source: object) => merge(mine({ id: 'a', title: 'a', empty: 'a', source: { ref: 'a', ...source } })).problems.join()
    for (const kind of ['file', 'external', 'spec']) expect(why({ kind, table: 'portal.links', row: { text: 'label' } })).toContain(`kind가 "${kind}"이면 쓰지 않는 칸: table · row — kind를 \`table\`로 쓰려 했나?`)
    expect(why({ kind: 'spec', order: ['id'] })).toContain('쓰지 않는 칸: order')
    expect(why({ kind: 'spec', table: 'ceo.costs', filter: [{ field: 'on', is: 'week' }] })).toBe('')
  })
  it('작가는 읽는 길이 주는 칸만, 차례 · 거름은 못 쓴다', () => {
    const card = (source: object) => merge({ persona: 'writer', cards: [{ id: 'mine', title: '글', source: { kind: 'table', table: 'writer.posts', row: { text: 'title' }, ...source } }] }, 'writer')
    expect(card({}).problems).toEqual([])
    expect(card({ order: ['no'] }).problems[0]).toContain('source.order')
    expect(card({ table: 'parent.meals', row: { text: 'menu' } }).problems[0]).toContain('writer 페르소나가 이을 수 있는 자료가 아니다')
    expect(card({ table: 'portal.links', row: { text: 'label' } }).problems).toEqual([]) // 빌린 공통 화면 (home-kinds.test.ts)
  })
  it('저장소의 홈 셋은 같은 검사를 지난다', () => {
    for (const h of REAL) for (const s of h.sections) expect(bindProblems(s, bindContext(h.persona, pages, [], h.id))).toEqual([])
  })
})

describe('layout — 모양만 본다', () => {
  const why = (layout: unknown) => merge({ persona: 'ceo', cards: [links()], layout }).home.problems ?? []
  const { w, h } = CARD_SHAPES.rows.min
  it('맞는 것 · 정수 넷 · 12칸 · 최소 칸 · 없는 카드', () => {
    expect(why({ 'kiln-links': [GRID_COLS - w, 0, w, h], costs: [0, 0, 6, 4] })).toEqual([])
    for (const bad of [[0, 0, 6], [0, 0, 6, 2.5], ['0', 0, 6, 4], [-1, 0, 6, 4], [0, 0, 0, 4], 'x']) expect(why({ 'kiln-links': bad }).length).toBe(1)
    expect(why({ 'kiln-links': [GRID_COLS - w + 1, 0, w, h] })[0]).toContain('12칸을 넘는다')
    expect(why({ 'kiln-links': [0, 0, w - 1, h] })[0]).toContain(`"줄" 카드에 작다 — 최소 폭 ${w} · 높이 ${h}`)
    expect(why({ 'kiln-links': [0, 0, w, MAX_H] })).toEqual([])
    expect(why({ 'kiln-links': [0, 0, w, MAX_H + 1] })[0]).toContain(`${MAX_H}까지`)
    expect(why({ nope: [0, 0, 6, 4] })).toEqual([]) // 이 판에 없는 카드일 수 있다 (home-editions.test.ts)
    expect(why({ 'kiln-link': [0, 0, 6, 4] })[0]).toContain('없는 카드')
    for (const shape of Object.keys(CARD_SHAPES) as (keyof typeof CARD_SHAPES)[]) expect(checkBox([0, 0, CARD_SHAPES[shape].min.w, CARD_SHAPES[shape].min.h], shape)).toEqual([])
  })
})

describe('카드 꼴의 칸 (새 9-2)', () => {
  it('최소 · 처음 크기', () => {
    const at = (k: 'min' | 'start') => Object.values(CARD_SHAPES).map((s) => `${s[k].w}×${s[k].h}`)
    expect(at('min')).toEqual(['1×1', '2×2', '3×2', '3×3', '3×2', '3×2', '3×2', '3×2', '2×2', '2×1', '3×2', '3×6'])
    expect(at('start')).toEqual(['2×1', '3×2', '6×3', '8×5', '6×7', '6×8', '6×5', '6×4', '6×7', '12×1', '3×2', '6×6'])
    expect(schema.$defs.box.description).toContain(`폭은 ${GRID_COLS}까지, 높이는 ${MAX_H}까지`)
  })
})

describe('폴더 — 사이트 스위치', () => {
  it('쓰는 사이트는 집 폴더, 개발 사이트는 따로 줄 때만 · 실제 폴더를 주면 없는 것으로', () => {
    const home = tmp()
    const real = join(home, USER_FOLDER, 'home')
    mkdirSync(real, { recursive: true })
    const alias = join(tmp(), 'alias')
    symlinkSync(real, alias)
    expect(myHomeDir(SITES.author, undefined, home)).toBe(real)
    expect(myHomeDir(SITES.team, undefined, home)).toBe(null)
    expect(myHomeDir(SITES.team, real, home)).toBe(null)
    expect(myHomeDir(SITES.team, alias, home)).toBe(null)
    expect(myHomeDir(SITES.team, real.toUpperCase(), home)).toBe(null)
    expect(myHomeDir(SITES.team, join(real, 'sub'), home)).toBe(null)
    const bare = tmp() // 아직 .gliam이 없는 집
    const link = join(tmp(), 'home-link')
    symlinkSync(bare, link)
    for (const same of [join(bare, '.gliam/home'), join(bare, '.GLIAM/Home'), join(link, '.gliam/home')]) expect(myHomeDir(SITES.team, same, bare)).toBe(null)
    for (const under of ['.gliam', '.gliam/home2', '.GLIAM']) expect(myHomeDir(SITES.team, join(bare, under), bare)).toBe(null) // F2
    for (const inRepo of [ROOT, join(ROOT, 'schemas'), join(ROOT, 'nope/deep')]) expect(myHomeDir(SITES.team, inRepo, bare)).toBe(null)
    expect(myHomeDir(SITES.team, join(bare, '.gliam2'), bare)).toBe(join(bare, '.gliam2'))
    expect(myHomeDir(SITES.team, '/mock/home', home)).toBe('/mock/home')
    for (const bad of ['', 'home', '~/.gliam/home']) {
      expect(() => homeDirOf(bad, home)).toThrow()
      expect(() => myHomeDir(SITES.team, bad, home)).toThrow()
    }
  })
  it('요청마다 다시 견준다 — 켠 뒤에 사용자 폴더로 이어진 링크도', async () => {
    const home = tmp()
    const real = join(home, USER_FOLDER, 'home')
    mkdirSync(real, { recursive: true })
    writeFileSync(join(real, 'ceo.json'), JSON.stringify(mine(links())))
    const given = join(tmp(), 'given')
    const app = new Hono()
    mountPages(app as never, () => myHomeDir(SITES.team, given, home))
    const seen = async () => ((await (await app.request('/pages?persona=ceo')).json()) as { homes: HomePageSchema[] }).homes[0].sections.some((s) => s.id === 'kiln-links')
    mkdirSync(given)
    writeFileSync(join(given, 'ceo.json'), JSON.stringify(mine(links())))
    expect(await seen()).toBe(true)
    rmSync(given, { recursive: true })
    symlinkSync(real, given)
    expect(await seen()).toBe(false)
  })
  it('요청의 페르소나 이름은 경로가 되지 않는다', async () => {
    const dir = put(mine(links()))
    mkdirSync(join(dir, 'sub'))
    for (const q of ['../ceo', 'sub/../ceo', '%2e%2e%2fceo', 'trader']) expect((await apiOf(join(dir, 'sub'))(`?persona=${q}`)).homes).toEqual([])
  })
})

describe('모르는 칸', () => {
  it('저장소의 페이지 스키마에도 (안쪽 칸까지)', () => {
    const page = { id: 'a', persona: 'ceo', route: 'a', title: 'a', view: 'list', source: { table: 't', ordr: [] }, cells: [{ key: 'k', label: 'l', type: 'text', requird: true }], sumary: [] }
    const got = checkPageSchema(page, 'x').join('\n')
    for (const name of ['order', 'required', 'summary']) expect(got).toContain(`\`${name}\`를 쓰려 했나?`)
  })
  it('비슷한 이름은 가까울 때만', () => {
    expect(nearest('fliter', ['field', 'filter'])).toBe('filter')
    expect(nearest('lable', ['url', 'label'])).toBe('label')
    expect(nearest('name', ['note', 'url'])).toBe(undefined)
    expect(nearest('limit', SECTION_SOURCE_KEYS)).toBe(undefined)
  })
})

describe('갈무리 보기 — 내 카드의 글을 가린다', () => {
  it('이름 · 빈 상태 · 출처 글 · 세기 이름 · 까닭. 기본 카드는 그대로', () => {
    const r = merge(mine(links({ empty: '가마 비밀' }, { ref: '가마 비밀', row: { text: 'label', counts: [{ label: '가마 비밀', table: 'portal.keyword_links', by: 'linkId' }] } }), links({ id: 'b', kiln: 1 })))
    const out = r.home.sections.map(coverMine)
    expect(JSON.stringify(out).includes('가마')).toBe(false)
    expect(out.filter((s) => !s.mine)).toEqual(baseOf('ceo').sections)
  })
})

// ── JSON Schema와 안내 ──
type Schema = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
const schema: Schema = JSON.parse(readFileSync(join(ROOT, 'schemas/home-cards.schema.json'), 'utf8'))
const examples = [...readFileSync(join(ROOT, 'schemas/README.md'), 'utf8').matchAll(/```json\n([\s\S]*?)```/g)].map((m) => JSON.parse(m[1]))

// home-cards.schema.json이 쓰는 낱말만 아는 작은 검사기 (패키지를 들이지 않으려고). 모르는 낱말이면 던진다
function valid(s: Schema | boolean, v: any): boolean { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (typeof s === 'boolean') return s
  const obj = typeof v === 'object' && v !== null && !Array.isArray(v)
  return Object.entries(s).every(([k, x]) => {
    switch (k) {
      case '$schema': case '$id': case '$defs': case 'title': case 'description': case 'then': case 'else': return true
      case '$ref': return valid((x as string).slice(2).split('/').reduce((o, p) => o[p], schema), v)
      case 'type': return x === 'object' ? obj : x === 'array' ? Array.isArray(v) : x === 'integer' ? Number.isInteger(v) : typeof v === x
      case 'enum': return x.includes(v)
      case 'const': return x === v
      case 'pattern': return new RegExp(x).test(v)
      case 'minLength': return v.length >= x
      case 'maxLength': return v.length <= x
      case 'minItems': return v.length >= x
      case 'maxItems': return v.length <= x
      case 'minimum': return v >= x
      case 'maximum': return v <= x
      case 'maxProperties': return !obj || Object.keys(v).length <= x
      case 'required': return !obj || x.every((p: string) => p in v)
      case 'properties': return !obj || Object.keys(x).every((p) => !(p in v) || valid(x[p], v[p]))
      case 'additionalProperties': return !obj || Object.keys(v).every((p) => p in (s.properties ?? {}) || (x !== false && valid(x, v[p])))
      case 'items': return !Array.isArray(v) || v.every((i) => valid(x, i))
      case 'oneOf': return x.filter((o: Schema) => valid(o, v)).length === 1
      case 'allOf': return x.every((o: Schema) => valid(o, v))
      case 'dependentSchemas': return !obj || Object.keys(x).every((p) => !(p in v) || valid(x[p], v))
      case 'if': return valid(x, v) ? !s.then || valid(s.then, v) : !s.else || valid(s.else, v)
      default: throw new Error(`시험의 검사기가 모르는 낱말: ${k}`)
    }
  })
}

describe('home-cards.schema.json — 코드와 어긋나면 깨진다', () => {
  const defs = schema.$defs
  it('이을 수 있는 자료와 칸의 이름이 실제 표와 같고, 저마다 뜻이 있다', () => {
    const real: Record<string, string[]> = {}
    for (const h of homes) {
      const ctx = bindContext(h.persona, pages)
      for (const t of tablesOf(ctx)) real[t] = fieldsOf(ctx, t).sort()
    }
    const told = Object.fromEntries(Object.entries<Schema>(defs.fields).map(([t, f]) => [t, f.oneOf.map((o: Schema) => o.const).sort()]))
    // 공개판은 설정 화면에서 빼는 칸이 있어 이름 목록이 더 길 수 있다. 빠진 이름은 어느 판에서도 없어야 한다
    if (PUBLIC) for (const [t, names] of Object.entries(real)) expect(told[t]).toEqual(expect.arrayContaining(names))
    else expect(told).toEqual(real)
    for (const f of Object.values<Schema>(defs.fields)) for (const o of [f, ...f.oneOf]) expect(o.description.length > 0).toBe(true)
    for (const [t, names] of Object.entries(told)) if (Object.hasOwn(DATA_TABLES, t)) for (const n of names as string[]) expect(n in getTableColumns(DATA_TABLES[t as keyof typeof DATA_TABLES] as never)).toBe(true)
    expect(defs.source.allOf.flatMap((a: Schema) => a.if.properties.table?.const ?? []).sort()).toEqual(Object.keys(real).sort())
  })
  it('칸 · 값의 목록이 검사와 같고, 모든 칸에 설명이 있다', () => {
    const keys = (o: Schema) => Object.keys(o.properties).sort()
    expect(keys(schema)).toEqual([...HOME_FILE_KEYS].sort())
    const { grid } = schema.properties
    expect([keys(grid), grid.properties.cols.enum, grid.properties.row.oneOf]).toEqual([[...GRID_KEYS].sort(), [...DRAWN_COLS], [{ type: 'integer', minimum: ROW_PX.min, maximum: ROW_PX.max }, { const: 'fit' }]])
    expect(keys(defs.card)).toEqual([...SECTION_KEYS].sort())
    expect(keys(defs.source)).toEqual([...SECTION_SOURCE_KEYS].sort())
    expect(keys(defs.row)).toEqual([...SECTION_ROW_KEYS].sort())
    expect(keys(defs.count)).toEqual([...SECTION_COUNT_KEYS].sort())
    const [named, made] = schema.properties.persona.oneOf
    expect([named.enum.sort(), made.pattern]).toEqual([homes.map((h) => h.persona).sort(), MY_PERSONA_ID.source])
    expect(defs.card.properties.weight.enum).toEqual([...HOME_WEIGHTS])
    expect([defs.card.properties.color.enum, defs.card.properties.icon.properties.pic.oneOf.map((o: Schema) => [o.const, o.description])]).toEqual([[...SHORTCUT_COLORS], Object.entries(SHORTCUT_PICS)])
    expect([...SHORTCUT_COLORS]).toEqual([...LABEL_COLORS])
    expect(defs.source.properties.kind.enum).toEqual([...HOME_SOURCE_KINDS])
    expect(defs.filter.properties.is.enum).toEqual([...HOME_FILTERS])
    expect(defs.card.properties.id.pattern).toBe(CARD_ID_RE.source)
    const { cards, hidden, layout } = schema.properties
    expect([cards.maxItems, hidden.maxItems, layout.maxProperties]).toEqual([HOME_LIMITS.cards, HOME_LIMITS.hidden, HOME_LIMITS.layout])
    expect([defs.source.properties.order.maxItems, defs.source.properties.filter.maxItems, defs.row.properties.meta.maxItems, defs.row.properties.counts.maxItems]).toEqual([CARD_LIMITS.order, CARD_LIMITS.filter, CARD_LIMITS.meta, CARD_LIMITS.counts])
    for (const o of [schema, defs.card, defs.source, defs.row, defs.count, defs.filter]) for (const p of Object.values<Schema>(o.properties)) expect(!!(p.description ?? defs[p.$ref?.split('/').at(-1)]?.description)).toBe(true)
  })
  it('안내의 예 열하나와 격자 · 달력 · 꾸밈의 예가 실제 검사와 JSON Schema를 지난다. 하나는 최근 저장한 링크', () => {
    expect(examples.length).toBe(14)
    expect(examples[12].cards[0].source).toEqual({ kind: 'calendar', week: 'monday' })
    expect([examples[11].grid, merge(examples[11], 'ceo').home.layout!['heading-k7w3ta']]).toEqual([{ cols: 24 }, [0, 12, 24, 2]])
    expect([examples[7].cards[0].source.filter[0].is, examples[8].cards[0].source.kind, examples[9].persona, examples[10].cards[0].source]).toEqual(['keyword', 'heading', 'writer', { kind: 'document', doc: 'my-context' }])
    expect([examples[3].cards[0].source.filter[0].is, examples[4].cards[0].source.show, examples[5].cards[0].source.show]).toEqual(['label', 'count', 'table'])
    for (const e of examples) {
      expect(merge(e, e.persona).problems).toEqual([])
      expect(valid(schema, e)).toBe(true)
    }
    expect(examples[0].cards[0].source.table).toBe('portal.links')
    const { title, ...rest } = REAL.find((h) => h.persona === 'ceo')!.sections.find((s) => s.id === 'keywords')! // 예 둘째 = 기본 카드에서 제목만 바꾼 것
    expect(examples[1].cards[0]).toEqual({ ...rest, title: examples[1].cards[0].title })
    expect(examples[1].cards[0].title === title).toBe(false)
    expect(valid(schema, mine(links({}, { fliter: [] })))).toBe(false)
    for (const over of [{ title: '  ' }, { empty: ' ' }]) expect([valid(schema, mine(links(over))), merge(mine(links(over))).problems.length]).toEqual([false, 1])
    const source = (over: object) => valid(schema, mine(links({}, over)))
    expect(valid(schema, mine({ id: 'n', title: '수', source: { kind: 'table', table: 'portal.links', show: 'count', row: { text: 'label' } } }))).toBe(false)
    expect(valid(schema, mine({ id: 'n', title: '수', source: { kind: 'table', table: 'portal.links', show: 'count' } }))).toBe(true)
    expect([source({ show: 'count' }), source({ show: 'count', row: undefined }), source({ filter: [{ field: 'labelIds', is: 'label' }] }), source({ filter: [{ field: 'note', is: 'empty', value: 'x' }] })]).toEqual([false, false, false, false])
    const notice = { id: 'a', title: 'a', empty: 'a', source: { kind: 'file', ref: 'a' } }
    expect([valid(schema, mine(notice)), valid(schema, mine({ ...notice, source: { ...notice.source, row: { text: 'label' } } })), ...['issue-turns', 'portal.links'].map((table) => valid(schema, mine({ ...notice, source: { ...notice.source, table } })))]).toEqual([true, false, true, false])
    expect(valid(schema, mine(links({}, { row: { text: 'name' } })))).toBe(false)
    const on = (value: unknown, field = 'id') => source({ filter: [{ field, is: 'keyword', value }] })
    expect([on('keyword:12'), on('가마'), on('keyword:0'), on(undefined), on('keyword:12', 'labelIds')]).toEqual([true, false, false, false, false])
    const held = (f: object) => source({ filter: [{ field: 'situationIds', is: 'situation', ...f }] })
    expect([held({}), held({ value: 's-aaaaaa' }), held({ field: 'lens' })]).toEqual([false, false, false]) // 페르소나의 홈의 안내다 — 상황 거름은 실제 검사와 같이 틀린 것
    const part = (over: object, s: object = {}) => valid(schema, mine({ id: 'a', title: 'a', source: { kind: 'heading', ...s }, ...over }))
    expect([part({}), part({ activity: 'keywords' }), part({}, { row: { text: 'label' } }), part({}, { table: 'portal.links' }), part({}, { to: 'keywords' })]).toEqual([true, false, false, false, false])
    const cal = (s: object, over: object = {}) => mine({ id: 'a', title: 'a', source: { kind: 'calendar', ...s }, ...over })
    for (const ok of [cal({}), cal({ week: 'monday', holidays: false })]) expect([valid(schema, ok), merge(ok).problems]).toEqual([true, []])
    for (const bad of [cal({ week: 'friday' }), cal({ holidays: 'yes' }), cal({ style: 'big' }), cal({ table: 'portal.links' }), cal({ order: [] }), cal({}, { activity: 'links' }), mine({ id: 'a', title: 'a', source: { kind: 'heading', week: 'monday' } })]) expect([JSON.stringify(bad), valid(schema, bad), merge(bad).problems.length > 0]).toEqual([JSON.stringify(bad), false, true])
    const doc = (s: object, over: object = {}) => valid(schema, mine({ id: 'a', title: 'a', source: { kind: 'document', doc: 'my-context', ...s }, ...over }))
    expect([doc({}), doc({ from: 'end' }), doc({ doc: undefined }), doc({ doc: '../x' }), doc({ from: 'start' }), doc({ table: 'portal.links' }), doc({}, { activity: 'links' }), part({}, { doc: 'my-context' })]).toEqual([true, true, false, false, false, false, false, false])
  })
})

describe('바로가기의 그림과 색 · 메모의 크기 (조각 4)', () => {
  const go = (over: object) => mine({ id: 'go', title: '가마', source: { kind: 'shortcut', to: 'link:40' }, ...over })
  it('이름만 받는다 — 주소 · 경로 · data: · SVG · 목록에 없는 것은 까닭', () => {
    for (const ok of [{}, { icon: { pic: 'book' } }, { icon: { text: '유' } }, { icon: { text: '🔥' } }, { icon: { text: '가마' }, color: 'teal' }]) expect([JSON.stringify(ok), merge(go(ok)).problems, valid(schema, go(ok))]).toEqual([JSON.stringify(ok), [], true])
    const bads = [{ icon: 'book' }, { icon: {} }, { icon: { pic: 'book', text: '책' } }, { icon: { pic: 'https://a.example/i.png' } }, { icon: { pic: 'constructor' } }, { icon: { pic: '../x' } }, { icon: { src: 'data:image/svg+xml,x' } }, { icon: { text: '<svg/>' } }, { icon: { text: ' ' } }, { color: '#fff' }, { color: 'url(x)' }]
    for (const bad of bads) expect([JSON.stringify(bad), merge(go(bad)).problems.length > 0]).toEqual([JSON.stringify(bad), true])
    expect(merge(go({ icon: { text: '가\u202e' } })).problems.join()).toContain('받지 않는 글자')
    expect(merge(mine(links({ icon: { pic: 'book' }, color: 'red' }))).problems.length).toBe(2) // 바로가기에서만
  })
  it('메모는 왼쪽 맨 위에서 크기만 — 카드의 id로는 쓰지 못한다', () => {
    const box = (memo: unknown) => merge({ persona: 'ceo', layout: { memo } })
    expect([box([0, 0, 3, 7]).problems, box([0, 0, 3, 7]).home.layout]).toEqual([[], { memo: [0, 0, 3, 7] }])
    for (const b of [[1, 0, 6, 6], [0, 2, 6, 6], [0, 0, 2, 6]]) expect([b, box(b).problems.length, box(b).home.layout]).toEqual([b, 1, undefined])
    expect(merge(mine(links({ id: 'memo' }))).problems.join()).toContain('메모 자리의 이름')
    expect(merge({ persona: 'ceo', hidden: ['memo'] }).problems.length).toBe(1)
  })
})

describe('pnpm schema:check — 내 파일도 본다', () => {
  const run = (dir: string) => {
    const r = spawnSync(process.execPath, [join(ROOT, 'packages/db/scripts/schema-check.ts')], { env: { PATH: process.env.PATH, MADELEINE_HOME_DIR: dir }, encoding: 'utf8' })
    return { code: r.status, out: r.stdout + r.stderr }
  }
  it('없음 · 맞음 · 틀림 · 모르는 이름', () => {
    const empty = tmp()
    const none = run(empty)
    expect(none.code).toBe(0)
    expect(none.out).toContain(`내 카드 파일 0개 — ${empty}/<페르소나>.json 자리에서 찾았다`)
    expect(run(join(empty, 'nope')).out).toContain('내 카드 파일 0개')
    mkdirSync(join(empty, 'home'))
    writeFileSync(join(empty, 'home', 'ceo.json'), '{}')
    const under = run(empty)
    expect(under.code).toBe(0)
    expect(under.out).toContain('내 카드 파일 0개')
    expect(under.out).toContain('"home/ceo.json": 읽지 않는다')
    for (const d of ['.confirmed', '.backups']) {
      mkdirSync(join(empty, d))
      writeFileSync(join(empty, d, 'ceo-secret.json'), '{')
    }
    const quiet = run(empty)
    expect([quiet.code, quiet.out.includes('secret')]).toEqual([0, false])
    const ok = run(put(examples[2], 'parent'))
    expect(ok.code).toBe(0)
    expect(ok.out).toContain('내 카드 파일 1개')
    expect(ok.out).toContain('배치 있음')
    const dir = put(mine(links({}, { fliter: [] })))
    const bad = run(dir)
    expect(bad.code).toBe(1)
    expect(bad.out).toContain('내 카드 ceo.json: 카드 "kiln-links" › source: 모르는 칸 "fliter"')
    expect(bad.out).toContain('내 카드 파일 1개')
    expect(run(put('{')).out).toContain('내 카드 파일 1개')
    const wrong = run(put('{}', 'ceoo'))
    expect(wrong.code).toBe(1)
    expect(wrong.out).toContain('"ceoo.json": 읽지 않는다')
    expect(wrong.out).toContain('`ceo.json`를 쓰려 했나?')
  }, 30_000)
  it('Claude Code 세션은 폴더를 주거나 --my-home을 붙여야 읽는다', () => {
    // 홈 폴더를 임시 폴더로 바꾼다 — 사용자의 파일에는 닿지 않는다. 틀린 파일을 두어 읽었는지 가른다
    const home = tmp()
    mkdirSync(join(home, USER_FOLDER, 'home'), { recursive: true })
    writeFileSync(join(home, USER_FOLDER, 'home', 'ceo.json'), '{')
    const go = (env: Record<string, string>, ...args: string[]) => {
      const r = spawnSync(process.execPath, [join(ROOT, 'packages/db/scripts/schema-check.ts'), ...args], { env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home, ...env }, encoding: 'utf8' })
      return { code: r.status, out: r.stdout + r.stderr }
    }
    const stopped = go({ CLAUDECODE: '1' })
    expect(stopped.code).toBe(2)
    expect(stopped.out).toContain('아무것도 읽지 않았다')
    expect(stopped.out).not.toContain('내 카드 파일')
    expect(go({ CLAUDECODE: '1', MADELEINE_HOME_DIR: tmp() }).code).toBe(0)
    expect(go({ CLAUDECODE: '1' }, '--my-home').out).toContain('내 카드 파일 1개')
    expect(go({}).out).toContain('내 카드 파일 1개')
  }, 30_000)
})

describe('홈 선언의 처음 자리 (layout)', () => {
  const card = (id: string) => ({ id, title: id, weight: 'normal', source: { kind: 'spec', ref: 'x' }, empty: 'x' })
  const home = (layout: unknown) => ({ id: 'ceo.home', persona: 'ceo', route: '', title: '오늘', view: 'home', sections: [card('a'), card('b')], layout }) as unknown as HomePageSchema
  it('없는 카드 · 12칸 밖 · 틀린 꼴은 선언의 문제다', () => {
    expect(checkPageSchema(home({ memo: [0, 0, 6, 6], a: [6, 0, 6, 3], b: [6, 3, 6, 3] }), 'x')).toEqual([])
    for (const bad of [{ c: [0, 0, 3, 3] }, { a: [10, 0, 6, 3] }, { a: [0, 0, 6] }, []]) expect([bad, checkPageSchema(home(bad), 'x').length > 0]).toEqual([bad, true])
  })
  it('내 카드 파일의 자리가 카드마다 이기고, 적지 않은 것은 선언의 자리를 달고 간다', () => {
    const base = home({ memo: [0, 0, 6, 6], a: [6, 0, 6, 3], b: [6, 3, 6, 3] })
    const mine = { state: 'ok' as const, print: 'x', raw: { persona: 'ceo', layout: { a: [0, 6, 12, 2] } } }
    expect(layer(base, [], { state: 'none' }).home.layout).toEqual(base.layout)
    const { home: own } = layer(base, [], mine)
    expect([own.layout, own.sections.map((x) => x.start)]).toEqual([{ memo: [0, 0, 6, 6], a: [0, 6, 12, 2] }, [undefined, [6, 3, 6, 3]]]) // 적지 않은 카드의 자리는 화면이 고른다 (grid.ts arrange)
    expect(layer(home(undefined), [], mine).home.layout).toEqual({ a: [0, 6, 12, 2] })
  })
})
