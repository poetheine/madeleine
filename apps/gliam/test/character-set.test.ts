// 인물 세트 시험 (이슈 #85 걸음 1, docs/plan/plan-character-set.md 8절): 시점 거르기 · 볼트 읽기 · 원고 자리 막기 · 볼트 밖 · 링크 막기 ·
// 응답에 절대 경로 0 · 가짜 세트 스크립트의 안전 규칙. 돌리는 길: packages/ligand/node_modules/.bin/vitest run --globals --root apps/gliam/test.
// 세트 글은 모두 지어낸 것 (fixtures/mock-set.mjs의 "모래톱섬"). 쓰는 시험은 임시 폴더에서만 — 진짜 원고 폴더 · ~/.gliam은 건드리지 않는다
// 이 파일 = Gliam 화면 코드(apps/gliam/src)를 부르는 줄 (docs/plan/plan-gliam-app.md 7절 10). API 쪽 줄은 character-set-api.test.ts
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildMockSet, MARKER, parseArgs, RefuseError, writeSet, yamlScalar } from './fixtures/mock-set.mjs'
import { getSet, listSets, MANUSCRIPT_ROOTS, readSetList } from '../api/sets'
import { guardOf, readSetFolder, REFUSED_REASON } from '../api/sets/folder'
import { buildSet, parseNote } from '../api/sets/read'
import { USER_FOLDER } from '../../../packages/db/src/user-folder'
import { groundedCount, knowledgeAt, knownCount, learnedAt, relationsAt, sheetRows, valueAt, type CharacterSet } from '../src/entities/character-set'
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

describe('시점 거르기 (knowledgeAt) — 가짜 세트의 사실 줄대로', () => {
  const set = mockSet()
  const counts = (who: string) => set.scenes.map((s) => knownCount(knowledgeAt(set, who, s.order)))

  it('서하가 아는 것: 장면 1 → 4, 장면 3 → 5 (장부의 빚), 장면 4 → 7 (꺼진 등대 · 매립 측량)', () => {
    expect(counts('seoha')).toEqual([4, 4, 5, 7, 7])
    expect(knowledgeAt(set, 'seoha', 1).othersOnly.length).toBe(3) // 매립 측량(하람) · 옛 우물(문 노인) · 장부의 빚(진목)
  })

  it('네 인물의 장면마다 아는 것 수', () => {
    expect(counts('jinmok')).toEqual([4, 4, 5, 6, 6])
    expect(counts('haram')).toEqual([4, 6, 6, 7, 7])
    expect(counts('mun')).toEqual([4, 6, 7, 8, 8])
  })

  it('"이번에 앎" — 서하는 장면 3에서 장부의 빚을 처음 안다, 장면 4에서는 이미 앎', () => {
    const debt = set.facts.find((f) => f.id === 'f-debt')!
    expect(learnedAt(debt, 'seoha', 3)).toBe(true)
    expect(learnedAt(debt, 'seoha', 4)).toBe(false)
    expect(learnedAt(debt, 'jinmok', 3)).toBe(false)
  })

  it('장면부터 바뀌는 값 · 관계', () => {
    const seoha = set.characters.find((c) => c.id === 'seoha')!
    expect(valueAt(seoha.goal, 3)?.value).toBe('다음 연락선을 타고 뭍으로 나간다')
    expect(valueAt(seoha.goal, 4)?.value).toBe('섬에 남아 등대를 잇는다')
    expect(relationsAt(set, 'seoha', 3).find((r) => r.to === 'jinmok')?.now.value).toBe('아버지 빚을 쥔 사람')
    expect(relationsAt(set, 'haram', 1).map((r) => r.to)).toEqual(['seoha']) // 문 노인과의 관계는 장면 2부터
  })

  it('인물 시트: 칸마다 출처, 자료에 기댄 칸 수', () => {
    const seoha = set.characters.find((c) => c.id === 'seoha')!
    const rows = sheetRows(seoha)
    expect(rows.length).toBe(9)
    expect(rows.every((r) => r.sources.length > 0)).toBe(true)
    expect(groundedCount(set, rows)).toBe(4) // 생김새 둘(사진 · 구술) · 말투(구술) · 예문(구술 + 지어냄)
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
  it('목록 파일의 세트를 읽어 제목 · 개수, 세트 하나는 카드와 사실 줄 (모델 없이)', () => {
    const w = world()
    const list = listSets(w.file, w.roots)
    expect(list).toEqual({ from: 'file', dropped: 0, sets: [{ name: 'mock-set', status: 'ready', reason: '', title: '모래톱섬 (목업 세트)', books: [], counts: { characters: 4, places: 4, scenes: 5, facts: 10, sources: 5 } }] })
    const one = getSet(w.file, w.roots, 'mock-set')
    expect(one.status).toBe(200)
    if (one.status !== 200) return
    expect(one.body.notes).toBe(29)
    expect(one.body.warnings).toEqual([])
    expect(knownCount(knowledgeAt(one.body.set as CharacterSet, 'seoha', 4))).toBe(7)
  })
})
