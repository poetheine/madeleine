// 옆 패널을 올리는 주소 시험 (docs/spec/spec-top-header.md 2절 1). 돌리는 길은 related.test.ts와 같다
import { describe, expect, it } from 'vitest'
import { hasSidePanel, screenSideOf } from '../src/app/side-panel'
import { has } from './assembly/parts-out'

describe('옆 패널을 올리는 주소', () => {
  // 옆 패널을 올리지 않는다는 것은 그 묶음의 선언에 있다 — 묶음을 뺀 사본에서는 그 시험이 빠진다
  it.runIf(has('agents', 'received', 'conversations', 'sessions'))('에이전트 · 받은 것 · 지난 대화 · 세션 기록은 올리지 않는다 (작가 · 다른 페르소나 · 끝의 /)', () => {
    for (const base of ['/gliam/writer', '/cns/parent', '/cns/ceo'])
      for (const rest of ['/agents', '/received', '/received/', '/conversations', '/sessions', '/sessions/']) expect(hasSidePanel(base, base + rest)).toBe(false)
  })
  it('나머지는 올린다', () => {
    for (const path of ['/', '/gliam/writer/today', '/gliam/writer/books', '/gliam/writer/trash', '/gliam/writer/personas', '/cns/dev/ligand']) expect(hasSidePanel('/gliam/writer', path)).toBe(true)
    for (const path of ['/cns/worker', '/cns/worker/work', '/cns/worker/trash']) expect(hasSidePanel('/cns/worker', path)).toBe(true)
  })
  it('이름만 비슷하거나 더 깊은 주소는 올린다', () => {
    for (const path of ['/gliam/writer/books/sessions', '/gliam/writer/sessions-old', '/gliam/writer/mysessions', '/gliam/writer/books/received', '/gliam/writer/received-old', '/gliam/writer/received/a']) expect(hasSidePanel('/gliam/writer', path)).toBe(true)
    expect(hasSidePanel('/cns/parent', '/cns/parent/kids/agents')).toBe(true)
  })
  it.runIf(has('sessions'))('폴더 하나(/sessions/<폴더 id>, 이슈 #139) · 세션 하나(/sessions/<등록 이름>/<세션 id>, 이슈 #86)의 주소도 올리지 않는다 — 칸이 하나나 둘일 때만', () => {
    for (const base of ['/gliam/writer', '/cns/parent', '/cns/ceo', '/cns/student-elementary']) {
      for (const rest of ['/sessions/a', '/sessions/a7/', '/sessions/alpha/mock0001-a1b2', '/sessions/alpha/mock0001-a1b2/']) expect(hasSidePanel(base, base + rest)).toBe(false)
      for (const rest of ['/sessions/a/b/c', '/agents/a/b', '/conversations/a/b']) expect(hasSidePanel(base, base + rest)).toBe(true)
    }
    expect(hasSidePanel('/gliam/writer', '/gliam/writer/books/sessions/a/b')).toBe(true)
    expect(hasSidePanel('/cns/parent', '/gliam/writer/sessions/a/b')).toBe(true) // 다른 바탕의 주소
  })
})

// 화면이 주는 옆 패널의 몸 (#201): 키워드 · 링크는 어느 페르소나에서나 같은 두 묶음, 고리는 그 페르소나의 앞머리로
describe('화면이 주는 옆 패널의 몸', () => {
  const OFF = { onlyWorking: false, hide: [] as string[] }
  const two = (base: string) => [
    { label: '키워드', items: [{ label: '모든 키워드', to: `${base}/keywords` }] },
    { label: '링크', items: [{ label: '모든 링크', to: `${base}/links` }] },
  ]
  it('키워드 · 링크에서는 페르소나마다 두 묶음, 고리는 그 앞머리 (CEO · 작가 · 부모 · 껍데기만 있는 페르소나)', () => {
    for (const [base, home] of [['/cns/ceo', '/cns/ceo/company'], ['/gliam/writer', '/gliam/writer/books'], ['/cns/parent', '/cns/parent/home'], ['/cns/trader', '/cns/trader/upbit']])
      for (const rest of ['/keywords', '/links']) expect(screenSideOf(base, home, base + rest, OFF)).toEqual(two(base))
  })
  it('다른 화면 · 더 깊은 주소 · 다른 앞머리의 주소에서는 null (페르소나의 몸)', () => {
    for (const path of ['/gliam/writer/books', '/gliam/writer', '/gliam/writer/keywords/recent', '/gliam/writer/books/keywords', '/cns/parent/keywords']) expect(screenSideOf('/gliam/writer', '/gliam/writer/books', path, OFF)).toBeNull()
  })
  it('되는 것만 내놓는 판: 감춘 주소와 이 판에 화면이 없는 고리가 빠지고, 다 빠지면 null', () => {
    const own = [{ path: '<앱>/<Lens>/keywords', groups: [{ label: '키워드', items: [{ path: 'keywords', label: '모든 키워드' }, { path: 'nowhere', label: '없는 화면' }] }, { label: '링크', items: [{ path: 'links', label: '모든 링크' }] }] }]
    const opens = ['<앱>/<Lens>/keywords', '<앱>/<Lens>/links']
    const on = { onlyWorking: true, hide: ['/gliam/writer/links'] }
    expect(screenSideOf('/gliam/writer', '/gliam/writer/books', '/gliam/writer/keywords', on, own, opens)).toEqual([{ label: '키워드', items: [{ label: '모든 키워드', to: '/gliam/writer/keywords' }] }])
    expect(screenSideOf('/cns/parent', '/cns/parent/home', '/cns/parent/keywords', on, own, opens)).toEqual(two('/cns/parent')) // 감춘 것은 작가의 주소
    expect(screenSideOf('/gliam/writer', '/gliam/writer/books', '/gliam/writer/keywords', { onlyWorking: true, hide: [] }, own, [])).toBeNull()
    expect(screenSideOf('/gliam/writer', '/gliam/writer/books', '/gliam/writer/keywords', OFF, own, [])).toEqual([{ label: '키워드', items: [{ label: '모든 키워드', to: '/gliam/writer/keywords' }, { label: '없는 화면', to: '/gliam/writer/books/nowhere' }] }, { label: '링크', items: [{ label: '모든 링크', to: '/gliam/writer/links' }] }])
  })
  it('이 저장소의 판에서도 두 묶음 그대로다 (키워드 · 링크 화면은 늘 싣는다)', () => {
    expect(screenSideOf('/gliam/writer', '/gliam/writer/books', '/gliam/writer/links')).toEqual(two('/gliam/writer'))
    expect(screenSideOf('/gliam/writer', '/gliam/writer/books', '/gliam/writer/links', { onlyWorking: true, hide: [] })).toEqual(two('/gliam/writer'))
  })
})
