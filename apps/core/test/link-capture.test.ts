// 친 주소를 링크로 — 짜기 · 길 · 저장 · 되돌리기 (이슈 #127 · #145, docs/security/security-link-capture.md LC1 ~ LC12 · LC17 ~ LC19).
// 순수 함수와 메모리의 내장 DB만 쓴다. 글 · 주소 · 레이블은 모두 지어낸 것이다
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Hono } from '../../core-api/node_modules/hono/dist/index.js'
import { mountCapture, receipts } from '../../core-api/src/capture'
import { dbReadOnlyOf } from '../../core-api/src/gate/origin'
import { SITES } from '../../core-api/src/site'
import { lookCapture, saveCapture } from '../../../packages/db/src/capture'
import { captureSealOf, captureUrl, planCapture, type CaptureLink } from '../../../packages/db/src/capture-plan'
import { addressesIn, canCapture, CAPTURE_BODY_MAX, fitsCapture, withoutAddresses, type CapturePlan } from '../../../packages/db/src/capture-text'
import { trashRow, updateRow } from '../../../packages/db/src/data'
import { attachLink } from '../../../packages/db/src/keywords'
import { normalizeName } from '../../../packages/db/src/labels'
import type { PlanLabel } from '../../../packages/db/src/proposal-plan'
import { keywords, labels, links, portalEdits } from '../../../packages/db/src/tables/index'
import { LABS, openLab, TAGS, type LabDb } from './db-lab'

const label = (id: number, name: string, deletedAt: string | null = null): PlanLabel => ({ id, name, nameKey: normalizeName(name), deletedAt })
const LABELS = [label(1, 'Clay'), label(2, 'Kiln'), label(3, '읽을거리', '2026-12-16T00:00:00Z'), label(4, '느린 아침'), label(5, '느린_아침')]
const URL_A = 'https://mock.example/a'
const link = (over: Partial<CaptureLink> = {}): CaptureLink => ({ id: 7, url: URL_A, label: '', note: '', labelIds: [], situationIds: [], origin: 'hand', deletedAt: null, ...over })
const plan = (text: string, l: CaptureLink | null = null, all = LABELS) => planCapture(text, l, all)

describe('주소 찾기 (LC3 · LC4)', () => {
  it('앞뒤의 부호를 뗀다. 주소 안에 짝이 있는 괄호는 남긴다', () => {
    const cases: [string, string[]][] = [
      ['(https://example.com/a).', ['https://example.com/a']],
      ['「https://example.com/a」, 글', ['https://example.com/a']],
      ['https://mock.example/wiki/Clay_(art)', ['https://mock.example/wiki/Clay_(art)']],
      ['(https://mock.example/wiki/Clay_(art))', ['https://mock.example/wiki/Clay_(art)']],
      ['HTTPS://Mock.example/A?b=1#c', ['HTTPS://Mock.example/A?b=1#c']],
      [`${URL_A} 또 ${URL_A}`, [URL_A]],
      ['https://a.example 와 https://b.example', ['https://a.example', 'https://b.example']],
    ]
    for (const [text, want] of cases) expect([text, addressesIn(text)]).toEqual([text, want])
    for (const none of ['그냥 메모 #태그', 'javascript:alert(1)', 'data:text/html,x', 'file:///etc/hosts', 'obsidian://open?vault=a&file=b', 'https:/a', 'mock.example/a']) expect([none, addressesIn(none)]).toEqual([none, []])
  })
  it('주소를 뺀 나머지 — 주소만 있던 줄은 줄째 빠지고 다른 줄은 그대로', () => {
    expect(withoutAddresses(`앞 ${URL_A} 뒤`)).toBe('앞 뒤')
    expect(withoutAddresses(`첫 줄\n${URL_A}\n  들여 쓴  줄`)).toBe('첫 줄\n  들여 쓴  줄')
  })
  it('본문의 한도 안인지 화면이 먼저 안다', () => {
    expect([fitsCapture(URL_A), fitsCapture('가'.repeat(5400)), fitsCapture('가'.repeat(5500))]).toEqual([true, true, false])
  })
})

