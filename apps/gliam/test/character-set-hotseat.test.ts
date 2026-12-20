// 인물 세트 걸음 2 시험 (이슈 #85, docs/plan/plan-character-set.md 6절 · 8절): 핫시팅 인터뷰 노트 쓰기 · 읽기 · 관계도 계산 · 질문 목록.
// 돌리는 길은 related.test.ts와 같다 (packages/ligand/node_modules/.bin/vitest run --globals --root apps/gliam/test).
// 쓰는 시험은 모두 임시 세트 볼트(mkdtemp)에서만 — 진짜 원고 폴더 · ~/.gliam은 건드리지 않는다. 글은 지어낸 것 (fixtures/mock-set.mjs의 "모래톱섬")
// 이 파일 = Gliam 화면 코드(apps/gliam/src)를 부르는 줄 (docs/plan/plan-gliam-app.md 7절 10). API 쪽 줄은 character-set-hotseat-api.test.ts
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildMockSet, writeSet } from './fixtures/mock-set.mjs'
import { setWriteDenyReason, setWriteOnOf, SET_WRITE_OFF_REASON } from '../api/switch'
import { getSet, isSetWrite, postInterview } from '../api/sets'
import { REFUSED_REASON } from '../api/sets/folder'
import { cleanText, interviewNote, MAX_ANSWER, MAX_REQUEST_BYTES, parseInterviewRequest, safeSegment, WriteError } from '../api/sets/interview'
import { buildSet, parseNote } from '../api/sets/read'
import {
  BASE_QUESTIONS,
  circleLayout,
  edgePath,
  feedOf,
  interviewsOf,
  knowledgeAt,
  knownCount,
  mergeInterviews,
  questionList,
  relationEdgesAt,
  type CharacterSet,
  type Interview,
} from '../src/entities/character-set'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (v: unknown) => { toBe: (x: unknown) => void; toEqual: (x: unknown) => void; toThrow: (x?: unknown) => void; toBeGreaterThan: (x: number) => void }
declare const afterEach: (fn: () => void) => void

type Files = Map<string, string>
const notesOf = (files: Files) => [...files].filter(([k]) => k.endsWith('.md') && !k.startsWith('.')).map(([path, text]) => ({ path, text }))
const mockSet = (): CharacterSet => buildSet('mock-set', notesOf(buildMockSet())).set as CharacterSet

const temps: string[] = []
const temp = () => {
  const d = realpathSync(mkdtempSync(join(tmpdir(), 'gliam-set-w-')))
  temps.push(d)
  return d
}
afterEach(() => {
  for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true })
})

// 임시 자리: <t>/writing = 원고 자리(빈 폴더), <t>/sets/mock = 가짜 세트, <t>/sets.json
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

const NOW = new Date(2026, 10, 27, 10, 0, 0) // 지역 날짜 2026-11-27
const JSON_TYPE = 'application/json'
const ask = { character: 'seoha', scene: 3, entries: [{ question: '왜 지금 여기에 있나?', answer: '아버지 담배 사러요.\n핑계고, 장부를 보고 싶었어요.' }, { question: '숨긴 것은?', answer: '' }] }
const post = (w: ReturnType<typeof world>, body: unknown = ask, opts: { name?: string; on?: boolean; type?: string; raw?: string } = {}) =>
  postInterview(w.file, w.roots, opts.name ?? 'mock-set', opts.raw ?? JSON.stringify(body), opts.type ?? JSON_TYPE, opts.on ?? true, NOW)
// 볼트 안의 모든 파일 (상대 경로, 점 이름 포함)
const filesIn = (dir: string, rel = ''): string[] =>
  readdirSync(join(dir, rel), { withFileTypes: true }).flatMap((e) => {
    const p = rel ? `${rel}/${e.name}` : e.name
    return e.isDirectory() && !e.isSymbolicLink() ? filesIn(dir, p) : [p]
  })

