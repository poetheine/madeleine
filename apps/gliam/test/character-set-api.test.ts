// 인물 세트 시험 (이슈 #85 걸음 1, docs/plan/plan-character-set.md 8절): 시점 거르기 · 볼트 읽기 · 원고 자리 막기 · 볼트 밖 · 링크 막기 ·
// 응답에 절대 경로 0 · 가짜 세트 스크립트의 안전 규칙. 돌리는 길: packages/ligand/node_modules/.bin/vitest run --globals --root apps/gliam/test.
// 세트 글은 모두 지어낸 것 (fixtures/mock-set.mjs의 "모래톱섬"). 쓰는 시험은 임시 폴더에서만 — 진짜 원고 폴더 · ~/.gliam은 건드리지 않는다
// 이 파일 = 작가 API(apps/gliam/api)를 부르는 줄. 이슈 #156 걸음 6에서 apps/core/test/character-set.test.ts를 옮겼다. 화면 쪽 줄은 character-set.test.ts (docs/plan/plan-gliam-app.md 7절 10)
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildMockSet, MARKER, parseArgs, RefuseError, writeSet, yamlScalar } from './fixtures/mock-set.mjs'
import { DOCS_BACKUPS, DOCS_FOLDER } from '@madeleine/db/documents'
import { PUBLIC } from '@madeleine/db/user-folder'
import { getSet, listSets, MANUSCRIPT_ROOTS, readSetList } from '../api/sets'
import { CLOSED_REASON, guardOf, readSetFolder, REFUSED_REASON } from '../api/sets/folder'
import { buildSet, parseNote } from '../api/sets/read'
import { USER_FOLDER } from '../../../packages/db/src/user-folder'
import type { CharacterSet } from '../api/sets/types'
import { readEnv } from '../../../packages/db/src/env.ts'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (v: unknown) => { toBe: (x: unknown) => void; toEqual: (x: unknown) => void; toThrow: (x?: unknown) => void; toBeGreaterThan: (x: number) => void }
declare const afterEach: (fn: () => void) => void

type Files = Map<string, string>
const notesOf = (files: Files) => [...files].filter(([k]) => k.endsWith('.md') && !k.startsWith('.')).map(([path, text]) => ({ path, text }))
const mockSet = (): CharacterSet => buildSet('mock-set', notesOf(buildMockSet())).set as CharacterSet

const temps: string[] = []
const temp = () => {
  const d = realpathSync(mkdtempSync(join(tmpdir(), 'gliam-set-')))
  temps.push(d)
  return d
}
afterEach(() => {
  for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true })
})

