// 상황 정의의 꼴 (이슈 #96 걸음 5, docs/plan/plan-route-rule.md 5-7절 · 정할 것 4 · 5). 돌리는 길은 related.test.ts와 같다.
// 사용자의 실제 폴더는 보지 않는다 — 파일은 모두 시험마다 새로 만든 임시 폴더에. 값은 목업이다
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { readSituations } from '../../../packages/db/src/situation-file.ts'
import { checkSituation, checkSituations, isSituationId, SITUATION_KEYS, SITUATION_LIMITS, SITUATION_TEXT_MAX, SITUATION_ID, situationBadge, type LensSpace } from '../../../schemas/situation-schema.ts'
import { PERSONA_IDS as DECLARED } from '../../../schemas/persona-schema.ts'
import { ALWAYS } from '../src/app/always'
import { APPS } from '../src/app/apps'
import { ASSEMBLY, assemble } from '../src/app/assembly'
import { EDITION } from '../src/app/edition'
import { LIST } from '../src/app/parts'
import { WHOLE } from './assembly/parts-out'

const ROOT = new URL('../../..', import.meta.url).pathname
const made: string[] = []
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'madeleine-situation-'))
  made.push(d)
  return d
}
afterAll(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })))

const PERSONA_IDS = ASSEMBLY.personas.map((p) => p.def.id)
// student-middle은 상황의 꼴에도 맞는 페르소나 id다. 페르소나를 줄인 판(app/edition.ts)에는 없어 여기서 넣는다
const SPACE: LensSpace = { apps: APPS.map((a) => a.id), personas: [...new Set([...PERSONA_IDS, 'student-middle'])], taken: ['memo', 'overlay', 'dev'] }
const good = { id: 'launch-7f3k2a', kind: 'situation', label: '출간 준비', badge: '출', app: 'cns', draws: ['ceo', 'parent'], note: '책 한 권을 내는 동안' }
const check = (over: object) => checkSituation({ ...good, ...over }, 'launch-7f3k2a.json', SPACE)

describe('상황 id의 꼴 — 앞부분 + 꼬리 6자 (s-7f3k2a로 짓고, 손으로 지은 앞부분도 받는다)', () => {
  it('받는 것 · 떨어지는 것', () => {
    for (const id of ['s-7f3k2a', 'launch-7f3k2a', 'move-3k9d2x', '2nd-book-000000', `${'a'.repeat(33)}-abcdef`]) expect([id, isSituationId(id)]).toEqual([id, true])
    for (const id of ['launch', 'launch-7f3k2', 'launch-7f3k2ab', 'Launch-7f3k2a', '-launch-7f3k2a', 'launch--7f3k2a', 'launch-7F3K2A', 'a:b-7f3k2a', 'a*b-7f3k2a', 'a/b-7f3k2a', `${'a'.repeat(34)}-abcdef`, '7f3k2a']) expect([id, isSituationId(id)]).toEqual([id, false])
  })
})

