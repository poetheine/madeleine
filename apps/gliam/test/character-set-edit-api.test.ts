// 인물 세트 걸음 3 시험 (이슈 #85, docs/plan/plan-character-set.md 11-4절): 카드 노트의 앞머리 칸 고치기 · 겹침(409) · 막이 · 화면 폼 ↔ 앞머리.
// 돌리는 길은 related.test.ts와 같다 (packages/ligand/node_modules/.bin/vitest run --globals --root apps/gliam/test).
// 쓰는 시험은 모두 임시 세트 볼트(mkdtemp)에서만 — 진짜 원고 폴더 · ~/.gliam은 건드리지 않는다. 글은 지어낸 것 (fixtures/mock-set.mjs의 "모래톱섬")
// 이 파일 = 작가 API(apps/gliam/api)를 부르는 줄. 이슈 #156 걸음 6에서 apps/core/test/character-set-edit.test.ts를 옮겼다. 화면 쪽 줄은 character-set-edit.test.ts (docs/plan/plan-gliam-app.md 7절 10)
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
import type { CharacterSet } from '../api/sets/types'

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
describe('읽기 응답 — 카드 노트마다 경로 · 고친 때 · 크기', () => {
  it('files: 인물 · 장소 · 장면 · 자료 · 사실 · 세트 노트, 인터뷰 노트 없음, 고친 때 · 크기는 파일 그대로', () => {
    const w = world()
    mkdirSync(join(w.dir, '인터뷰', '한서하'), { recursive: true })
    writeFileSync(join(w.dir, '인터뷰', '한서하', '2026-11-27-장면3.md'), '---\ntype: interview\ncharacter: seoha\nscene: 3\nquestions: [a]\nanswers: [b]\n---\n')
    const one = getSet(w.file, w.roots, 'mock-set', true)
    expect(one.status).toBe(200)
    if (one.status !== 200) return
    const files = one.body.files
    expect(files.length).toBe(29)
    expect(files.some((f) => f.path.startsWith('인터뷰/'))).toBe(false)
    const seoha = files.find((f) => f.kind === 'character' && f.id === 'seoha')!
    expect(seoha.path).toBe(SEOHA)
    expect({ mtimeMs: seoha.mtimeMs, size: seoha.size }).toEqual(baseOf(w, SEOHA))
    expect(JSON.stringify(one.body).includes(w.t)).toBe(false)
  })
})

