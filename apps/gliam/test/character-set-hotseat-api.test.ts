// 인물 세트 걸음 2 시험 (이슈 #85, docs/plan/plan-character-set.md 6절 · 8절): 핫시팅 인터뷰 노트 쓰기 · 읽기 · 관계도 계산 · 질문 목록.
// 돌리는 길은 related.test.ts와 같다 (packages/ligand/node_modules/.bin/vitest run --globals --root apps/gliam/test).
// 쓰는 시험은 모두 임시 세트 볼트(mkdtemp)에서만 — 진짜 원고 폴더 · ~/.gliam은 건드리지 않는다. 글은 지어낸 것 (fixtures/mock-set.mjs의 "모래톱섬")
// 이 파일 = 작가 API(apps/gliam/api)를 부르는 줄. 이슈 #156 걸음 6에서 apps/core/test/character-set-hotseat.test.ts를 옮겼다. 화면 쪽 줄은 character-set-hotseat.test.ts (docs/plan/plan-gliam-app.md 7절 10)
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildMockSet, writeSet } from './fixtures/mock-set.mjs'
import { setWriteDenyReason, setWriteOnOf, SET_WRITE_OFF_REASON } from '../api/switch'
import { getSet, isSetWrite, postInterview } from '../api/sets'
import { REFUSED_REASON } from '../api/sets/folder'
import { cleanText, interviewNote, MAX_ANSWER, MAX_REQUEST_BYTES, parseInterviewRequest, safeSegment, WriteError } from '../api/sets/interview'
import { buildSet, parseNote } from '../api/sets/read'
import type { CharacterSet } from '../api/sets/types'