describe('정의 하나의 검사', () => {
  it('예가 지난다 — app · badge · note는 적지 않아도 된다', () => {
    expect(check({})).toEqual([])
    const { app: _a, badge: _b, note: _n, ...least } = good
    expect(checkSituation(least, 'x.json', SPACE)).toEqual([])
  })
  it('글자 어김 · 꼴 밖 id', () => {
    expect(check({ id: 'Launch-7f3k2a' })).toEqual(['launch-7f3k2a.json: id "Launch-7f3k2a"가 Lens id의 글자 밖이다 (소문자 · 숫자 · 붙임표, 첫 글자는 소문자나 숫자, 40자까지)'])
    expect(check({ id: 'launch' })).toEqual(['launch-7f3k2a.json: id "launch"가 상황 id의 꼴 밖이다 — 읽히는 앞부분 + 붙임표 + 꼬리 6자 (예: s-7f3k2a)'])
    expect(check({ id: 7 })).toEqual(['launch-7f3k2a.json: id가 글자가 아니다'])
  })
  it('페르소나와 겹침 — 꼴에 맞는 페르소나 id(student-middle)도 막는다 · 예약어 자리', () => {
    expect(check({ id: 'student-middle' })).toEqual(['launch-7f3k2a.json: id "student-middle"가 페르소나 id와 같다 — 페르소나와 상황은 Lens 이름 공간 하나'])
    expect(checkSituation({ ...good, id: 'memo-abcdef' }, 'x', { ...SPACE, taken: ['memo-abcdef'] })).toEqual(['x: id "memo-abcdef"는 주소에서 이미 쓰는 이름이다'])
  })
  it('draws — 없음 · 비었음 · 모르는 페르소나 · 상황을 가리킴 · 두 번 · 글자 아님 · 너무 많음', () => {
    const { draws: _d, ...none } = good
    expect(checkSituation(none, 'x', SPACE)).toEqual(['x: draws: 페르소나 id의 목록이어야 한다 (하나 이상)'])
    expect(check({ draws: [] })).toEqual(['launch-7f3k2a.json: draws가 비었다 — 페르소나를 하나 이상 적는다'])
    expect(check({ draws: ['ceo', 'cel'] })).toEqual(['launch-7f3k2a.json: draws[1]: "cel"는 없는 페르소나 — `ceo`를 쓰려 했나? (쓸 수 있는 것: ' + SPACE.personas.slice(0, 12).join(' · ') + (SPACE.personas.length > 12 ? ` 외 ${SPACE.personas.length - 12}개` : '') + ')'])
    expect(check({ draws: ['launch-7f3k2a'] })).toEqual(['launch-7f3k2a.json: draws[0]: "launch-7f3k2a"는 상황이다 — 상황은 페르소나만 끌어온다'])
    expect(check({ draws: ['move-3k9d2x'] })).toEqual(['launch-7f3k2a.json: draws[0]: "move-3k9d2x"는 상황이다 — 상황은 페르소나만 끌어온다'])
    expect(check({ draws: ['student-middle'] })).toEqual([]) // 꼴이 닮아도 페르소나면 받는다
    expect(check({ draws: ['ceo', 'ceo'] })).toEqual(['launch-7f3k2a.json: draws[1]: "ceo"가 두 번'])
    expect(check({ draws: [3] })).toEqual(['launch-7f3k2a.json: draws[0]: 페르소나 id(글자)여야 한다'])
    expect(check({ draws: Array.from({ length: SITUATION_LIMITS.draws + 1 }, () => 'ceo') })[0]).toBe(`launch-7f3k2a.json: draws: ${SITUATION_LIMITS.draws + 1}개는 너무 많다 — ${SITUATION_LIMITS.draws}개까지`)
  })
  it('kind · app · 글 · 모르는 칸', () => {
    expect(check({ kind: 'persona' })).toEqual(['launch-7f3k2a.json: kind: "persona" — "situation"여야 한다'])
    expect(check({ app: 'gliem' })[0]).toMatch(/^launch-7f3k2a\.json: app: "gliem"는 앱 목록에 없다 — `gliam`를 쓰려 했나\?/)
    expect(check({ label: ' ' })).toEqual(['launch-7f3k2a.json: label가 비었다'])
    expect(check({ label: 'a'.repeat(SITUATION_TEXT_MAX.label + 1) })).toEqual([`launch-7f3k2a.json: label는 ${SITUATION_TEXT_MAX.label}자까지 (${SITUATION_TEXT_MAX.label + 1}자)`])
    expect(check({ label: '출간\u202e' })).toEqual(['launch-7f3k2a.json: label에 받지 않는 글자(보이지 않는 글자 · 제어 글자)가 있다'])
    expect([check({ badge: '출간' }), check({ badge: '🔥' }), check({ badge: '출간준' }).length]).toEqual([[], [], 1])
    expect(check({ base: '/cns/x' })[0]).toMatch(/^launch-7f3k2a\.json: 모르는 칸 "base"/)
    expect(checkSituation([], 'x', SPACE)).toEqual(['x: { }로 감싼 글이어야 한다'])
  })
  it('away · deleted — 있는 날짜 · UTC의 때. 치워 둔 것만 지울 수 있다', () => {
    const at = (m: string) => [`launch-7f3k2a.json: ${m}`]
    for (const ok of [{ away: '2026-12-23' }, { away: '2028-02-29', deleted: '2028-02-29T23:59:59Z' }, { away: '2026-12-23', deleted: '2026-12-23T09:00:00.123Z' }]) expect([ok, check(ok)]).toEqual([ok, []])
    for (const away of ['2026-02-30', '2026-13-01', '2026-1-1', '', null, 20261223, '2026-12-23T00:00:00Z', '2026-12-23\n']) expect([away, check({ away })]).toEqual([away, at('away: 있는 날짜 YYYY-MM-DD여야 한다')])
    for (const deleted of ['2026-12-23', '2026-02-30T00:00:00Z', '2026-12-23T24:00:00Z', '2026-12-23T09:00:00+09:00', '', null, 1]) expect([deleted, check({ away: '2026-12-23', deleted })]).toEqual([deleted, at('deleted: UTC의 때여야 한다 (예: 2026-12-23T09:00:00Z)')])
    expect(check({ deleted: '2026-12-23T09:00:00Z' })).toEqual(at('deleted가 있는데 away가 없다 — 치워 둔 것만 지울 수 있다'))
  })
  it('화면 밖에서 견주는 페르소나 목록(PERSONA_IDS)이 화면의 조립과 같다', () => {
    expect(PERSONA_IDS.filter((id) => !(DECLARED as readonly string[]).includes(id))).toEqual([])
    if (WHOLE && EDITION.personas === null) expect([...DECLARED].sort()).toEqual([...PERSONA_IDS].sort())
  })
  it('배지를 적지 않으면 이름의 첫 글자', () => {
    expect([situationBadge({ label: '출간 준비' }), situationBadge({ label: ' 👨\u200d👩\u200d👧 여행' }), situationBadge({ label: '이사', badge: '집' })]).toEqual(['출', '👨\u200d👩\u200d👧', '집'])
  })
  it('여럿 — 상황끼리 id가 겹치면 떨어지고, 서로를 끌어오지 못한다', () => {
    const items = [{ where: 'a', raw: good }, { where: 'b', raw: good }, { where: 'c', raw: { ...good, id: 'home-abcdef', draws: ['launch-7f3k2a'] } }]
    expect(checkSituations(items, SPACE)).toEqual(['c: draws[0]: "launch-7f3k2a"는 상황이다 — 상황은 페르소나만 끌어온다', '상황 id "launch-7f3k2a"가 둘이다 — Lens는 이름 공간 하나'])
  })
})

