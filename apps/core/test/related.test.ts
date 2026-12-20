// 연관 키워드 맞춤 함수 시험 (docs/plan/plan-ceo-keyword-board.md 18-9 · 18-14). gliam 앱에는 시험 틀이 없어 src 밖에 둔다 (tsc -b가 보지 않음).
// describe · it · expect는 vitest 전역 (--globals). 돌리는 길 (저장소 맨 위에서, 설치 없이 ligand의 vitest를 빌려 씀):
//   packages/ligand/node_modules/.bin/vitest run --globals --root apps/core/test
// 키워드 이름 · 글은 목업이다
import { mentions, mentionsName, renameHints, unwrapLinks } from '../src/entities/keyword/model/related'
import type { Keyword } from '../src/entities/keyword/model/types'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (v: unknown) => { toBe: (x: unknown) => void; toEqual: (x: unknown) => void }

let next = 1
const kw = (term: string, more: Partial<Keyword> = {}): Keyword => ({ id: next++, term, expansion: '', searchWith: '', aliases: [], note: '', lens: [], updatedAt: '2026-11-23T00:00:00Z', ...more })
const terms = (xs: { keyword: Keyword }[]) => xs.map((x) => x.keyword.term)

describe('mentionsName — 낱말 통째 + 닫힌 조사 목록', () => {
  it('rag는 storage · localStorage · drag에 걸리지 않는다', () => {
    expect(mentionsName('local storage note', 'rag')).toBe(false)
    expect(mentionsName('localStorage', 'rag')).toBe(false)
    expect(mentionsName('drag and drop', 'RAG')).toBe(false)
  })
  it('rag는 낱말 통째 · 구두점 · 대소문자 · 전각에서 걸린다', () => {
    expect(mentionsName('chrome bookmark extension rag', 'rag')).toBe(true)
    expect(mentionsName('(RAG), 그리고', 'rag')).toBe(true)
    expect(mentionsName('ＲＡＧ', 'rag')).toBe(true)
  })
  it('Orca의 · Orca를 · rag를은 조사 꼬리로 걸린다', () => {
    expect(mentionsName('Orca의 봇 문서', 'Orca')).toBe(true)
    expect(mentionsName('orca를 본다', 'Orca')).toBe(true)
    expect(mentionsName('rag를 붙인다', 'rag')).toBe(true)
    expect(mentionsName('렌즈로 거른다', '렌즈')).toBe(true)
  })
  it('메모는 메모리에 걸리지 않는다 · 목록 밖 꼬리(마다)도 놓친다', () => {
    expect(mentionsName('주 메모리 시안', '메모')).toBe(false)
    expect(mentionsName('메모를 남긴다', '메모')).toBe(true)
    expect(mentionsName('렌즈마다 다르다', '렌즈')).toBe(false)
  })
  it('여러 낱말 이름도 덩이째 경계', () => {
    expect(mentionsName('the default mode network idea', 'Default  Mode Network')).toBe(true)
    expect(mentionsName('default mode networks', 'Default Mode Network')).toBe(false)
  })
  it('한 글자 이름은 찾지 않는다', () => {
    expect(mentionsName('a b c', 'a')).toBe(false)
  })
})

describe('mentions — 언급한 것 · 언급된 곳 · 후보', () => {
  const bookmark = kw('Bookmark', { aliases: ['chrome bookmark extension rag'] })
  const rag = kw('RAG', { expansion: 'Retrieval-Augmented Generation' })
  const store = kw('Storage', { note: 'local storage 메모' })
  const orca = kw('Orca', { searchWith: 'stablyai' })
  const tool = kw('Tool', { note: 'Orca의 봇 · [[Raycast]] · [[rag]] · [[x]] · [[Raycast]]' })
  const all = [bookmark, rag, store, orca, tool]

  it('Bookmark → RAG [변형에서], RAG ← Bookmark', () => {
    const b = mentions(bookmark, all)
    expect(terms(b.out)).toEqual(['RAG'])
    expect(b.out[0].from).toEqual(['alias'])
    expect(terms(mentions(rag, all).in)).toEqual(['Bookmark', 'Tool'])
  })
  it('storage만 적힌 줄은 RAG와 잇지 않는다', () => {
    expect(terms(mentions(store, all).out)).toEqual([])
    expect(terms(mentions(rag, all).in).includes('Storage')).toBe(false)
  })
  it('Orca의는 Orca와 잇는다 (메모에서)', () => {
    const t = mentions(tool, all)
    expect(terms(t.out)).toEqual(['RAG', 'Orca'])
    expect(terms(mentions(orca, all).in)).toEqual(['Tool'])
  })
  it('자기 자신은 빠진다 (Bookmark의 변형 속 bookmark)', () => {
    const b = mentions(bookmark, all)
    expect(terms(b.out).includes('Bookmark')).toBe(false)
    expect(terms(b.in).includes('Bookmark')).toBe(false)
  })
  it('[[x]] 후보: 아직 키워드가 아닌 것만 · 한 번 · 한 글자 빼고 · 있는 키워드([[rag]])는 후보가 아니다', () => {
    const t = mentions(tool, all)
    expect(t.candidates).toEqual([{ text: 'Raycast', from: ['note'] }])
  })
  it('지운 줄(받아 온 목록에 없음)은 빠지고, [[ ]]였으면 후보로 돌아간다', () => {
    const t = mentions(tool, [bookmark, store, orca, tool])
    expect(terms(t.out)).toEqual(['Orca'])
    expect(t.candidates.map((c) => c.text)).toEqual(['Raycast', 'rag'])
  })
  it('검색에 덧붙일 말은 찾는 이름이 아니다', () => {
    const s = kw('Stably', { note: 'stablyai 저장소' })
    expect(terms(mentions(s, [...all, s]).out)).toEqual([])
  })
  it('문장 키워드는 키워드 글 자신도 읽는다', () => {
    const q = kw('Orca로 봇을 띄우는 법')
    expect(terms(mentions(q, [...all, q]).out)).toEqual(['Orca'])
    expect(mentions(q, [...all, q]).out[0].from).toEqual(['term'])
  })
})

describe('unwrapLinks · renameHints', () => {
  it('[[x]] → x', () => {
    expect(unwrapLinks('see [[Raycast]] and [[rag]]')).toBe('see Raycast and rag')
  })
  it('이름이 바뀌어 [[옛 이름]]이 후보로 돌아가면 알린다 · 옛 이름이 변형에 남으면 안 알린다', () => {
    const a = kw('Raycast')
    const b = kw('Launcher', { note: '[[Raycast]] 대신' })
    const renamed = { ...a, term: 'Raycast Pro' }
    const hints = renameHints([a, b], [renamed, b])
    expect(hints.map((h) => [h.oldTerm, h.keyword.term, h.referrers.map((r) => r.term)])).toEqual([['Raycast', 'Raycast Pro', ['Launcher']]])
    expect(renameHints([a, b], [{ ...renamed, aliases: ['Raycast'] }, b])).toEqual([])
  })
})

describe('300줄에서 한 줄 계산 시간', () => {
  it('50ms 안', () => {
    const many = Array.from({ length: 300 }, (_, i) => kw(`kw${i}`, { aliases: [`alias ${i}`], note: `note about kw${(i * 7) % 300} and kw${(i * 13) % 300}의 [[new${i}]]` }))
    const t0 = performance.now()
    mentions(many[0], many)
    const ms = performance.now() - t0
    console.log(`300줄 mentions: ${ms.toFixed(1)}ms`)
    expect(ms < 50).toBe(true)
  })
})