// 사이트의 이름 — core-api가 판정해 묶음을 열 때 내려 주는 값의 꼴 (@madeleine/gate PartSite)
const SITES = { author: { id: 'author', pressed: () => null }, team: { id: 'team', pressed: () => null } } as const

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
describe('인터뷰 노트 쓰기 — 새 노트 하나 (임시 세트 볼트)', () => {
  it('대답이 있는 줄만 새 노트로: 인터뷰/<인물 노트>/<날짜>-장면<순서>.md, 앞머리는 인물 · 장면 · 날짜 · 질문 · 대답', () => {
    const w = world()
    const before = filesIn(w.dir).sort()
    const r = post(w)
    expect(r.status).toBe(201)
    if (r.status !== 201) return
    expect(r.body.note).toBe('인터뷰/한서하/2026-11-27-장면3.md')
    expect(r.body.interview).toEqual({
      id: '인터뷰/한서하/2026-11-27-장면3',
      character: 'seoha',
      at: 3,
      date: '2026-11-27',
      note: '인터뷰/한서하/2026-11-27-장면3.md',
      entries: [{ question: '왜 지금 여기에 있나?', answer: '아버지 담배 사러요.\n핑계고, 장부를 보고 싶었어요.' }],
    })
    // 새로 생긴 것은 그 노트 하나뿐 (임시 파일 · 다른 노트 0)
    expect(filesIn(w.dir).sort()).toEqual([...before, '인터뷰/한서하/2026-11-27-장면3.md'].sort())
    const text = readFileSync(join(w.dir, '인터뷰', '한서하', '2026-11-27-장면3.md'), 'utf8')
    const { fm, body, bad } = parseNote(text)
    expect(bad).toBe(0)
    expect(fm).toEqual({
      type: 'interview',
      character: '[[한서하]]',
      scene: '3',
      date: '2026-11-27',
      questions: ['왜 지금 여기에 있나?'],
      answers: ['아버지 담배 사러요.\n핑계고, 장부를 보고 싶었어요.'],
    })
    expect(body.includes('## Q. 왜 지금 여기에 있나?')).toBe(true)
    expect(body.includes('> 핑계고, 장부를 보고 싶었어요.')).toBe(true)
  })

  it('다시 읽으면 "지난 인터뷰"로 실린다 (걸음 1 읽기 그대로)', () => {
    const w = world()
    post(w)
    const one = getSet(w.file, w.roots, 'mock-set', true)
    expect(one.status).toBe(200)
    if (one.status !== 200) return
    expect(one.body.warnings).toEqual([])
    expect(one.body.notes).toBe(30)
    expect(one.body.set.interviews.length).toBe(1)
    expect(one.body.set.interviews[0].entries[0].answer).toBe('아버지 담배 사러요.\n핑계고, 장부를 보고 싶었어요.')
    expect(one.body.write).toEqual({ enabled: true, reason: '' })
    // 인터뷰 노트는 다른 카드 수를 바꾸지 않는다
    expect([one.body.set.characters.length, one.body.set.facts.length, one.body.set.relations.length]).toEqual([4, 10, 9])
  })

  it('이름이 겹치면 번호 (-2 · -3), 앞 노트는 그대로 — 덮어쓰기 0', () => {
    const w = world()
    const a = post(w)
    const first = readFileSync(join(w.dir, '인터뷰', '한서하', '2026-11-27-장면3.md'), 'utf8')
    const b = post(w, { ...ask, entries: [{ question: '두 번째', answer: '둘' }] })
    const c = post(w, { ...ask, entries: [{ question: '세 번째', answer: '셋' }] })
    expect([a.status, b.status, c.status]).toEqual([201, 201, 201])
    expect(b.status === 201 && b.body.note).toBe('인터뷰/한서하/2026-11-27-장면3-2.md')
    expect(c.status === 201 && c.body.note).toBe('인터뷰/한서하/2026-11-27-장면3-3.md')
    expect(readFileSync(join(w.dir, '인터뷰', '한서하', '2026-11-27-장면3.md'), 'utf8')).toBe(first)
    expect(readdirSync(join(w.dir, '인터뷰', '한서하')).sort()).toEqual(['2026-11-27-장면3-2.md', '2026-11-27-장면3-3.md', '2026-11-27-장면3.md'])
  })

  it('작가가 손으로 만든 같은 이름 노트가 있어도 고치지 않고 다음 번호로', () => {
    const w = world()
    mkdirSync(join(w.dir, '인터뷰', '한서하'), { recursive: true })
    writeFileSync(join(w.dir, '인터뷰', '한서하', '2026-11-27-장면3.md'), '내 메모 — 지우면 안 됨')
    const r = post(w)
    expect(r.status === 201 && r.body.note).toBe('인터뷰/한서하/2026-11-27-장면3-2.md')
    expect(readFileSync(join(w.dir, '인터뷰', '한서하', '2026-11-27-장면3.md'), 'utf8')).toBe('내 메모 — 지우면 안 됨')
  })

  it('응답에 절대 경로 0', () => {
    const w = world()
    const text = JSON.stringify([post(w).body, getSet(w.file, w.roots, 'mock-set', true).body])
    for (const needle of [w.t, homedir(), tmpdir(), w.writing, '/Users/', '/var/', '/private/']) expect(text.includes(needle)).toBe(false)
  })
})