describe('볼트 읽기 (앞머리 · 출처 갈래 · 장면부터 값)', () => {
  it('가짜 세트를 경고 없이 읽는다 — 자료 5 · 인물 4 · 장소 4 · 장면 5 · 사실 10 · 관계 9', () => {
    const { set, warnings } = buildSet('mock-set', notesOf(buildMockSet()))
    expect(warnings).toEqual([])
    expect([set.sources.length, set.characters.length, set.places.length, set.scenes.length, set.facts.length, set.relations.length]).toEqual([5, 4, 4, 5, 10, 9])
    expect(set.title).toBe('모래톱섬 (목업 세트)')
    expect(set.era.sources).toEqual(['src-field', 'src-book'])
    expect(set.sources.map((s) => s.kind)).toEqual(['book', 'photo', 'field', 'oral', 'invented'])
    expect(set.scenes.map((s) => s.order)).toEqual([1, 2, 3, 4, 5])
    expect(set.scenes[2]).toEqual({ id: 's3', order: 3, title: '창고의 장부', when: '둘째 날 저녁', place: 'storehouse', present: ['jinmok', 'seoha'] })
    expect(set.characters.find((c) => c.id === 'seoha')!.voiceSamples.value).toEqual(['물 들기 전에 와요.', '창고 아저씨한테 또 적어 달래요?'])
    expect(set.questions).toEqual([])
    expect(set.interviews).toEqual([])
  })

  it('앞머리: 한 줄 목록 · 줄마다 - 목록 · 따옴표 · 줄 끝 # · 겹친 맵은 건너뜀', () => {
    const { fm, body, bad } = parseNote(
      '---\ntype: character\naliases:\n  - "가, 나"\n  - 다\nsrc: [src-a, "src, b", [[노트]]]\nq: \'it\'\'s\'\nc: 값 # 주석\nnested:\n  key: v\n---\n본문',
    )
    expect(fm.aliases).toEqual(['가, 나', '다'])
    expect(fm.src).toEqual(['src-a', 'src, b', '[[노트]]'])
    expect(fm.q).toBe("it's")
    expect(fm.c).toBe('값')
    expect(bad).toBe(1)
    expect(body).toBe('본문')
    expect(parseNote('앞머리 없음').fm).toEqual({})
  })

  it('가리키는 값은 id · 이름 · 별칭 · [[노트]] 어느 것이든, 한국어 갈래 · type, @ 없는 아는 사람 = 장면 1부터', () => {
    const { set, warnings } = buildSet('t', [
      { path: '자료/책 하나.md', text: '---\ntype: 자료\nkind: 책\n---\n' },
      { path: '자료/지어냄.md', text: '---\ntype: source\nid: made\nkind: invented\n---\n' },
      { path: '인물/가람.md', text: '---\ntype: 인물\naliases: [별칭가]\nage: 스물\nage_src: ["[[책 하나]]"]\nlook: 처음\nlook@3: 나중\nlook@3_src: [made]\nrel.나리: 친구\nrel.나리@2: 적\n---\n' },
      { path: '인물/나리.md', text: '---\ntype: character\nid: nari\n---\n' },
      { path: '장소/뜰.md', text: '---\ntype: place\nlook: 넓다\n---\n' },
      { path: '장면/2 둘째.md', text: '---\ntype: scene\nplace: "[[뜰]]"\npresent: [별칭가, nari]\n---\n' },
      { path: '사실/비밀.md', text: '---\ntype: fact\nknowers: [가람, "[[나리]]@2"]\nsrc: [made]\n---\n# 머리말\n\n둘만 아는 비밀\n줄 둘\n' },
      { path: '사실/모두.md', text: '---\ntype: fact\nsince: 2\n---\n모두 아는 것' },
    ])
    expect(warnings).toEqual([])
    expect(set.sources[0]).toEqual({ id: '책 하나', kind: 'book', title: '책 하나' })
    const garam = set.characters.find((c) => c.name === '가람')!
    expect(garam.age).toEqual({ value: '스물', sources: ['책 하나'] })
    expect(garam.look).toEqual([
      { since: 1, value: '처음', sources: [] },
      { since: 3, value: '나중', sources: ['made'] },
    ])
    expect(set.relations).toEqual([{ from: '가람', to: 'nari', label: [{ since: 1, value: '친구', sources: [] }, { since: 2, value: '적', sources: [] }] }])
    expect(set.scenes[0]).toEqual({ id: '2 둘째', order: 2, title: '둘째', when: '', place: '뜰', present: ['가람', 'nari'] })
    const secret = set.facts.find((f) => f.id === '비밀')!
    expect(secret).toEqual({ id: '비밀', text: '둘만 아는 비밀 줄 둘', sources: ['made'], scope: 'private', knowers: [{ who: '가람', since: 1 }, { who: 'nari', since: 2 }] })
    expect(set.facts.find((f) => f.id === '모두')).toEqual({ id: '모두', text: '모두 아는 것', sources: [], scope: 'common', since: 2 })
  })

  it('틀린 노트는 까닭과 함께 건너뛴다 (순서 없는 장면 · 모르는 갈래 · 모르는 인물 · 겹친 id · 빈 사실)', () => {
    const { set, warnings } = buildSet('t', [
      { path: '장면/서막.md', text: '---\ntype: scene\n---\n' },
      { path: '자료/a.md', text: '---\ntype: source\nkind: 영상\n---\n' },
      { path: '인물/a.md', text: '---\ntype: character\nid: x\nage_src: [없는 자료]\n---\n' },
      { path: '인물/b.md', text: '---\ntype: character\nid: x\n---\n' },
      { path: '사실/a.md', text: '---\ntype: fact\nknowers: [유령@2]\n---\n글' },
      { path: '사실/b.md', text: '---\ntype: fact\n---\n' },
      { path: '자유 노트.md', text: '# 그냥 메모' },
    ])
    expect(set.scenes.length).toBe(0)
    expect(set.sources.length).toBe(0)
    expect(set.characters.length).toBe(1)
    expect(set.facts.length).toBe(1)
    expect(warnings.map((w) => w.path)).toEqual(['인물/b.md', '자료/a.md', '인물/a.md', '장면/서막.md', '사실/a.md', '사실/b.md'])
  })
})