describe('앞머리 칸만 고치기 (임시 세트 볼트)', () => {
  it('바꾼 칸의 줄만 바뀌고 본문 · 다른 칸 · 칸 순서는 그대로, 응답에 새 고친 때 · 크기', () => {
    const w = world()
    const before = read(w, SEOHA)
    const r = patch(w, { path: SEOHA, base: baseOf(w, SEOHA), fields: { age: '스물', 'look@4': '기름 묻은 손', age_src: ['src-oral'] } })
    expect(r.status).toBe(200)
    if (r.status !== 200) return
    expect(r.body.changed.sort()).toEqual(['age', 'age_src', 'look@4'])
    expect({ mtimeMs: r.body.mtimeMs, size: r.body.size }).toEqual(baseOf(w, SEOHA))
    const after = read(w, SEOHA)
    // 가짜 세트의 가리킴은 [[노트]] 블록 목록 — 바꾼 목록 값의 줄도 다른 칸에 같은 글이 있어 줄 차이로는 안 보인다
    expect(lineDiff(before, after)).toEqual({
      removed: ['age: 열아홉', 'look@4: 손에 등대 기름 냄새가 밴 채로 다님'],
      added: ['age: 스물', 'look@4: 기름 묻은 손'],
    })
    // 새로 고른 자료는 [[노트]] 꼴, 블록 목록은 블록으로
    expect(after.includes('\nage: 스물\nage_src:\n  - "[[섬 노인 이야기]]"\nlook: ')).toBe(true)
    expect(before.includes('\nage: 열아홉\nage_src:\n  - "[[지어냄]]"\nlook: ')).toBe(true)
    expect(before.split('\n').length).toBe(after.split('\n').length)
    expect(parseNote(after).body).toBe(parseNote(before).body)
    // 다시 읽으면 고친 값
    const one = getSet(w.file, w.roots, 'mock-set', true)
    const c = one.status === 200 ? one.body.set.characters.find((x) => x.id === 'seoha')! : null
    expect(c?.age).toEqual({ value: '스물', sources: ['src-oral'] })
    expect(c?.look[1]).toEqual({ since: 4, value: '기름 묻은 손', sources: ['src-oral'] })
    // 임시 파일이 남지 않음
    expect(filesIn(w.dir).some((p) => p.includes('.edit-'))).toBe(false)
  })

  it('모르는 칸 · 따로 선 주석 줄 · 빈 줄은 남는다, 새 칸은 같은 갈래 뒤에', () => {
    const w = world()
    const text = read(w, SEOHA).replace('role: ', '# 작가 메모: 이 줄은 남아야 함\nmy_note: 손으로 단 칸\n\nrole: ')
    writeFileSync(join(w.dir, SEOHA), text)
    const r = patch(w, { path: SEOHA, base: baseOf(w, SEOHA), fields: { 'look@3': '손톱 밑에 소금', 'look@3_src': ['src-made'], fear: null, fear_src: null } })
    expect(r.status).toBe(200)
    const after = read(w, SEOHA)
    expect(after.includes('# 작가 메모: 이 줄은 남아야 함\nmy_note: 손으로 단 칸\n\nrole: ')).toBe(true)
    expect(after.includes('look@4_src:\n  - "[[섬 노인 이야기]]"\nlook@3: 손톱 밑에 소금\nlook@3_src:\n  - "[[지어냄]]"\nvoice:')).toBe(true)
    expect(after.includes('\nfear')).toBe(false)
    const { fm, bad } = parseNote(after)
    expect(bad).toBe(0)
    expect(fm.my_note).toBe('손으로 단 칸')
  })

  it('Obsidian 속성 창 꼴(블록 목록 · 빈 값 key: · 따옴표)도 읽고, 다시 쓸 때 블록 목록은 블록으로 남는다', () => {
    const w = world()
    const obsidian = [
      '---',
      'type: character',
      'id: seoha',
      'name: "한서하"',
      'aliases:',
      '  - 등대집 딸',
      '  - 서하',
      'role:',
      'age: 열아홉',
      'age_src:',
      '  - src-made',
      'look: "바닷바람에 튼 손"',
      'look_src:',
      '  - src-photo',
      'tags:',
      '  - 인물',
      '  - 주인공',
      'habit: 수평선을 본다',
      '---',
      '# 한서하',
      '',
      '본문은 그대로.',
      '',
    ].join('\n')
    writeFileSync(join(w.dir, SEOHA), obsidian)
    const before = buildSet('x', [{ path: SEOHA, text: obsidian }]).set.characters[0]
    expect([before.name, before.aliases, before.role, parseNote(obsidian).fm.age_src, before.look[0].value]).toEqual(['한서하', ['등대집 딸', '서하'], '', ['src-made'], '바닷바람에 튼 손'])
    const r = patch(w, { path: SEOHA, base: baseOf(w, SEOHA), fields: { aliases: ['등대집 딸', '서하', '물때 아이'], age_src: ['src-made', 'src-oral'], role: '등대지기의 딸', look: '튼 손' } })
    expect(r.status).toBe(200)
    const after = read(w, SEOHA)
    expect(after.includes('aliases:\n  - 등대집 딸\n  - 서하\n  - 물때 아이\nrole: 등대지기의 딸\nage: 열아홉\nage_src:\n  - src-made\n  - "[[섬 노인 이야기]]"\nlook: 튼 손\n')).toBe(true)
    expect(after.includes('tags:\n  - 인물\n  - 주인공\nhabit: 수평선을 본다\n---\n# 한서하\n\n본문은 그대로.\n')).toBe(true)
    expect(parseNote(after).fm.tags).toEqual(['인물', '주인공'])
    // 한 줄 목록 [a, b] 꼴은 한 줄로 남는다 (예전 꼴 볼트)
    const w2 = world('id')
    patch(w2, { path: SEOHA, base: baseOf(w2, SEOHA), fields: { mes_example_src: ['src-oral'] } })
    expect(read(w2, SEOHA).includes('\nmes_example_src: [src-oral]\n')).toBe(true)
  })

  it('값이 같은 칸은 줄을 건드리지 않는다 — 다 같으면 파일을 쓰지 않음', () => {
    const w = world()
    const base = baseOf(w, SEOHA)
    const r = patch(w, { path: SEOHA, base, fields: { age: '열아홉', mes_example: ['물 들기 전에 와요.', '창고 아저씨한테 또 적어 달래요?'] } })
    expect(r).toEqual({ status: 200, body: { path: SEOHA, mtimeMs: base.mtimeMs, size: base.size, changed: [] } })
  })

  it('사실의 글 = 본문 첫 문단만 바꾼다 (뒤 문단 · 머리말 그대로), 모두 앎 ↔ 몇몇만 앎', () => {
    const w = world()
    const rel = '사실/장부의 빚.md'
    writeFileSync(join(w.dir, rel), read(w, rel).replace('장부에 서하 아버지의 빚이 석 달 치 쌓였다\n', '# 머리\n장부에 서하 아버지의 빚이 석 달 치 쌓였다\n\n둘째 문단 메모.\n'))
    const r = patch(w, { path: rel, base: baseOf(w, rel), fields: { knowers: null, since: '2' }, text: '장부에 빚이 넉 달 치 쌓였다' })
    expect(r.status).toBe(200)
    const after = read(w, rel)
    expect(after.endsWith('---\n# 머리\n장부에 빚이 넉 달 치 쌓였다\n\n둘째 문단 메모.\n')).toBe(true)
    const f = buildSet('x', notesOf(new Map([[rel, after]]))).set.facts[0]
    expect([f.text, f.scope, f.scope === 'common' && f.since]).toEqual(['장부에 빚이 넉 달 치 쌓였다', 'common', 2])
  })

  it('본문이 글 한 줄뿐인 사실 노트: 그 줄만 바뀌고 끝 줄바꿈이 남는다, 앞머리는 그대로', () => {
    const w = world()
    const rel = '사실/장부의 빚.md'
    const before = read(w, rel)
    expect(patch(w, { path: rel, base: baseOf(w, rel), fields: {}, text: '빚이 넉 달 치' }).status).toBe(200)
    expect(read(w, rel)).toBe(before.replace('장부에 서하 아버지의 빚이 석 달 치 쌓였다\n', '빚이 넉 달 치\n'))
  })

  it('줄 끝 CRLF · BOM이 있는 노트는 그 꼴로 남는다', () => {
    const w = world()
    const rel = '장면/3 창고의 장부.md'
    writeFileSync(join(w.dir, rel), BOM + read(w, rel).split('\n').join(CR + '\n'))
    const r = patch(w, { path: rel, base: baseOf(w, rel), fields: { title: '창고의 장부 (고침)' } })
    expect(r.status).toBe(200)
    const after = read(w, rel)
    expect(after.startsWith(BOM + '---' + CR + '\n')).toBe(true)
    expect(after.includes('title: 창고의 장부 (고침)' + CR + '\n')).toBe(true)
    expect(after.split('\n').every((l, i, xs) => i === xs.length - 1 || l.endsWith(CR))).toBe(true)
  })
})