describe('조립의 Lens 이름 공간에 상황을 넣는 자리', () => {
  const problems = (...situations: unknown[]) => assemble(LIST, ALWAYS, APPS, situations).problems
  it('지금은 상황이 없고, 맞는 상황을 넣어도 어긋난 것이 없다', () => {
    expect(ASSEMBLY.problems).toEqual([])
    expect(problems(good)).toEqual([])
  })
  it('겹치는 id · 없는 draws · 예약어 id(Lens 없는 자리) · 꼴 밖 id가 모두 떨어진다', () => {
    if (PERSONA_IDS.includes('student-middle')) expect(problems({ ...good, id: 'student-middle' })).toEqual(['상황 「student-middle」: id "student-middle"가 페르소나 id와 같다 — 페르소나와 상황은 Lens 이름 공간 하나'])
    expect(problems(good, good)).toEqual(['상황 id "launch-7f3k2a"가 둘이다 — Lens는 이름 공간 하나'])
    expect(problems({ ...good, draws: ['nobody'] })[0]).toMatch(/^상황 「launch-7f3k2a」: draws\[0\]: "nobody"는 없는 페르소나/)
    expect(problems({ ...good, id: 'memo' })).toEqual(['상황 「memo」: id "memo"가 상황 id의 꼴 밖이다 — 읽히는 앞부분 + 붙임표 + 꼬리 6자 (예: s-7f3k2a)'])
    expect(problems({ ...good, id: 'a:b' })).toEqual(['상황 0번째: id "a:b"가 Lens id의 글자 밖이다 (소문자 · 숫자 · 붙임표, 첫 글자는 소문자나 숫자, 40자까지)'])
    expect(problems({ ...good, app: 'gliem' }).length).toBe(1)
  })
})

