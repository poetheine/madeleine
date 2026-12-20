// 인물 세트 걸음 3 시험 (이슈 #85, docs/plan/plan-character-set.md 11-4절): 카드 노트의 앞머리 칸 고치기 · 겹침(409) · 막이 · 화면 폼 ↔ 앞머리.
// 돌리는 길은 related.test.ts와 같다 (packages/ligand/node_modules/.bin/vitest run --globals --root apps/gliam/test).
// 쓰는 시험은 모두 임시 세트 볼트(mkdtemp)에서만 — 진짜 원고 폴더 · ~/.gliam은 건드리지 않는다. 글은 지어낸 것 (fixtures/mock-set.mjs의 "모래톱섬")
// 이 파일 = Gliam 화면 코드(apps/gliam/src)를 부르는 줄 (docs/plan/plan-gliam-app.md 7절 10). API 쪽 줄은 character-set-edit-api.test.ts
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildMockSet, writeSet } from './fixtures/mock-set.mjs'
import { SET_WRITE_OFF_REASON } from '../api/switch'
import { getSet, isSetWrite, patchSetNote } from '../api/sets'
import { CONFLICT_REASON, INTERVIEW_REASON, NOT_CARD_REASON, parseNotePatch, rewriteNote } from '../api/sets/edit'
import { REFUSED_REASON } from '../api/sets/folder'
import { WriteError } from '../api/sets/interview'
import { buildSet, parseNote } from '../api/sets/read'
import {
  addChanging,
  applyChange,
  changingSinces,
  characterForm,
  characterPatch,
  displayOf,
  factForm,
  factPatch,
  removeChanging,
  sceneForm,
  scenePatch,
  sourceOptions,
  type CharacterSet,
} from '../src/entities/character-set'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (v: unknown) => { toBe: (x: unknown) => void; toEqual: (x: unknown) => void; toThrow: (x?: unknown) => void; toBeGreaterThan: (x: number) => void }
declare const afterEach: (fn: () => void) => void

type Files = Map<string, string>
const notesOf = (files: Files) => [...files].filter(([k]) => k.endsWith('.md') && !k.startsWith('.')).map(([path, text]) => ({ path, text }))
const mockSet = (): CharacterSet => buildSet('mock-set', notesOf(buildMockSet())).set as CharacterSet
const CR = String.fromCharCode(13)
const BOM = String.fromCharCode(0xfeff)

const temps: string[] = []
const temp = () => {
  const d = realpathSync(mkdtempSync(join(tmpdir(), 'gliam-set-e-')))
  temps.push(d)
  return d
}
afterEach(() => {
  for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true })
})

// refs: 'link' = 지금 가짜 세트 (가리킴이 모두 [[노트]] · 블록 목록), 'id' = 예전 꼴 (id · 한 줄 목록) — id 꼴 · 한 줄 꼴을 지키는지 보는 시험만
function world(refs: 'link' | 'id' = 'link') {
  const t = temp()
  const writing = join(t, 'writing')
  mkdirSync(writing)
  const dir = join(t, 'sets', 'mock')
  writeSet(dir, buildMockSet({ refs }))
  const file = join(t, 'sets.json')
  const save = (list: unknown) => writeFileSync(file, JSON.stringify(list))
  save([{ name: 'mock-set', path: dir }])
  return { t, writing, dir, file, save, roots: [writing] }
}
type World = ReturnType<typeof world>

const JSON_TYPE = 'application/json'
const baseOf = (w: World, rel: string, dir = w.dir) => {
  const st = statSync(join(dir, rel))
  return { mtimeMs: st.mtimeMs, size: st.size }
}
const patch = (w: World, body: Record<string, unknown>, opts: { name?: string; on?: boolean; type?: string; raw?: string } = {}) =>
  patchSetNote(w.file, w.roots, opts.name ?? 'mock-set', opts.raw ?? JSON.stringify(body), opts.type ?? JSON_TYPE, opts.on ?? true)
const SEOHA = '인물/한서하.md'
const read = (w: World, rel: string, dir = w.dir) => readFileSync(join(dir, rel), 'utf8')
const filesIn = (dir: string, rel = ''): string[] =>
  readdirSync(join(dir, rel), { withFileTypes: true }).flatMap((e) => {
    const p = rel ? `${rel}/${e.name}` : e.name
    return e.isDirectory() && !e.isSymbolicLink() ? filesIn(dir, p) : [p]
  })
const lineDiff = (a: string, b: string) => {
  const x = a.split('\n')
  const y = b.split('\n')
  return { removed: x.filter((l) => !y.includes(l)), added: y.filter((l) => !x.includes(l)) }
}