describe('겹침 규칙 — 다른 곳에서 고쳐졌으면 409, 덮어쓰지 않음', () => {
  it('읽은 뒤 Obsidian에서 고침(크기 · 고친 때가 다름) → 409, 파일은 Obsidian이 쓴 그대로', () => {
    const w = world()
    const base = baseOf(w, SEOHA)
    const theirs = read(w, SEOHA).replace('habit: 말하기 전에 수평선을 한 번 본다', 'habit: Obsidian에서 고침')
    writeFileSync(join(w.dir, SEOHA), theirs)
    expect(patch(w, { path: SEOHA, base, fields: { age: '스물' } })).toEqual({ status: 409, body: { detail: CONFLICT_REASON } })
    expect(read(w, SEOHA)).toBe(theirs)
  })

  it('크기가 같아도 고친 때가 다르면 409', () => {
    const w = world()
    const base = baseOf(w, SEOHA)
    const later = new Date(base.mtimeMs + 5_000)
    utimesSync(join(w.dir, SEOHA), later, later)
    expect(patch(w, { path: SEOHA, base, fields: { age: '스물' } }).status).toBe(409)
    expect(read(w, SEOHA).includes('age: 열아홉')).toBe(true)
  })

  it('저장한 뒤 같은 base로 또 보내면 409 (응답의 새 고친 때 · 크기로는 통과)', () => {
    const w = world()
    const base = baseOf(w, SEOHA)
    const a = patch(w, { path: SEOHA, base, fields: { age: '스물' } })
    expect(a.status).toBe(200)
    expect(patch(w, { path: SEOHA, base, fields: { age: '스물하나' } }).status).toBe(409)
    if (a.status !== 200) return
    expect(patch(w, { path: SEOHA, base: { mtimeMs: a.body.mtimeMs, size: a.body.size }, fields: { age: '스물하나' } }).status).toBe(200)
  })
})