describe('폴더 읽기 — 지어낸 파일들', () => {
  const put = (dir: string, name: string, v: unknown) => writeFileSync(join(dir, name), typeof v === 'string' ? v : JSON.stringify(v, null, 2))
  it('정상 · 글자 어김 · 페르소나와 겹침 · 모르는 draws · 파일 이름과 id 다름 · 큰 파일 · 링크 파일', () => {
    const dir = tmp()
    put(dir, 'launch-7f3k2a.json', good)
    put(dir, 'move-3k9d2x.json', { ...good, id: 'move-3k9d2x', label: '이사', draws: ['parent'], app: undefined, away: '2026-12-01', deleted: '2026-12-02T03:04:05Z' })
    put(dir, 'Bad-7f3k2a.json', { ...good, id: 'Bad-7f3k2a' })
    put(dir, 'student-middle.json', { ...good, id: 'student-middle' })
    put(dir, 'trip-aaaaaa.json', { ...good, id: 'trip-aaaaaa', draws: ['nobody'] })
    put(dir, 'plan-bbbbbb.json', { ...good, id: 'plan-cccccc' })
    put(dir, 'big-dddddd.json', { ...good, id: 'big-dddddd', note: 'x'.repeat(SITUATION_LIMITS.bytes) })
    put(dir, 'real-eeeeee.json', { ...good, id: 'link-ffffff' })
    symlinkSync(join(dir, 'real-eeeeee.json'), join(dir, 'link-ffffff.json'))
    put(dir, 'broken-gggggg.json', '{ "id": ')
    put(dir, 'notes.txt', 'json 아님 — 보지 않는다')
    put(dir, '.hidden-hhhhhh.json', good)
    mkdirSync(join(dir, 'deeper'))
    const { situations, problems } = readSituations(dir, SPACE)
    const seen = expect.stringMatching(/^[0-9a-f]{64}$/)
    expect(situations).toEqual([
      { id: 'launch-7f3k2a', kind: 'situation', label: '출간 준비', badge: '출', app: 'cns', draws: ['ceo', 'parent'], note: '책 한 권을 내는 동안', seen },
      { id: 'move-3k9d2x', kind: 'situation', label: '이사', badge: '출', app: 'cns', draws: ['parent'], away: '2026-12-01', deleted: '2026-12-02T03:04:05Z', note: '책 한 권을 내는 동안', seen },
    ])
    expect(problems).toEqual([
      '"Bad-7f3k2a.json": 읽지 않는다 — 파일 이름은 <상황 id>.json ("Bad-7f3k2a"가 Lens id의 글자 밖이다 (소문자 · 숫자 · 붙임표, 첫 글자는 소문자나 숫자, 40자까지))',
      'big-dddddd.json: 너무 크다 — 16KB까지',
      'broken-gggggg.json: JSON이 아니다. 쉼표 · 따옴표 · 괄호를 본다',
      'link-ffffff.json: 연결 파일(심볼릭 링크)은 읽지 않는다 — 보통 파일로 둔다',
      'plan-bbbbbb.json: id "plan-cccccc"가 파일 이름과 다르다 — "plan-bbbbbb"여야 한다',
      'real-eeeeee.json: id "link-ffffff"가 파일 이름과 다르다 — "real-eeeeee"여야 한다',
      'student-middle.json: id "student-middle"가 페르소나 id와 같다 — 페르소나와 상황은 Lens 이름 공간 하나',
      expect.stringMatching(/^trip-aaaaaa\.json: draws\[0\]: "nobody"는 없는 페르소나/),
    ])
  })
  it('없는 폴더는 빈 목록 · 상대 경로는 던짐 · 폴더가 링크면 읽지 않음 · 파일 수 한도', () => {
    const dir = tmp()
    expect(readSituations(join(dir, 'none'), SPACE)).toEqual({ situations: [], problems: [] })
    expect(() => readSituations('situations', SPACE)).toThrow('절대 경로')
    expect(() => readSituations('', SPACE)).toThrow('절대 경로')
    const real = join(dir, 'real')
    mkdirSync(real)
    put(real, 'launch-7f3k2a.json', good)
    symlinkSync(real, join(dir, 'alias'))
    expect(readSituations(join(dir, 'alias'), SPACE)).toEqual({ situations: [], problems: ['상황 폴더가 연결(심볼릭 링크)이다 — 읽지 않는다'] })
    put(dir, 'file', 'x')
    expect(readSituations(join(dir, 'file'), SPACE).problems).toEqual(['상황 폴더 자리에 폴더가 아닌 것이 있다'])
    const many = join(dir, 'many')
    mkdirSync(many)
    for (let i = 0; i <= SITUATION_LIMITS.files; i++) put(many, `s${String(i).padStart(3, '0')}-abcdef.json`, { ...good, id: `s${String(i).padStart(3, '0')}-abcdef` })
    const r = readSituations(many, SPACE)
    expect([r.situations.length, r.problems]).toEqual([SITUATION_LIMITS.files, [`상황 파일 ${SITUATION_LIMITS.files + 1}개는 너무 많다 — ${SITUATION_LIMITS.files}개까지 — 이름 차례로 앞의 것만 읽었다`]])
  })
  it('UTF-8이 아닌 파일 · 풀어 쓴 한글은 NFC로', () => {
    const dir = tmp()
    writeFileSync(join(dir, 'bad-aaaaaa.json'), Buffer.from([0x7b, 0xff, 0x7d]))
    put(dir, 'nfd-bbbbbb.json', { ...good, id: 'nfd-bbbbbb', label: '출간'.normalize('NFD') })
    const r = readSituations(dir, SPACE)
    expect(r.problems).toEqual(['bad-aaaaaa.json: UTF-8 글이 아니다'])
    expect(r.situations.map((s) => s.label)).toEqual(['출간'])
  })
})

describe('situation.schema.json — 코드와 어긋나면 깨진다', () => {
  const schema = JSON.parse(readFileSync(join(ROOT, 'schemas/situation.schema.json'), 'utf8'))
  it('칸 · 꼴 · 한도가 검사와 같고, 모든 칸에 설명이 있다', () => {
    expect(Object.keys(schema.properties).sort()).toEqual([...SITUATION_KEYS].sort())
    expect(schema.properties.id.pattern).toBe(SITUATION_ID.source)
    expect(schema.properties.kind.const).toBe('situation')
    expect([schema.properties.label.maxLength, schema.properties.note.maxLength, schema.properties.draws.maxItems]).toEqual([SITUATION_TEXT_MAX.label, SITUATION_TEXT_MAX.note, SITUATION_LIMITS.draws])
    expect(schema.required.sort()).toEqual(['draws', 'id', 'kind', 'label'])
    for (const p of Object.values<{ description?: string }>(schema.properties)) expect(!!p.description).toBe(true)
    expect(schema.dependentRequired).toEqual({ deleted: ['away'] })
    expect([schema.properties.id.description.includes('s-7f3k2a'), schema.properties.id.description.includes('앞부분은 DB와 주소에 남는다')]).toEqual([true, true]) // SI5
  })
})