describe('화면 폼의 값 ↔ 앞머리 칸', () => {
  const set = mockSet()
  const seoha = set.characters.find((c) => c.id === 'seoha')!

  it('인물 → 폼 값: 앞머리 칸 이름 그대로, 바뀌는 칸은 장면 1 = look, 장면 N = look@N', () => {
    const v = characterForm(seoha)
    expect([v.name, v.aliases, v.age, v.age_src, v.look, v['look@4'], v['look@4_src'], v.mes_example]).toEqual([
      '한서하',
      '등대집 딸',
      '열아홉',
      ['src-made'],
      '바닷바람에 튼 손, 아버지 작업복을 줄여 입음',
      '손에 등대 기름 냄새가 밴 채로 다님',
      ['src-oral'],
      '물 들기 전에 와요.\n창고 아저씨한테 또 적어 달래요?',
    ])
    expect(changingSinces(v, 'look')).toEqual([1, 4])
    expect(changingSinces(v, 'goal')).toEqual([1, 4])
  })

  it('고친 칸만 보낸다: 줄마다 하나 → 목록, 장면 N부터 더하기 · 빼기, 빈 새 칸은 보내지 않음', () => {
    const original = characterForm(seoha)
    let edits = applyChange(original, {}, { ...original, age: ' 스물 ', aliases: '등대집 딸\n\n서하\n' })
    edits = { ...edits, ...addChanging('fear', 3), ...removeChanging('look', 4) }
    expect(changingSinces(displayOf(original, edits), 'fear')).toEqual([1, 3])
    expect(characterPatch(original, edits)).toEqual({ fields: { age: '스물', aliases: ['등대집 딸', '서하'], 'look@4': null, 'look@4_src': null, 'fear@3': '', 'fear@3_src': [] } })
    // 되돌린 칸은 고친 칸에서 빠진다
    const back = applyChange(original, edits, { ...displayOf(original, edits), age: original.age })
    expect('age' in back).toBe(false)
    // 빈 새 칸을 서버로 보내도 노트에 빈 칸을 만들지 않는다
    const r = rewriteNote(buildMockSet().get(SEOHA)!, characterPatch(original, { ...addChanging('fear', 3) }).fields)
    expect(r.changed).toEqual([])
  })

  it('장면 폼: 제목 · 때 · 장소 · 무대 위', () => {
    const s3 = set.scenes.find((s) => s.order === 3)!
    const original = sceneForm(s3)
    expect(original).toEqual({ title: '창고의 장부', when: '둘째 날 저녁', place: 'storehouse', present: ['jinmok', 'seoha'] })
    expect(scenePatch(original, { present: ['jinmok', 'seoha', 'mun'], place: '' })).toEqual({ fields: { present: ['jinmok', 'seoha', 'mun'], place: '' } })
  })

  it('사실 폼: 몇몇만 앎 = knowers [인물@장면], 모두 앎으로 바꾸면 since + knowers 지움, 글은 text로', () => {
    const debt = set.facts.find((f) => f.id === 'f-debt')!
    const original = factForm(debt, set)
    expect([original.scope, original['knower.jinmok'], original['knower.seoha'], original['knower.mun']]).toEqual(['private', 1, 3, 0])
    expect(factPatch(original, { 'knower.mun': 4 }, set)).toEqual({ fields: { knowers: ['seoha@3', 'jinmok@1', 'mun@4'] } })
    expect(factPatch(original, { scope: 'common', since: 2 }, set)).toEqual({ fields: { since: '2', knowers: null } })
    expect(factPatch(original, { text: '새 글 ', src: ['src-book'] }, set)).toEqual({ fields: { src: ['src-book'] }, text: '새 글' })
    const ferry = factForm(set.facts.find((f) => f.id === 'f-ferry')!, set)
    expect(factPatch(ferry, { scope: 'private', 'knower.seoha': 2 }, set)).toEqual({ fields: { knowers: ['seoha@2'], since: null } })
  })

  it('폼 → 서버 → 다시 읽기: 사실을 몇몇만 앎으로 바꾸면 아는 사람이 그대로 읽힌다 (임시 볼트)', () => {
    const w = world()
    const rel = '사실/연락선 물때.md'
    const ferry = set.facts.find((f) => f.id === 'f-ferry')!
    const body = factPatch(factForm(ferry, set), { scope: 'private', 'knower.seoha': 2, 'knower.mun': 1 }, set)
    expect(patch(w, { path: rel, base: baseOf(w, rel), ...body }).status).toBe(200)
    const one = getSet(w.file, w.roots, 'mock-set', true)
    const f = one.status === 200 ? one.body.set.facts.find((x) => x.id === 'f-ferry')! : null
    expect(f && f.scope === 'private' && f.knowers).toEqual([
      { who: 'seoha', since: 2 },
      { who: 'mun', since: 1 },
    ])
  })

  it('자료 고르기 보기: 갈래 다섯 순서, 이름 앞에 갈래 글자', () => {
    expect(sourceOptions(set).map((o) => o.label.split(' · ')[0])).toEqual(['책', '사진', '답사', '구술', '지어냄'])
    expect(sourceOptions(set)[0]).toEqual({ label: '책 · 목업 책 · 섬마을 생활사', value: 'src-book' })
  })
})