describe('고치기 막이 — 원고 자리 · 볼트 밖 · 링크 · 인터뷰 노트 · 칸 · 개발 사이트', () => {
  it('원고 자리 안의 세트 · 원고 자리를 품은 세트는 403, 쓰지 않음', () => {
    const w = world()
    const inside = join(w.writing, 'sets', 'mock')
    writeSet(inside, buildMockSet())
    w.save([{ name: 'inside', path: inside }])
    const text = read(w, SEOHA, inside)
    expect(patch(w, { path: SEOHA, base: baseOf(w, SEOHA, inside), fields: { age: '스물' } }, { name: 'inside' })).toEqual({ status: 403, body: { detail: REFUSED_REASON } })
    expect(read(w, SEOHA, inside)).toBe(text)
    w.save([{ name: 'mock-set', path: w.dir }])
    const roots = [join(w.dir, '인물')]
    expect(patchSetNote(w.file, roots, 'mock-set', JSON.stringify({ path: SEOHA, base: baseOf(w, SEOHA), fields: { age: '스물' } }), JSON_TYPE, true).status).toBe(403)
  })

  it('볼트 밖 경로 · 점 이름 · 절대 경로 · .md 아님은 400', () => {
    const w = world()
    const base = { mtimeMs: 1, size: 1 }
    for (const path of ['../sets.json', ['..', '..', 'writing', 'a.md'].join('/'), '/etc/hosts.md', '인물/../../x.md', '.obsidian/app.md', '인물/.점.md', '인물\\한서하.md', '세트.json'])
      expect(patch(w, { path, base, fields: { age: '스물' } }).status).toBe(400)
  })

  it('링크 노트 · 링크 폴더(볼트 밖을 가리킴)는 403 — 밖의 파일은 그대로', () => {
    const w = world()
    const outside = join(w.t, 'outside')
    mkdirSync(outside)
    const outNote = join(outside, '밖.md')
    writeFileSync(outNote, '---\ntype: character\nid: out\nage: 1\n---\n')
    symlinkSync(outNote, join(w.dir, '인물', '밖.md'))
    symlinkSync(outside, join(w.dir, '밖 폴더'))
    const base = baseOf(w, '인물/밖.md')
    expect(patch(w, { path: '인물/밖.md', base, fields: { age: '2' } }).status).toBe(403)
    expect(patch(w, { path: '밖 폴더/밖.md', base, fields: { age: '2' } }).status).toBe(403)
    expect(readFileSync(outNote, 'utf8').includes('age: 1')).toBe(true)
  })

  it('인터뷰 노트 · 세트 노트는 고치지 않는다 (403), 없는 노트 404', () => {
    const w = world()
    const rel = '인터뷰/한서하/2026-11-27-장면3.md'
    mkdirSync(join(w.dir, '인터뷰', '한서하'), { recursive: true })
    const iv = '---\ntype: interview\ncharacter: seoha\nscene: 3\nquestions: [a]\nanswers: [b]\n---\n'
    writeFileSync(join(w.dir, rel), iv)
    expect(patch(w, { path: rel, base: baseOf(w, rel), fields: { scene: '4' } })).toEqual({ status: 403, body: { detail: INTERVIEW_REASON } })
    expect(read(w, rel)).toBe(iv)
    expect(patch(w, { path: '세트.md', base: baseOf(w, '세트.md'), fields: { title: 'x' } })).toEqual({ status: 403, body: { detail: NOT_CARD_REASON } })
    expect(patch(w, { path: '인물/없음.md', base: { mtimeMs: 1, size: 1 }, fields: { age: 'x' } }).status).toBe(404)
  })

  it('고칠 수 없는 칸(type · id · order · 다른 갈래의 칸)과 틀린 값은 400, 쓰지 않음', () => {
    const w = world()
    const text = read(w, SEOHA)
    const base = baseOf(w, SEOHA)
    for (const fields of [{ type: 'place' }, { id: 'x' }, { title: 'x' }, { 'bad key': 'x' }, { 'age@': 'x' }, { age: ['목록'] }, { aliases: '한 줄' }, { age: 3 }])
      expect(patch(w, { path: SEOHA, base, fields }).status).toBe(400)
    expect(patch(w, { path: SEOHA, base, fields: { age: 'x' }, text: '사실 아님' }).status).toBe(400)
    expect(patch(w, { path: SEOHA, base, fields: {} }).status).toBe(400)
    expect(patch(w, { raw: '{ 깨짐' } as never, { raw: '{ 깨짐' }).status).toBe(400)
    expect(patch(w, { path: SEOHA, base, fields: { age: 'x' } }, { type: 'text/plain' }).status).toBe(415)
    const scene = '장면/3 창고의 장부.md'
    expect(patch(w, { path: scene, base: baseOf(w, scene), fields: { order: '9' } }).status).toBe(400)
    const fact = '사실/장부의 빚.md'
    expect(patch(w, { path: fact, base: baseOf(w, fact), fields: { since: '영' } }).status).toBe(400)
    expect(patch(w, { path: fact, base: baseOf(w, fact), fields: {}, text: '# 머리말' }).status).toBe(400)
    expect(read(w, SEOHA)).toBe(text)
    expect(() => parseNotePatch({ path: SEOHA, base: { mtimeMs: 'x', size: 1 }, fields: { age: 'x' } })).toThrow(WriteError)
  })

  it('개발 사이트는 기본으로 막힘 (403) — 앞 막이도 PATCH /api/sets/<이름>/notes를 세트 쓰기로 본다', () => {
    const w = world()
    const text = read(w, SEOHA)
    expect(patch(w, { path: SEOHA, base: baseOf(w, SEOHA), fields: { age: '스물' } }, { on: false })).toEqual({ status: 403, body: { detail: SET_WRITE_OFF_REASON } })
    expect(read(w, SEOHA)).toBe(text)
    expect(isSetWrite('PATCH', '/api/sets/mock-set/notes')).toBe(true)
    expect(isSetWrite('patch', '/api/sets/mock-set/notes')).toBe(true)
    expect(isSetWrite('POST', '/api/sets/mock-set/notes')).toBe(false)
    expect(isSetWrite('PATCH', '/api/sets/a/b/notes')).toBe(false)
    expect(isSetWrite('PATCH', '/api/data/sets/x/notes')).toBe(false)
  })

  it('다시 쓴 글이 읽는 쪽에서 다르게 읽히면 쓰지 않는다 (순수: 겹친 칸 하나로 합침)', () => {
    const r = rewriteNote('---\ntype: character\nage: 하나\nage: 둘\n---\n', { age: '셋' })
    expect(r.text).toBe('---\ntype: character\nage: 셋\n---\n')
  })
})