describe('인터뷰 mentions 칸 — 대답 속 [[…]]를 모은다', () => {
  const linked = {
    character: 'haram',
    scene: 1,
    entries: [
      { question: '[[오진목]]을 아나?', answer: '[[오진목]]과 있다.\n[[포구 장터|장터]]에서 봤다.' },
      { question: '누구에게 들었나?', answer: '[[오진목#말투]]한테, 그리고 [[섬마을 생활사]]에서. [[없는 노트]]도.' },
      { question: '더?', answer: '[[오진목]] 말고는 [[오진목|창고 아저씨]]뿐.' },
    ],
  }
  const noteText = (w: ReturnType<typeof world>, note: string) => readFileSync(join(w.dir, ...note.split('/')), 'utf8')

  it('저장: mentions = 겹침 없이 처음 나온 차례 ([[노트|이름]] · [[노트#머리]]는 [[노트]]), 칸 차례는 type · character · scene · date · mentions · questions · answers', () => {
    const w = world()
    const r = post(w, linked)
    expect(r.status).toBe(201)
    if (r.status !== 201) return
    const text = noteText(w, r.body.note)
    const { fm, bad } = parseNote(text)
    expect(bad).toBe(0)
    expect(Object.keys(fm)).toEqual(['type', 'character', 'scene', 'date', 'mentions', 'questions', 'answers'])
    expect(fm.mentions).toEqual(['[[오진목]]', '[[포구 장터]]', '[[섬마을 생활사]]', '[[없는 노트]]'])
    // 블록 목록 · 값마다 큰따옴표 "[[노트]]" 하나
    expect(text.includes('date: 2026-11-27\nmentions:\n  - "[[오진목]]"\n  - "[[포구 장터]]"\n  - "[[섬마을 생활사]]"\n  - "[[없는 노트]]"\nquestions:\n')).toBe(true)
  })

  it('저장: answers는 링크 표시를 벗긴 글, 본문 > 대답 줄은 쓴 그대로, 질문은 손대지 않음', () => {
    const w = world()
    const r = post(w, linked)
    if (r.status !== 201) throw new Error(String(r.status))
    const { fm, body } = parseNote(noteText(w, r.body.note))
    expect(fm.answers).toEqual(['오진목과 있다.\n장터에서 봤다.', '오진목한테, 그리고 섬마을 생활사에서. 없는 노트도.', '오진목 말고는 창고 아저씨뿐.'])
    expect(fm.questions).toEqual(['[[오진목]]을 아나?', '누구에게 들었나?', '더?'])
    expect(body.includes('> [[오진목]]과 있다.\n> [[포구 장터|장터]]에서 봤다.')).toBe(true)
    expect(body.includes('> [[오진목#말투]]한테, 그리고 [[섬마을 생활사]]에서. [[없는 노트]]도.')).toBe(true)
    expect(body.includes('## Q. [[오진목]]을 아나?')).toBe(true)
  })

  it('저장 응답과 다시 읽은 것이 같다: 대답은 벗긴 글, mentions는 인물 · 장소 · 자료로 풀고 못 풀면 글자만', () => {
    const w = world()
    const r = post(w, linked)
    if (r.status !== 201) throw new Error(String(r.status))
    expect(r.body.interview.mentions).toEqual([
      { text: '오진목', kind: 'character', id: 'jinmok' },
      { text: '포구 장터', kind: 'place', id: 'market' },
      { text: '섬마을 생활사', kind: 'source', id: 'src-book' },
      { text: '없는 노트' },
    ])
    const one = getSet(w.file, w.roots, 'mock-set', true)
    if (one.status !== 200) throw new Error(String(one.status))
    expect(one.body.warnings).toEqual([])
    expect(one.body.set.interviews).toEqual([r.body.interview])
  })

  it('링크 없는 대답이면 mentions 칸을 쓰지 않고 응답에도 싣지 않는다', () => {
    const w = world()
    const r = post(w)
    if (r.status !== 201) throw new Error(String(r.status))
    const text = noteText(w, r.body.note)
    expect(text.includes('mentions')).toBe(false)
    expect('mentions' in r.body.interview).toBe(false)
  })

  it('읽기: 손으로 적은 mentions (한 줄 목록 · 이름 꼴 · [[폴더/노트]] · [[노트|이름]])도 풀고, 못 푼 값은 알림 없이 글자만', () => {
    const notes = notesOf(buildMockSet())
    const iv = '---\ntype: interview\ncharacter: "[[류하람]]"\nscene: 1\ndate: 2026-11-27\nmentions: ["[[인물/한서하]]", 창고 아저씨, "[[등대 언덕|언덕]]", 유령]\nquestions: [a]\nanswers: [b]\n---\n'
    const { set, warnings } = buildSet('mock-set', [...notes, { path: '인터뷰/류하람/2026-11-27-장면1.md', text: iv }])
    expect(warnings).toEqual([])
    expect(set.interviews[0].mentions).toEqual([
      { text: '인물/한서하', kind: 'character', id: 'seoha' },
      { text: '창고 아저씨', kind: 'character', id: 'jinmok' },
      { text: '등대 언덕', kind: 'place', id: 'lighthouse' },
      { text: '유령' },
    ])
  })
})