// 임시 자리: <t>/writing = 원고 자리(빈 폴더, 시험이 만든 것), <t>/sets/mock = 가짜 세트, <t>/sets.json
function world() {
  const t = temp()
  const writing = join(t, 'writing')
  mkdirSync(writing)
  const dir = join(t, 'sets', 'mock')
  writeSet(dir, buildMockSet())
  const file = join(t, 'sets.json')
  const save = (list: unknown) => writeFileSync(file, JSON.stringify(list))
  save([{ name: 'mock-set', path: dir }])
  return { t, writing, dir, file, save, roots: [writing] }
}

describe('API — 목록 · 세트 하나', () => {

  it('응답에 절대 경로 0 — 임시 폴더 · 집 폴더 · 원고 자리 이름이 어디에도 없다', () => {
    const w = world()
    symlinkSync(join(w.t, 'writing'), join(w.dir, 'link')) // 경고에도 상대 경로만
    const text = JSON.stringify([listSets(w.file, w.roots), getSet(w.file, w.roots, 'mock-set').body])
    for (const needle of [w.t, homedir(), tmpdir(), w.writing, '/Users/', '/var/']) expect(text.includes(needle)).toBe(false)
  })

  it('목록 파일이 없으면 빈 목록, 깨졌으면 broken. 틀린 이름 · 겹친 이름 · 상대 경로 줄은 버린다', () => {
    const w = world()
    expect(listSets(join(w.t, 'none.json'), w.roots)).toEqual({ from: 'none', sets: [], dropped: 0 })
    writeFileSync(w.file, '{ 깨진')
    expect(listSets(w.file, w.roots).from).toBe('broken')
    w.save([{ name: '../up', path: w.dir }, { name: '.hidden', path: w.dir }, { name: 'a', path: 'rel/path' }, { name: 'ok', path: w.dir }, { name: 'OK', path: w.dir }])
    const r = readSetList(w.file)
    expect(r.entries.map((e) => e.name)).toEqual(['ok'])
    expect(r.dropped).toBe(4)
  })

  it('이름이 틀리면 400 · 목록에 없으면 404 · 폴더가 없으면 404', () => {
    const w = world()
    expect(getSet(w.file, w.roots, '../etc').status).toBe(400)
    expect(getSet(w.file, w.roots, '.mock').status).toBe(400)
    expect(getSet(w.file, w.roots, 'other').status).toBe(404)
    w.save([{ name: 'gone', path: join(w.t, 'nowhere') }])
    expect(getSet(w.file, w.roots, 'gone')).toEqual({ status: 404, body: { detail: '세트 폴더가 없다' } })
    expect(listSets(w.file, w.roots).sets[0].status).toBe('missing')
  })
})

