// 옆 패널을 올리는 주소 시험 (docs/spec/spec-top-header.md 2절 1). 돌리는 길은 related.test.ts와 같다
import { describe, expect, it } from 'vitest'
import { hasSidePanel } from '../src/app/side-panel'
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