describe('쓰기 막이 — 원고 자리 · 볼트 밖 · 링크 · 점 이름 · 개발 사이트', () => {
  it('원고 자리 안의 세트 · 원고 자리를 품은 세트는 403 (걸음 1과 같은 까닭), 아무것도 쓰지 않음', () => {
    const w = world()
    const inside = join(w.writing, 'sets', 'mock')
    writeSet(inside, buildMockSet())
    writeSet(join(w.t, 'outer'), buildMockSet())
    mkdirSync(join(w.t, 'outer', 'writing-root'))
    w.save([
      { name: 'inside', path: inside },
      { name: 'outer', path: join(w.t, 'outer') },
    ])
    const before = filesIn(w.writing).sort()
    expect(post(w, ask, { name: 'inside' })).toEqual({ status: 403, body: { detail: REFUSED_REASON } })
    expect(filesIn(w.writing).sort()).toEqual(before)
    expect(existsSync(join(inside, '인터뷰'))).toBe(false)
    // 원고 자리를 품은 폴더
    const roots = [join(w.t, 'outer', 'writing-root')]
    expect(postInterview(w.file, roots, 'outer', JSON.stringify(ask), JSON_TYPE, true, NOW)).toEqual({ status: 403, body: { detail: REFUSED_REASON } })
    expect(existsSync(join(w.t, 'outer', '인터뷰'))).toBe(false)
  })

  it('원고 자리를 가리키는 링크 세트도 403 (실제 경로로 다시 봄)', () => {
    const w = world()
    writeSet(join(w.writing, 'notes'), buildMockSet())
    symlinkSync(join(w.writing, 'notes'), join(w.t, 'sneaky'))
    w.save([{ name: 'sneaky', path: join(w.t, 'sneaky') }])
    expect(post(w, ask, { name: 'sneaky' }).status).toBe(403)
    expect(existsSync(join(w.writing, 'notes', '인터뷰'))).toBe(false)
  })

  it('볼트 안의 "인터뷰" 폴더가 밖을 가리키는 링크면 403 — 볼트 밖에 쓰지 않음', () => {
    const w = world()
    const outside = join(w.t, 'outside')
    mkdirSync(outside)
    symlinkSync(outside, join(w.dir, '인터뷰'))
    const r = post(w)
    expect(r.status).toBe(403)
    expect(readdirSync(outside)).toEqual([])
  })

  it('인물 폴더가 링크(원고 자리를 가리킴)여도 403 — 원고 자리 쓰기 0', () => {
    const w = world()
    mkdirSync(join(w.dir, '인터뷰'))
    symlinkSync(w.writing, join(w.dir, '인터뷰', '한서하'))
    expect(post(w).status).toBe(403)
    expect(readdirSync(w.writing)).toEqual([])
  })

  it('인물 폴더 자리에 파일이 있으면 403', () => {
    const w = world()
    mkdirSync(join(w.dir, '인터뷰'))
    writeFileSync(join(w.dir, '인터뷰', '한서하'), 'x')
    expect(post(w).status).toBe(403)
    expect(readFileSync(join(w.dir, '인터뷰', '한서하'), 'utf8')).toBe('x')
  })

  it('이름 조각: 점 이름 · .. · 경로 문자를 지운다 (요청에서 경로를 받지 않음)', () => {
    expect(safeSegment('..')).toBe('')
    expect(safeSegment('.')).toBe('')
    expect(safeSegment('.obsidian')).toBe('obsidian')
    expect(safeSegment('../../etc')).toBe('etc')
    expect(safeSegment('a/b\\c:d')).toBe('a b c d')
    expect(safeSegment('[[노트]]#머리')).toBe('노트 머리')
    expect(safeSegment('끝 점...')).toBe('끝 점')
    expect(safeSegment('가'.repeat(80)).length).toBe(60)
    expect(cleanText('a\u0000b\r\nc\u2028d')).toBe('ab\nc\nd')
  })

  it('세트 이름이 틀리면 400 · 목록에 없으면 404 · 없는 인물 · 장면은 404 — 모두 쓰지 않음', () => {
    const w = world()
    const before = filesIn(w.dir).sort()
    expect(post(w, ask, { name: '../mock' }).status).toBe(400)
    expect(post(w, ask, { name: '.mock' }).status).toBe(400)
    expect(post(w, ask, { name: 'other' }).status).toBe(404)
    expect(post(w, { ...ask, character: '../seoha' }).status).toBe(404)
    expect(post(w, { ...ask, scene: 9 }).status).toBe(404)
    expect(filesIn(w.dir).sort()).toEqual(before)
  })

  it('본문 검사: JSON 아님 400 · Content-Type이 JSON이 아니면 415 · 쓴 대답 없음 400 · 크기 상한 413', () => {
    const w = world()
    const before = filesIn(w.dir).sort()
    expect(post(w, ask, { raw: '{ 깨짐' }).status).toBe(400)
    expect(post(w, ask, { type: 'text/plain' }).status).toBe(415)
    expect(post(w, { ...ask, entries: [{ question: 'q', answer: '   ' }] }).status).toBe(400)
    expect(post(w, { ...ask, scene: 0 }).status).toBe(400)
    expect(post(w, { ...ask, entries: [{ question: '', answer: '대답만' }] }).status).toBe(400)
    expect(post(w, { ...ask, entries: [{ question: 'q', answer: '가'.repeat(MAX_ANSWER + 1) }] }).status).toBe(413)
    expect(post(w, ask, { raw: JSON.stringify({ ...ask, pad: 'x'.repeat(MAX_REQUEST_BYTES) }) }).status).toBe(413)
    expect(filesIn(w.dir).sort()).toEqual(before)
    expect(() => parseInterviewRequest([])).toThrow(WriteError)
  })

  it('개발 사이트는 기본으로 막힘 — MADELEINE_SET_WRITE가 정확히 on일 때만, 쓰는 사이트는 늘 됨', () => {
    for (const v of [undefined, '', 'off', 'ON', '1', 'true', 'on ']) expect(setWriteOnOf(SITES.team, v)).toBe(false)
    expect(setWriteOnOf(SITES.team, 'on')).toBe(true)
    for (const v of [undefined, '', 'off', 'on']) expect(setWriteOnOf(SITES.author, v)).toBe(true)
    expect(setWriteDenyReason(false)).toBe(SET_WRITE_OFF_REASON)
    expect(setWriteDenyReason(true)).toBe(null)
    const w = world()
    const before = filesIn(w.dir).sort()
    expect(post(w, ask, { on: false })).toEqual({ status: 403, body: { detail: SET_WRITE_OFF_REASON } })
    expect(filesIn(w.dir).sort()).toEqual(before)
    const one = getSet(w.file, w.roots, 'mock-set', false)
    expect(one.status === 200 && one.body.write).toEqual({ enabled: false, reason: SET_WRITE_OFF_REASON })
  })

  it('앞 막이가 알아보는 길은 POST /api/sets/<이름>/interviews 하나', () => {
    expect(isSetWrite('POST', '/api/sets/mock-set/interviews')).toBe(true)
    expect(isSetWrite('post', '/api/sets/mock-set/interviews')).toBe(true)
    expect(isSetWrite('GET', '/api/sets/mock-set/interviews')).toBe(false)
    expect(isSetWrite('POST', '/api/sets/mock-set')).toBe(false)
    expect(isSetWrite('POST', '/api/sets/a/b/interviews')).toBe(false)
    expect(isSetWrite('POST', '/api/data/sets/x/interviews')).toBe(false)
  })
})