describe('받는 주소 (LC4 · LC5 · LC6)', () => {
  it('http · https만, 꼴이 깨진 것 · 아이디 · 숨은 글자는 거절', () => {
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'file:///a', 'obsidian://open?vault=a&file=b', 'https:/a', 'https:///a', 'https://a\\b', 'https://mock.example\\@evil.example/', 'https://u:p@mock.example/', 'https://u@mock.example/', 'https://mock.example/\u202ea', 'https://mock.example/\u200b', 'https://mock.example/\u3164', 'https://mock.example/\ufe0f', 'https://mock.example/a\ufeffb', `${URL_A} \ud800`]) expect([bad, plan(bad).how]).toEqual([bad, null])
    for (const ok of ['http://mock.example', 'HTTPS://mock.example/가마']) expect([ok, plan(ok).url]).toEqual([ok, ok])
  })
  it('길이는 UTF-8 2,000바이트까지 — 한글 주소도 바이트로', () => {
    const base = 'https://mock.example/'
    const ascii = (n: number) => base + 'a'.repeat(n - base.length)
    expect([captureUrl(ascii(2000)).ok, captureUrl(ascii(2001)).ok]).toEqual([true, false])
    const hangul = base + '가'.repeat(659) + 'aa'
    expect([Buffer.byteLength(hangul), captureUrl(hangul).ok, captureUrl(`${hangul}a`).ok]).toEqual([2000, true, false])
  })
  it('비밀일 수 있는 이름은 저장되고 알린다', () => {
    const risky = (u: string) => plan(`https://mock.example/${u}`).risky
    expect([risky('?access_token=1'), risky('#id_token=1'), risky('?v=77')]).toEqual([true, true, false])
  })
})