// 가리킴 칸을 다시 쓸 때 적힌 꼴을 지키고, 새로 고른 가리킴은 [[노트]]로
describe('가리킴 칸 — 적힌 꼴을 지키고 새로 고른 것은 [[노트]]', () => {
  const fmLines = (text: string) => text.split('\n---\n')[0]
  const setOf = (w: World) => {
    const one = getSet(w.file, w.roots, 'mock-set', true)
    if (one.status !== 200) throw new Error('읽기 실패')
    return one.body
  }

  // 이 묶음은 예전 꼴 볼트(id · 한 줄 목록)에 여러 꼴을 섞어 넣고 본다
  it('블록 목록(Obsidian 꼴): [[노트]] · [[노트|이름]] · id · 제목 꼴은 글자 그대로, 새로 고른 자료는 "[[노트]]"', () => {
    const w = world('id')
    const kept = ['age_src:', '  - "[[섬마을 생활사]]"', '  - "[[등대 숙소 사진|사진 세 장]]" # 둘째 날', '  - src-made', '  - 목업 구술 · 섬 노인 이야기 요약']
    writeFileSync(join(w.dir, SEOHA), read(w, SEOHA).replace('age_src: [src-made]', kept.join('\n')))
    expect(setOf(w).set.characters.find((c) => c.id === 'seoha')!.age.sources).toEqual(['src-book', 'src-photo', 'src-made', 'src-oral'])
    const r = patch(w, { path: SEOHA, base: baseOf(w, SEOHA), fields: { age_src: ['src-book', 'src-photo', 'src-made', 'src-oral', 'src-field'] } })
    expect(r.status).toBe(200)
    const after = read(w, SEOHA)
    expect(after.includes([...kept, '  - "[[포구 물때표]]"', 'look:'].join('\n'))).toBe(true)
    expect(setOf(w).set.characters.find((c) => c.id === 'seoha')!.age.sources).toEqual(['src-book', 'src-photo', 'src-made', 'src-oral', 'src-field'])
    // 하나를 빼면 그 줄만 빠지고 나머지 줄은 그대로
    const r2 = patch(w, { path: SEOHA, base: baseOf(w, SEOHA), fields: { age_src: ['src-book', 'src-made', 'src-oral', 'src-field'] } })
    expect(r2.status).toBe(200)
    expect(lineDiff(after, read(w, SEOHA))).toEqual({ removed: ['  - "[[등대 숙소 사진|사진 세 장]]" # 둘째 날'], added: [] })
  })

  it('한 줄 목록: 남은 값은 적힌 글자 그대로, 새 값은 큰따옴표 "[[노트]]" — 한 줄 꼴은 그대로', () => {
    const w = world('id')
    writeFileSync(join(w.dir, SEOHA), read(w, SEOHA).replace('look_src: [src-photo]', 'look_src: ["[[등대 숙소 사진]]", 지어냄]'))
    const r = patch(w, { path: SEOHA, base: baseOf(w, SEOHA), fields: { look_src: ['src-photo', 'src-made', 'src-book'] } })
    expect(r.status).toBe(200)
    expect(read(w, SEOHA).includes('\nlook_src: ["[[등대 숙소 사진]]", 지어냄, "[[섬마을 생활사]]"]\n')).toBe(true)
    expect(setOf(w).set.characters.find((c) => c.id === 'seoha')!.look[0].sources).toEqual(['src-photo', 'src-made', 'src-book'])
  })

  it('보낸 값이 적힌 값과 같은 가리킴이면(꼴만 다름) 줄을 건드리지 않는다', () => {
    const w = world('id')
    writeFileSync(join(w.dir, SEOHA), read(w, SEOHA).replace('age_src: [src-made]', 'age_src: ["[[지어냄]]"]'))
    const base = baseOf(w, SEOHA)
    expect(patch(w, { path: SEOHA, base, fields: { age_src: ['src-made'] } })).toEqual({ status: 200, body: { path: SEOHA, mtimeMs: base.mtimeMs, size: base.size, changed: [] } })
  })

  it('아는 사람(knowers) — 장면이 붙은 꼴: 적힌 인물 쪽 꼴 + @장면, 새로 고른 인물은 "[[노트]]@장면"', () => {
    const w = world('id')
    const rel = '사실/장부의 빚.md'
    writeFileSync(join(w.dir, rel), read(w, rel).replace('knowers: [jinmok@1, seoha@3]', 'knowers:\n  - "[[오진목]]@1"\n  - "[[한서하|서하]]@3"\n  - 류하람'))
    const f0 = setOf(w).set.facts.find((f) => f.id === 'f-debt')!
    expect(f0.scope === 'private' && f0.knowers).toEqual([
      { who: 'jinmok', since: 1 },
      { who: 'seoha', since: 3 },
      { who: 'haram', since: 1 },
    ])
    const r = patch(w, { path: rel, base: baseOf(w, rel), fields: { knowers: ['jinmok@1', 'seoha@4', 'haram@1', 'mun@2'] } })
    expect(r.status).toBe(200)
    expect(fmLines(read(w, rel)).includes('knowers:\n  - "[[오진목]]@1"\n  - "[[한서하|서하]]@4"\n  - 류하람\n  - "[[문 노인]]@2"\nsrc:')).toBe(true)
    const f = setOf(w).set.facts.find((x) => x.id === 'f-debt')!
    expect(f.scope === 'private' && f.knowers).toEqual([
      { who: 'jinmok', since: 1 },
      { who: 'seoha', since: 4 },
      { who: 'haram', since: 1 },
      { who: 'mun', since: 2 },
    ])
    expect(setOf(w).warnings.some((x) => x.path === rel)).toBe(false)
    // id@장면 꼴로 적힌 노트는 id 꼴 그대로 (장면만 바뀜)
    const w2 = world('id')
    const r2 = patch(w2, { path: rel, base: baseOf(w2, rel), fields: { knowers: ['seoha@3', 'jinmok@2'] } })
    expect(r2.status).toBe(200)
    expect(read(w2, rel).includes('\nknowers: [seoha@3, jinmok@2]\n')).toBe(true)
  })

  it('모르는 가리킴은 빠지지 않고 원래 글자 그대로 그 자리에 남는다 — 응답 warnings에 한 줄', () => {
    const w = world('id')
    const rel = '사실/장부의 빚.md'
    writeFileSync(join(w.dir, rel), read(w, rel).replace('src: [src-book, src-made]', 'src: [src-book, 옛 문서, src-made]').replace('about: [seoha, storehouse]', 'about: [seoha, "[[없는 노트]]", storehouse]'))
    const r = patch(w, { path: rel, base: baseOf(w, rel), fields: { src: ['src-book', 'src-oral'], about: ['storehouse', 'jinmok'] } })
    expect(r.status).toBe(200)
    if (r.status !== 200) return
    const after = read(w, rel)
    expect(after.includes('\nsrc: [src-book, 옛 문서, "[[섬 노인 이야기]]"]\n')).toBe(true)
    expect(after.includes('\nabout: ["[[없는 노트]]", storehouse, "[[오진목]]"]\n')).toBe(true)
    expect((r.body.warnings ?? []).map((x) => [x.path, x.reason.includes('옛 문서') || x.reason.includes('없는 노트')])).toEqual([
      [rel, true],
      [rel, true],
    ])
    // 화면이 모르는 가리킴을 그대로 보내도 겹치지 않는다
    const r2 = patch(w, { path: rel, base: baseOf(w, rel), fields: { src: ['src-book', '옛 문서'] } })
    expect(r2.status).toBe(200)
    expect(read(w, rel).includes('\nsrc: [src-book, 옛 문서]\n')).toBe(true)
  })

  it('장면: place · present도 같은 규칙 (한 줄 칸 place는 "[[노트]]"), 같은 파일 이름이 볼트에 둘이면 [[폴더/노트]]', () => {
    const w = world('id')
    const rel = '장면/3 창고의 장부.md'
    writeFileSync(join(w.dir, rel), read(w, rel).replace('present: [jinmok, seoha]', 'present:\n  - "[[오진목]]"\n  - 한서하'))
    const r = patch(w, { path: rel, base: baseOf(w, rel), fields: { place: 'storehouse', present: ['jinmok', 'seoha', 'mun'] } })
    expect(r.status === 200 && r.body.changed).toEqual(['present'])
    expect(read(w, rel).includes('place: storehouse\npresent:\n  - "[[오진목]]"\n  - 한서하\n  - "[[문 노인]]"\n---')).toBe(true)
    // 같은 파일 이름의 자유 노트가 있으면 Obsidian처럼 경로를 붙인다
    mkdirSync(join(w.dir, '메모'))
    writeFileSync(join(w.dir, '메모', '등대 언덕.md'), '# 답사 메모\n')
    const r2 = patch(w, { path: rel, base: baseOf(w, rel), fields: { place: 'lighthouse' } })
    expect(r2.status).toBe(200)
    expect(read(w, rel).includes('\nplace: "[[장소/등대 언덕]]"\n')).toBe(true)
    expect(setOf(w).set.scenes.find((s) => s.order === 3)!.place).toBe('lighthouse')
  })

  it('순수: refs 없이 부르면 받은 글 그대로 (가리킴 풀기는 patchNote가 세트 볼트에서)', () => {
    const r = rewriteNote('---\ntype: fact\nsrc: ["[[지어냄]]"]\n---\n글\n', { src: ['src-made'] })
    expect(r.text).toBe('---\ntype: fact\nsrc: [src-made]\n---\n글\n')
  })
})