describe('원고와의 선 (정한 것 3)', () => {
  it('원고 자리 안의 세트는 403 + 까닭 한 줄, 그 안을 읽지 않는다', () => {
    const w = world()
    const inside = join(w.writing, 'sets', 'mock')
    writeSet(inside, buildMockSet())
    w.save([{ name: 'inside', path: inside }])
    expect(getSet(w.file, w.roots, 'inside')).toEqual({ status: 403, body: { detail: REFUSED_REASON } })
    expect(listSets(w.file, w.roots).sets[0]).toEqual({ name: 'inside', status: 'refused', reason: REFUSED_REASON, title: 'inside', books: [], counts: null })
  })

  it('원고 자리를 품은 폴더(위 폴더)도 막는다 · 원고 자리 그 자체도', () => {
    const w = world()
    expect(guardOf(w.t, w.roots).status).toBe('refused')
    expect(guardOf(w.writing, w.roots).status).toBe('refused')
    expect(guardOf(`${w.writing}/`, w.roots).status).toBe('refused')
    expect(guardOf(join(w.writing.toUpperCase()), w.roots).status).toBe('refused') // 맥: 대소문자를 가리지 않는다
    expect(guardOf(w.dir, w.roots).status).toBe('ready')
    expect(guardOf(join(w.t, 'writing2'), w.roots).status).toBe('missing') // 이름 앞부분만 같은 폴더는 원고 자리가 아니다
  })

  it('내 문서 폴더와 겹치는 세트는 목록에서도 화면에서도 읽지 않는다', () => {
    const w = world()
    const closed = (d: string) => d === w.dir
    expect(guardOf(w.dir, w.roots, closed)).toEqual({ status: 'refused', reason: CLOSED_REASON })
    const docs = join(homedir(), USER_FOLDER, DOCS_FOLDER) // 경로만 견준다. 열지 않는다
    for (const path of [docs, join(docs, 'in'), join(homedir(), USER_FOLDER, DOCS_BACKUPS)]) {
      w.save([{ name: 'docs', path }])
      expect([getSet(w.file, w.roots, 'docs').status, listSets(w.file, w.roots).sets[0].reason]).toEqual([403, CLOSED_REASON])
    }
  })

  it('심볼릭 링크는 실제 경로로 풀어 본다 — 원고 자리를 가리키는 링크 세트는 막힘', () => {
    const w = world()
    const inside = join(w.writing, 'notes')
    mkdirSync(inside)
    symlinkSync(inside, join(w.t, 'sneaky'))
    symlinkSync(w.dir, join(w.t, 'fine'))
    w.save([{ name: 'sneaky', path: join(w.t, 'sneaky') }, { name: 'fine', path: join(w.t, 'fine') }])
    expect(getSet(w.file, w.roots, 'sneaky').status).toBe(403)
    expect(getSet(w.file, w.roots, 'fine').status).toBe(200)
  })

  it('세트 코드는 원고 자리를 상수로만 안다 (요청에서 받지 않음) — 기본은 이 저장소 옆 writing', () => {
    expect(MANUSCRIPT_ROOTS.length).toBe(PUBLIC ? 1 : 2) // 원고 폴더 · Spring
    expect(MANUSCRIPT_ROOTS[0].endsWith('/writing') || !!readEnv(process.env, 'WRITING_ROOT')).toBe(true)
  })
})