describe('이렇게 저장된다 (LC2 · LC6 · LC8)', () => {
  const pick = (p: CapturePlan) => [p.how, p.name, p.note, p.labels.map((l) => l.name), p.fresh, p.left.length]
  it('주소만 · 한 줄 · 여러 줄 · 긴 글', () => {
    expect(pick(plan(URL_A))).toEqual(['new', '', '', [], [], 0])
    expect(pick(plan(`${URL_A} 주말에 읽기 #clay #새것`))).toEqual(['new', '주말에 읽기', '', ['Clay'], ['새것'], 0])
    expect(pick(plan(`${URL_A}\n첫 줄\n둘째 줄\n#Kiln`))).toEqual(['new', '', '첫 줄\n둘째 줄', ['Kiln'], [], 0])
    expect(pick(plan(`${URL_A} ${'가'.repeat(201)}`))).toEqual(['new', '', '가'.repeat(201), [], [], 0])
    expect([plan(`${URL_A} ${'가'.repeat(500)}`).how, plan(`${URL_A} ${'가'.repeat(501)}`).how]).toEqual(['new', null])
    expect([plan(`${URL_A} https://b.example`).how, plan('글만').how]).toEqual([null, null])
  })
  it('숨은 글자가 든 이름 · 메모는 비우고 까닭을 보인다. 태그는 고치지 않고 버린다', () => {
    for (const bad of ['\u202e', '\u200b', '\u3164', '\ufe0f']) {
      expect([bad, ...pick(plan(`${URL_A} 이름${bad}`))]).toEqual([bad, 'new', '', '', [], [], 1])
      expect([bad, ...pick(plan(`${URL_A}\n첫\n둘${bad}`))]).toEqual([bad, 'new', '', '', [], [], 1])
      expect([bad, plan(`${URL_A} #태그${bad}`).fresh]).toEqual([bad, []])
    }
  })
  it('태그 스물하나: 스물만 붙이고 알린다. 붙은 것과 합쳐 넘으면 거절', () => {
    const tags = Array.from({ length: 21 }, (_, i) => `#t${i}a`).join(' ')
    expect([plan(`${URL_A} ${tags}`).fresh.length, plan(`${URL_A} ${tags}`).left.length]).toEqual([20, 1])
    expect(plan(`${URL_A} #새것`, link({ labelIds: Array.from({ length: 20 }, (_, i) => i + 100) })).how).toBe(null)
    expect(pick(plan(`${URL_A} #${'𐐷'.repeat(50)}`))).toEqual(['new', '', '', [], [], 1]) // 글자로는 50, 칸의 셈으로는 100
  })
  it('끝의 태그에 붙은 글은 이름에 남는다 — 말없이 사라지지 않는다', () => {
    expect(pick(plan(`${URL_A} 주말 #읽기:월요일까지`))).toEqual(['new', '주말 #읽기:월요일까지', '', [], ['읽기'], 0])
    expect(pick(plan(`${URL_A} 주말 #읽기(나중에꼭) #Clay.`))).toEqual(['new', '주말 #읽기(나중에꼭)', '', ['Clay'], ['읽기'], 0])
    expect(pick(plan(`${URL_A} #하나,#둘! (#셋)`))).toEqual(['new', '#하나,#둘! (#셋)', '', [], ['하나', '둘'], 0]) // 여는 괄호로 시작하면 태그가 아니다
    expect(pick(plan(`${URL_A} 주말 #하나,#둘!`))).toEqual(['new', '주말', '', [], ['하나', '둘'], 0])
  })
  it('친 글의 글자는 모두 주소 · 이름 · 메모 · 레이블 · 까닭 가운데 어딘가에 있거나 문장 부호 · 빈칸이다', () => {
    const tails = ['#읽기:월요일까지', '#읽기(나중에꼭)', '#읽기!!중요', '#읽기#123', '#읽기,둘째', '#읽기,#읽기2번', '#Aa#aA', '#읽기🙂', '#읽기~끝', '＃전각：뒤', '#a/b:c', '#a/', '#읽기+1', '#느린_아침:글', '#CLAY:글', `#${'길'.repeat(51)}`, `#${'𐐷'.repeat(50)}`, '#1월', '#①월', '#읽을거리!', '#읽기"둘"', Array.from({ length: 23 }, (_, i) => `#t${i}a`).join(' ')]
    const shapes = [(t: string) => `${URL_A} ${t}`, (t: string) => `${URL_A} 앞 글 ${t}`, (t: string) => `${t} ${URL_A}`, (t: string) => `(${URL_A}). ${t} #끝`, (t: string) => `첫 줄\n${URL_A}\n둘 ${t}`, (t: string) => `${URL_A} ${t} 뒤 글 ${t}`]
    // 하나라도 없으면 그 낱말을 돌려준다. 태그는 같게 보는 규칙(NFKC · 소문자 · _ = 빈칸)으로
    const plain = (s: string) => s.normalize('NFKC').toLowerCase().replace(/_/g, ' ')
    for (const text of shapes.flatMap((f) => tails.map(f))) {
      const p = plan(text)
      const kept = plain([p.url, p.name, p.note, ...p.labels.map((l) => l.name), ...p.fresh, ...p.left].join('\n'))
      const gone = plain(text).split(/[\p{P}\s]+/u).filter((w) => w && !kept.includes(w))
      expect([text, p.how, gone]).toEqual([text, 'new', []])
    }
  })
  it('살아 있는 링크: 레이블만 더한다. 친 이름은 옮기지 않는다고 말하고, 더할 것이 없으면 저장하지 않는다', () => {
    const had = link({ label: '옛 이름', labelIds: [1], origin: 'received' })
    expect(pick(plan(`${URL_A} 새 이름 #Clay #Kiln`, had))).toEqual(['had', '', '', ['Kiln'], [], 1])
    expect([canCapture(plan(`${URL_A} #Clay`, had)), canCapture(plan(`${URL_A} #Kiln`, had)), canCapture(plan(URL_A))]).toEqual([false, true, true])
    expect([plan(URL_A, had).was?.received, plan(`${URL_A} 옛 이름`, had).left]).toEqual([true, []])
  })
  it('휴지통의 링크: 친 이름이 있으면 바꾸고, 메모는 비었을 때만 채운다. 함께 살아나는 것을 담는다', () => {
    const gone = link({ label: '옛 이름', note: '옛 메모', labelIds: [1, 3], deletedAt: '2026-12-16T00:00:00Z' })
    const p = plan(`${URL_A} 새 이름`, gone)
    expect([...pick(p), p.was]).toEqual(['restored', '새 이름', '', [], [], 0, { name: '옛 이름', note: '옛 메모', received: false, labels: [{ id: 1, name: 'Clay', trashed: false }, { id: 3, name: '읽을거리', trashed: true }], situationIds: [] }])
    expect(pick(plan(`${URL_A}\n하나\n둘`, gone))).toEqual(['restored', '', '', [], [], 1])
    expect(pick(plan(`${URL_A}\n하나\n둘`, { ...gone, note: '' }))).toEqual(['restored', '', '하나\n둘', [], [], 0])
  })
  it('휴지통에 있는 레이블 · 비슷한 것이 둘인 레이블은 붙이지 않고 말한다', () => {
    const p = plan(`${URL_A} #읽을거리 #느린__아침`)
    expect([p.labels, p.fresh, p.left.length]).toEqual([[], [], 2])
  })
  it('봉인은 친 글과 계획 전체를 덮는다', () => {
    const text = `${URL_A} 이름 #Clay`
    const seal = (t: string, l: CaptureLink | null = null, all = LABELS) => captureSealOf(t, plan(t, l, all))
    const base = seal(text)
    expect([base.length, seal(text)]).toEqual([64, base])
    const others = [seal(`${text} `), seal(text, link()), seal(text, link({ deletedAt: '2026-12-16T00:00:00Z' })), seal(text, null, LABELS.slice(1)), seal(text, null, [label(1, 'Clay', '2026-12-16T00:00:00Z')])]
    expect(new Set([base, ...others]).size).toBe(6)
  })
})