describe('인터뷰 읽기 · 세트 노트의 질문', () => {
  const base = [...notesOf(buildMockSet())]
  const withNotes = (...extra: Array<{ path: string; text: string }>) => buildSet('mock-set', [...base, ...extra])

  it('세트 노트의 questions 칸 = 세트의 질문 목록', () => {
    const notes = base.map((n) => (n.path === '세트.md' ? { ...n, text: n.text.replace('type: set', 'type: set\nquestions:\n  - 너는 누구인가?\n  - "왜 여기: 지금"') } : n))
    const { set, warnings } = buildSet('mock-set', notes)
    expect(warnings).toEqual([])
    expect(set.questions).toEqual([
      { id: 'q-set-1', text: '너는 누구인가?' },
      { id: 'q-set-2', text: '왜 여기: 지금' },
    ])
  })

  it('interviewNote가 쓴 글을 그대로 다시 읽는다 (줄바꿈 · 따옴표 · 콜론 든 글)', () => {
    const entries = [
      { question: '"따옴표" 든 질문: 콜론', answer: '첫 줄\n\n셋째 줄 # 샵' },
      { question: '둘', answer: "작은 '따옴표'" },
    ]
    const text = interviewNote({ characterNote: '오진목', characterName: '오진목', scene: 2, sceneTitle: '측량 깃발', date: '2026-11-20', entries })
    const { set, warnings } = withNotes({ path: '인터뷰/오진목/2026-11-20-장면2.md', text })
    expect(warnings).toEqual([])
    expect(set.interviews).toEqual([{ id: '인터뷰/오진목/2026-11-20-장면2', character: 'jinmok', at: 2, date: '2026-11-20', note: '인터뷰/오진목/2026-11-20-장면2.md', entries }])
  })

  it('새것 먼저 (날짜 → 같은 날은 뒤 번호가 위), 모르는 인물 · 틀린 장면은 까닭과 함께 건너뜀, 질문 · 대답 수가 다르면 짧은 쪽까지', () => {
    const iv = (who: string, scene: string, date: string, qs = '[a]', as = '[b]') => `---\ntype: interview\ncharacter: ${who}\nscene: ${scene}\ndate: ${date}\nquestions: ${qs}\nanswers: ${as}\n---\n`
    const { set, warnings } = withNotes(
      { path: '인터뷰/한서하/2026-11-01-장면1.md', text: iv('seoha', '1', '2026-11-01') },
      { path: '인터뷰/한서하/2026-11-03-장면3.md', text: iv('"[[한서하]]"', '3', '2026-11-03') },
      { path: '인터뷰/한서하/2026-11-03-장면3-2.md', text: iv('등대집 딸', '3', '2026-11-03', '[a, c]', '[b]') },
      { path: '인터뷰/유령/x.md', text: iv('유령', '1', '2026-11-02') },
      { path: '인터뷰/한서하/y.md', text: iv('seoha', '영', '2026-11-02') },
    )
    expect(set.interviews.map((x) => x.note)).toEqual(['인터뷰/한서하/2026-11-03-장면3-2.md', '인터뷰/한서하/2026-11-03-장면3.md', '인터뷰/한서하/2026-11-01-장면1.md'])
    expect(set.interviews[0].entries).toEqual([{ question: 'a', answer: 'b' }])
    expect(warnings.map((x) => x.path).sort()).toEqual(['인터뷰/유령/x.md', '인터뷰/한서하/2026-11-03-장면3-2.md', '인터뷰/한서하/y.md'])
  })
})