describe('볼트 밖 · 심볼릭 링크 · 점 이름 막기', () => {
  it('볼트 안의 링크(파일 · 폴더)는 따라가지 않고 건너뜀 + 경고, 점 이름 폴더 · 파일은 읽지 않음', () => {
    const w = world()
    const outside = join(w.t, 'outside')
    mkdirSync(outside)
    writeFileSync(join(outside, '밖.md'), '---\ntype: character\nid: outsider\n---\n')
    symlinkSync(join(outside, '밖.md'), join(w.dir, '인물', '밖.md'))
    symlinkSync(outside, join(w.dir, '밖 폴더'))
    mkdirSync(join(w.dir, '.hidden'))
    writeFileSync(join(w.dir, '.hidden', '숨은.md'), '---\ntype: character\nid: hidden\n---\n')
    writeFileSync(join(w.dir, '인물', '.점.md'), '---\ntype: character\nid: dot\n---\n')
    const { notes, warnings } = readSetFolder(w.dir)
    expect(notes.length).toBe(29)
    expect(notes.some((n) => n.path.startsWith('.') || n.path.includes('/.'))).toBe(false)
    expect(warnings).toEqual([
      { path: '밖 폴더', reason: '심볼릭 링크라 읽지 않음' },
      { path: '인물/밖.md', reason: '심볼릭 링크라 읽지 않음' },
    ])
    const one = getSet(w.file, w.roots, 'mock-set')
    expect(one.status === 200 && one.body.set.characters.map((c) => c.id).sort()).toEqual(['haram', 'jinmok', 'mun', 'seoha'])
  })
})

describe('가짜 세트 (fixtures/mock-set.mjs)의 안전 규칙', () => {
  it('빈 폴더 · 없는 폴더에는 쓰고, 표시 파일을 먼저 둔다', () => {
    const t = temp()
    const dir = join(t, 'new')
    writeSet(dir, buildMockSet())
    expect(existsSync(join(dir, MARKER))).toBe(true)
    expect(readdirSync(join(dir, '사실')).length).toBe(10)
  })

  it('표시 파일 없는 비어 있지 않은 폴더에는 아무것도 쓰지 않는다', () => {
    const t = temp()
    writeFileSync(join(t, '내 노트.md'), '지우면 안 됨')
    expect(() => writeSet(t, buildMockSet())).toThrow(RefuseError)
    expect(readdirSync(t)).toEqual(['내 노트.md'])
    expect(readFileSync(join(t, '내 노트.md'), 'utf8')).toBe('지우면 안 됨')
  })

  it('폴더 자체가 심볼릭 링크면 멈춘다', () => {
    const t = temp()
    mkdirSync(join(t, 'real'))
    symlinkSync(join(t, 'real'), join(t, 'link'))
    expect(() => writeSet(join(t, 'link'), buildMockSet())).toThrow(RefuseError)
    expect(readdirSync(join(t, 'real'))).toEqual([])
  })

  it('--clean은 표시 파일이 있을 때만 비운다 — 다시 쓰면 남은 옛 파일이 사라진다', () => {
    const t = temp()
    writeSet(t, buildMockSet())
    writeFileSync(join(t, '옛 파일.md'), 'x')
    writeSet(t, buildMockSet())
    expect(existsSync(join(t, '옛 파일.md'))).toBe(true)
    writeSet(t, buildMockSet(), { clean: true })
    expect(existsSync(join(t, '옛 파일.md'))).toBe(false)
  })

  it('인자: 모르는 인자 · 값 없는 --out은 거절, 기본 자리는 ~/.gliam/mock-set', () => {
    expect(() => parseArgs(['--size'])).toThrow(RefuseError)
    expect(() => parseArgs(['--out'])).toThrow(RefuseError)
    expect(parseArgs([]).out).toBe(join(homedir(), USER_FOLDER, 'mock-set'))
    expect(parseArgs(['--out', '~/x', '--clean'])).toEqual({ out: join(homedir(), 'x'), clean: true })
  })

  it('앞머리 값은 YAML로 읽히는 꼴로 (콜론 · 예약어 · 쉼표 든 목록 칸은 따옴표)', () => {
    expect(yamlScalar('평범한 글, 쉼표')).toBe('평범한 글, 쉼표')
    expect(yamlScalar('a: b')).toBe('"a: b"')
    expect(yamlScalar('yes')).toBe('"yes"')
    expect(yamlScalar('가, 나', true)).toBe('"가, 나"')
    expect(yamlScalar('[[노트]]')).toBe('"[[노트]]"')
  })
})