describe('영수증 (LC9)', () => {
  const trace = (n: number) => ({ link: n, how: 'new' as const, added: [], made: 0, back: { label: '', note: '' }, edit: n })
  it('한 번 쓰면 버리고, 스무 건 · 십 분까지', () => {
    let at = 0
    const book = receipts(() => at)
    const ids = Array.from({ length: 21 }, (_, i) => book.give(trace(i)))
    expect([book.take(ids[0]), book.take(ids[1])?.trace.link, book.take(ids[1]), book.take('없음')]).toEqual([null, 1, null, null])
    at = 10 * 60_000
    expect(book.take(ids[2])).toBe(null)
  })
  it('도로 넣은 것도 처음 준 때부터 십 분, 새것이 스물이면 밀려난다', () => {
    let at = 0
    const book = receipts(() => at)
    const first = book.take(book.give(trace(0)))!
    at = 5 * 60_000
    book.back(first)
    expect(book.take(first.id)?.trace.link).toBe(0)
    for (let i = 1; i <= 20; i++) book.give(trace(i))
    book.back(first)
    expect(book.take(first.id)).toBe(null)
    const second = book.take(book.give(trace(21)))!
    at = 15 * 60_000
    book.back(second)
    expect(book.take(second.id)).toBe(null)
  })
})