describe('핫시팅 화면의 순수 함수', () => {
  const set = mockSet()

  it('질문 목록: 세트 노트에 질문이 없으면 기본 다섯 + 더한 질문, 같은 글은 한 번', () => {
    const a = questionList(set, [])
    expect(a.fromSet).toBe(false)
    expect(a.questions.map((q) => q.id)).toEqual(BASE_QUESTIONS.map((q) => q.id))
    const b = questionList(set, ['등대는 왜 꺼졌나?', '등대는 왜 꺼졌나?', '  ', BASE_QUESTIONS[0].text])
    expect(b.questions.length).toBe(6)
    expect(b.questions[5]).toEqual({ id: 'q-add-1', text: '등대는 왜 꺼졌나?' })
    const own = questionList({ ...set, questions: [{ id: 'q-set-1', text: '세트 질문' }] }, ['더함'])
    expect(own.fromSet).toBe(true)
    expect(own.questions.map((q) => q.text)).toEqual(['세트 질문', '더함'])
  })

  it('줄 사실 · 주지 않는 사실 수 = 사실 줄대로 (서하 장면 3: 아는 것 5 · 모르는 것)', () => {
    const f = feedOf(set, 'seoha', 3)
    expect(f.known).toBe(5)
    expect(f.known).toBe(knownCount(knowledgeAt(set, 'seoha', 3)))
    expect(f.hidden).toBe(knowledgeAt(set, 'seoha', 3).othersOnly.length)
    expect(f.later).toBe(2)
    expect(f.goal).toBe('다음 연락선을 타고 뭍으로 나간다')
    expect(feedOf(set, 'seoha', 4).known).toBe(7)
  })

  it('지난 인터뷰: 인물로 거르고, 방금 저장한 것과 다시 읽은 것은 노트 경로로 한 번만', () => {
    const iv = (note: string, date: string, character = 'seoha'): Interview => ({ id: note, note, date, character, at: 1, entries: [] })
    const read = [iv('a.md', '2026-11-02'), iv('b.md', '2026-11-01', 'jinmok')]
    const merged = mergeInterviews(read, [iv('c.md', '2026-11-03'), iv('a.md', '2026-11-02')])
    expect(merged.map((x) => x.note)).toEqual(['c.md', 'a.md', 'b.md'])
    expect(interviewsOf({ ...set, interviews: merged }, 'seoha').map((x) => x.note)).toEqual(['c.md', 'a.md'])
  })
})

describe('관계도 — rel.<인물>[@장면]을 장면 시점으로', () => {
  const set = mockSet()

  it('장면마다 관계 줄 수와 "이번에 바뀜" (장면 1의 첫 값은 바뀜이 아님)', () => {
    const at = (o: number) => relationEdgesAt(set, o)
    expect(set.scenes.map((s) => at(s.order).length)).toEqual([8, 9, 9, 9, 9])
    expect(set.scenes.map((s) => at(s.order).filter((e) => e.changed).length)).toEqual([0, 2, 2, 1, 0])
    const s2 = at(2).filter((e) => e.changed)
    expect(s2.map((e) => [e.from, e.to, e.before])).toEqual([
      ['haram', 'mun', null], // 처음 생김
      ['mun', 'haram', '낯선 사람'],
    ])
    const s3 = at(3).find((e) => e.from === 'seoha' && e.to === 'jinmok')!
    expect([s3.label, s3.changed, s3.before, s3.since]).toEqual(['아버지 빚을 쥔 사람', true, '외상 장부 주인, 어릴 때부터 아는 아저씨', 3])
    const s4 = at(4).find((e) => e.from === 'seoha' && e.to === 'jinmok')!
    expect([s4.label, s4.changed]).toEqual(['아버지 빚을 쥔 사람', false])
  })

  it('그림 좌표: 원 위에 고르게 · 서로 보는 두 줄은 반대쪽으로 휜다', () => {
    const pos = circleLayout(['a', 'b', 'c', 'd'], 100, 100, 50)
    expect(pos.get('a')).toEqual({ x: 100, y: 50 })
    expect(pos.get('b')).toEqual({ x: 150, y: 100 })
    expect(pos.get('c')).toEqual({ x: 100, y: 150 })
    const ab = edgePath({ x: 0, y: 0 }, { x: 100, y: 0 }, 10)
    const ba = edgePath({ x: 100, y: 0 }, { x: 0, y: 0 }, 10)
    expect(ab.mid.y > 0 && ba.mid.y < 0).toBe(true)
    expect(ab.d.startsWith('M ')).toBe(true)
  })
})