describe('바깥 요청 없음 (LC17 · LC18)', () => {
  const read = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8')
  it('이름 미리 묻기를 끈다 · 새 코드에 바깥으로 가는 부름이 없다', () => {
    expect(read('apps/core/index.html')).toContain('<meta http-equiv="x-dns-prefetch-control" content="off"')
    for (const f of ['apps/core-api/src/capture.ts', 'packages/db/src/capture.ts', 'packages/db/src/capture-plan.ts', 'packages/db/src/capture-text.ts', 'packages/db/src/link-log.ts']) expect([f, /fetch\(|node:http|node:net|node:dns/.test(read(f))]).toEqual([f, false])
  })
})

describe('개발 사이트의 쓰기 (LC1)', () => {
  it('PostgreSQL이면 막고 내장 DB면 연다', () => expect([dbReadOnlyOf(SITES.team, undefined, false), dbReadOnlyOf(SITES.team, undefined, true)]).toEqual([true, false]))
})

describe.each(LABS)('$name — 길 · 저장 · 되돌리기', (lab) => {
  let db: LabDb
  let app: InstanceType<typeof Hono>
  const MARK = 'q7zmark'
  beforeAll(async () => {
    db = await openLab(lab, 'capture_test')
    await db.apply(TAGS)
    app = new Hono()
    mountCapture(app as never, db.owner.db)
  }, 60_000)
  afterAll(() => db?.drop())
  beforeEach(async () => {
    await db.owner.sql.unsafe('truncate portal.links, portal.labels, portal.keywords, portal.keyword_links, portal.edits restart identity cascade')
  })

  const send = (path: string, body: unknown, raw?: string) => app.request(`/data/portal.links/capture${path}`, { method: 'POST', body: raw ?? JSON.stringify(body) })
  const post = async (path: string, body: unknown) => (await send(path, body)).json()
  const look = (text: string) => post('/look', { text })
  const save = async (text: string) => post('', { text, seal: (await look(text)).seal })
  const undo = (receipt: string) => post('/undo', { receipt })
  const one = async () => (await db.owner.db.select().from(links))[0]
  const counts = async () => [await db.owner.db.$count(links), await db.owner.db.$count(labels), await db.owner.db.$count(portalEdits)]
  const addLabel = async (name: string, deletedAt: Date | null = null) => (await db.owner.db.insert(labels).values({ name, nameKey: normalizeName(name), deletedAt }).returning())[0].id

  it('본문: 한도 413 · 모르는 칸 · 글이 아닌 값 · JSON이 아닌 것 400. 모두 no-store', async () => {
    const answers = [
      await send('/look', { text: 'a'.repeat(CAPTURE_BODY_MAX) }),
      await send('/look', { text: URL_A, origin: 'received' }),
      await send('', { text: URL_A }),
      await send('', { text: URL_A, seal: 'a', labelIds: [1] }),
      await send('/undo', { receipt: 1 }),
      await send('/undo', null, '{'),
      await send('/look', { text: URL_A }),
    ]
    expect(answers.map((r) => [r.status, r.headers.get('cache-control')])).toEqual([413, 400, 400, 400, 400, 400, 200].map((s) => [s, 'no-store']))
    expect(await counts()).toEqual([0, 0, 0])
  })

  it('저장된 줄 = 미리 본 것. 첫 저장은 링크가 하나도 없었을 때만 (휴지통도 센다)', async () => {
    await addLabel('Clay')
    const text = `${URL_A} 주말에 읽기 #clay #새것`
    const { plan: p } = await look(text)
    const done = await save(text)
    const row = await one()
    expect([done.result, done.first, Object.keys(done).sort()]).toEqual(['saved', true, ['first', 'receipt', 'result']])
    expect([row.url, row.label, row.note, row.origin, row.labelIds, row.lens]).toEqual([p.url, p.name, p.note, 'hand', [1, 2], []])
    expect((await db.owner.db.select().from(labels)).map((l) => l.name)).toEqual(['Clay', p.fresh[0]])
    expect((await save('https://b.example')).first).toBe(false)
    await trashRow(db.owner.db, 'portal.links', 1)
    await trashRow(db.owner.db, 'portal.links', 2)
    expect((await save('https://c.example')).first).toBe(false)
  })

  it('본 뒤에 바뀌면 아무것도 쓰지 않고 새 계획을 준다 · 옛 봉인 · 다른 글도', async () => {
    const id = await addLabel('Clay')
    const text = `${URL_A} #Clay`
    const { seal } = await look(text)
    await trashRow(db.owner.db, 'portal.labels', id)
    const before = await counts()
    const done = await post('', { text, seal })
    expect([done.result, done.plan.labels, done.plan.left.length, done.seal === seal]).toEqual(['changed', [], 1, false])
    expect((await post('', { text: `${text}!`, seal: done.seal })).result).toBe('changed')
    expect((await post('', { text, seal: '' })).result).toBe('changed')
    expect(await counts()).toEqual(before)
  })

  it('링크 넣기가 실패하면 레이블 · 기록도 남지 않고, 친 글은 답과 터미널에 없다', async () => {
    const text = `https://${MARK}.example/${MARK} ${MARK} #${MARK}`
    const { seal } = await look(text)
    await db.owner.sql.unsafe(`create function portal.stop_it() returns trigger language plpgsql as $$ begin raise exception 'no ${MARK}'; end $$; create trigger stop_it before insert on portal.links for each row execute function portal.stop_it()`)
    const said: unknown[] = []
    const spy = vi.spyOn(console, 'error').mockImplementation((...a) => void said.push(...a))
    try {
      const r = await send('', { text, seal })
      expect([r.status, (await r.text()).includes(MARK), said.length, said.join().includes(MARK)]).toEqual([500, false, 1, false])
    } finally {
      spy.mockRestore()
      await db.owner.sql.unsafe('drop trigger stop_it on portal.links; drop function portal.stop_it()')
    }
    expect(await counts()).toEqual([0, 0, 0])
  })

  it('넣은 줄이 없으면(그사이 같은 주소가 생김) 레이블까지 모두 되돌리고 "그사이 바뀜"', async () => {
    const text = `${URL_A} #새것`
    const { seal } = await look(text)
    await db.owner.sql.unsafe(`create function portal.skip_it() returns trigger language plpgsql as $$ begin return null; end $$; create trigger skip_it before insert on portal.links for each row execute function portal.skip_it()`)
    try {
      expect((await post('', { text, seal })).result).toBe('changed')
    } finally {
      await db.owner.sql.unsafe('drop trigger skip_it on portal.links; drop function portal.skip_it()')
    }
    expect(await counts()).toEqual([0, 0, 0])
  })

  it('레이블을 넣은 줄이 없거나(그사이 생김) 이름이 겹치면 모두 되돌리고 "그사이 바뀜"', async () => {
    const text = `${URL_A} #하나 #둘`
    const fails = [
      'begin return null; end',
      // 첫 레이블을 넣는 순간 다른 저장이 둘째 이름을 만든 것처럼
      "begin if new.name = '하나' then insert into portal.labels (name, name_key) values ('둘', '둘'); end if; return new; end",
    ]
    for (const body of fails) {
      const { seal } = await look(text)
      await db.owner.sql.unsafe(`create function portal.clash_it() returns trigger language plpgsql as $$ ${body} $$; create trigger clash_it before insert on portal.labels for each row execute function portal.clash_it()`)
      try {
        const r = await send('', { text, seal })
        expect([r.status, (await r.json()).result]).toEqual([200, 'changed'])
      } finally {
        await db.owner.sql.unsafe('drop trigger clash_it on portal.labels; drop function portal.clash_it()')
      }
      expect(await counts()).toEqual([0, 0, 0])
    }
  })

  // 접속이 여럿인 DB에서만: 다른 저장이 같은 레이블을 먼저 만들고 아직 끝내지 않은 동안
  it.runIf(lab.server)('같은 새 레이블을 만드는 저장 여럿이 겹쳐도 500이 아니다', async () => {
    for (let round = 0; round < 10; round++) {
      const texts = [1, 2, 3, 4].map((n) => `https://mock.example/${round}/${n} #새것${round}`)
      const seals = await Promise.all(texts.map((t) => look(t)))
      const all = await Promise.all(texts.map((text, i) => send('', { text, seal: seals[i].seal })))
      const results = await Promise.all(all.map(async (r) => `${r.status} ${(await r.json()).result}`))
      expect([results.filter((r) => r === '200 saved').length, results.filter((r) => r === '200 changed').length]).toEqual([1, 3])
    }
    expect((await counts()).slice(0, 2)).toEqual([10, 10])
  })

  it('있던 링크 · 되살린 링크도 저장한 뒤 키워드에 붙었으면 되돌리지 않는다. 전부터 붙어 있던 것은 막지 않는다', async () => {
    const [kw] = await db.owner.db.insert(keywords).values({ term: '가마', termKey: '가마' } as never).returning()
    for (const [url, deletedAt] of [['https://had.example', null], ['https://back.example', new Date()]] as const) {
      const [l] = await db.owner.db.insert(links).values({ url, deletedAt }).returning()
      const row = async () => (await db.owner.db.select().from(links)).find((x) => x.id === l.id)!
      const done = await save(`${url} #새것`)
      await attachLink(db.owner.db, kw.id, { url, role: 'saved' })
      const was = await row()
      expect([url, await undo(done.receipt)]).toEqual([url, { result: 'linked' }])
      expect(await row()).toEqual(was)
      const again = await save(`${url} #다른것`)
      expect([url, (await undo(again.receipt)).result]).toEqual([url, 'undone'])
    }
  })

  it('되돌리다 오류가 나면 0줄이고, 같은 영수증으로 다시 누를 수 있다', async () => {
    const done = await save(`${URL_A} #새것`)
    const before = await counts()
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await db.owner.sql.unsafe(`create function portal.stop_it() returns trigger language plpgsql as $$ begin raise exception 'no'; end $$; create trigger stop_it before update on portal.links for each row execute function portal.stop_it()`)
    try {
      expect((await send('/undo', { receipt: done.receipt })).status).toBe(500)
    } finally {
      spy.mockRestore()
      await db.owner.sql.unsafe('drop trigger stop_it on portal.links; drop function portal.stop_it()')
    }
    expect([await counts(), (await one()).deletedAt]).toEqual([before, null])
    expect([(await undo(done.receipt)).result, (await undo(done.receipt)).result]).toEqual(['undone', 'gone'])
  })

  it('같은 요청 둘을 함께 보내면 링크 한 줄 · 레이블 한 줄', async () => {
    const text = `${URL_A} #새것`
    const { seal } = await look(text)
    const done = await Promise.all([post('', { text, seal }), post('', { text, seal })])
    expect(done.map((d) => d.result).sort()).toEqual(['changed', 'saved'])
    expect((await counts()).slice(0, 2)).toEqual([1, 1])
  })

  it('받은 링크에 더하면 레이블만 늘고, 되돌리면 이번에 더한 것만 빠진다', async () => {
    const [a, b] = [await addLabel('Clay'), await addLabel('Kiln')]
    await db.owner.db.insert(links).values({ url: URL_A, label: '받은 이름', origin: 'received', labelIds: [a] })
    const done = await save(`${URL_A} 내 이름 #Clay #Kiln`)
    const row = await one()
    expect([row.label, row.origin, row.labelIds]).toEqual(['받은 이름', 'received', [a, b]])
    expect(await undo(done.receipt)).toEqual({ result: 'undone', how: 'had', kept: 0 })
    expect((await one()).labelIds).toEqual([a])
    expect((await one()).deletedAt).toBe(null)
  })

  it('새 링크를 되돌리면 휴지통으로, 새 레이블은 남는다. 다시 저장하면 같은 링크가 살아난다', async () => {
    const text = `${URL_A} 이름 #새것`
    const done = await save(text)
    expect(await undo(done.receipt)).toEqual({ result: 'undone', how: 'new', kept: 1 })
    expect([(await one()).deletedAt === null, (await db.owner.db.select().from(labels))[0].deletedAt]).toEqual([false, null])
    expect(await undo(done.receipt)).toEqual({ result: 'gone' })
    expect((await save(text)).result).toBe('saved')
    expect([(await one()).id, (await one()).deletedAt, (await one()).labelIds, await db.owner.db.$count(links)]).toEqual([1, null, [1], 1])
  })

  it('되살린 링크를 되돌리면 옛 이름 · 메모 · 레이블로 휴지통에', async () => {
    const a = await addLabel('Clay')
    await db.owner.db.insert(links).values({ url: URL_A, label: '옛 이름', labelIds: [a], deletedAt: new Date() })
    const done = await save(`${URL_A} 새 이름 #Kiln`)
    expect([(await one()).label, (await one()).deletedAt, (await one()).labelIds.length]).toEqual(['새 이름', null, 2])
    expect((await undo(done.receipt)).how).toBe('restored')
    expect([(await one()).label, (await one()).deletedAt === null, (await one()).labelIds]).toEqual(['옛 이름', false, [a]])
  })

  it('뒤에 고쳤거나 키워드에 붙었으면 되돌리지 않는다. 모르는 영수증도 0줄', async () => {
    const page = { id: 'p', persona: 'ceo', route: 'links', title: '', view: 'list', source: { table: 'portal.links' }, cells: [{ key: 'label', label: '', type: 'text' }] }
    const first = await save(URL_A)
    await updateRow(db.owner.db, [page as never], 'portal.links', 1, { label: '다른 탭' })
    const second = await save('https://b.example')
    const [kw] = await db.owner.db.insert(keywords).values({ term: '가마', termKey: '가마' } as never).returning()
    await attachLink(db.owner.db, kw.id, { url: 'https://b.example', role: 'saved' })
    const before = await counts()
    expect([await undo(first.receipt), await undo(second.receipt), await undo('없음')]).toEqual([{ result: 'edited' }, { result: 'linked' }, { result: 'gone' }])
    expect(await counts()).toEqual(before)
    expect((await db.owner.db.select().from(links)).map((l) => l.deletedAt)).toEqual([null, null])
  })

  it('저장하지 않는 글은 봉인이 맞아도 0줄', async () => {
    const text = `${URL_A} https://b.example`
    const { seal } = await lookCapture(db.owner.db, text)
    expect((await saveCapture(db.owner.db, text, seal)).result).toBe('changed')
    expect(await counts()).toEqual([0, 0, 0])
  })
})
