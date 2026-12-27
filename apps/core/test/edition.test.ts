// @vitest-environment jsdom
// 이 판에 내놓을 것 고르기 (docs/plan/plan-first-run.md 6절 · 10절 9 · 11번). 스위치는 apps/core/src/app/edition.ts 하나이고, 공개판은 그 파일을 덮는다
import { describe, expect, it } from 'vitest'
import type { PersonaDef } from '@madeleine/foundry/persona'
import { personaOf, resolveActivity } from '@madeleine/foundry/persona'
import { ASSEMBLY } from '../src/app/assembly'
import { EDITION, type Edition } from '../src/app/edition'
import { PERSONAS } from '../src/app/personas'
import { personasFor, specsFor } from '../src/app/personas/only-working'
import { SPECS } from '../src/app/personas/spec/specs'
import { choosable } from '../src/widgets/persona-home/ui/pieces'

const OFF: Edition = { personas: null, onlyWorking: false, hide: [], capture: true, terms: true, sessionFolders: true, sessionRootWord: '저장소', sessionsOpen: null, myPersonas: true }
const FIRST: Edition = { personas: ['ceo', 'writer', 'parent'], onlyWorking: true, hide: ['/gliam/writer/brunch'], capture: false, terms: false, sessionFolders: true, sessionRootWord: '프로젝트', sessionsOpen: ['ceo'], myPersonas: true }
const SCREENS = ASSEMBLY.screens.filter((s) => s.part === 'shells').flatMap((s) => s.path).map((p) => p.replace(/^\/cns/, '<앱>'))
const defs = ASSEMBLY.personas.map((p) => p.def)

describe('스위치가 꺼진 판', () => {
  it('선언 그대로다 — 같은 정의, 같은 차례', () => {
    expect(personasFor(defs, OFF).every((d, i) => d === defs[i])).toBe(true)
    expect(specsFor(SPECS, SCREENS, OFF).every((s, i) => s === SPECS[i])).toBe(true)
  })
  it.runIf(!EDITION.onlyWorking)('이 저장소의 화면은 꺼진 판이다', () => {
    expect(EDITION).toEqual(OFF)
    expect([PERSONAS.length, PERSONAS.every((d, i) => d === defs[i])]).toEqual([defs.length, true])
  })
})

describe('바로가기로 고를 화면', () => {
  const screens = [{ to: '/books', label: '책' }, { to: '/brunch', label: '브런치' }]
  const hrefOf = (base: string) => (to: string) => resolveActivity(to, `${base}/books`, base)
  it('감춘 주소만 빠지고, 감춘 것이 없으면 모두 남는다', () => {
    expect(choosable(screens, hrefOf('/gliam/writer'), FIRST.hide).map((s) => s.to)).toEqual(['/books'])
    expect(choosable(screens, hrefOf('/gliam/writer'), OFF.hide)).toEqual(screens)
    expect(choosable(screens, hrefOf('/gliam/writer'))).toEqual(screens)
  })
  it('견주는 것은 앞머리를 붙인 주소다 — 다른 페르소나의 같은 이름은 남는다', () => {
    expect(choosable(screens, hrefOf('/cns/parent'), FIRST.hide)).toEqual(screens)
  })
})

describe('되는 것만 내놓는 판', () => {
  it('데이터로 만드는 페르소나: 셋 가운데 둘만 남고, 그릴 화면이 없는 길이 활동과 옆 패널에서 빠진다. 선언은 그대로다', () => {
    const before = JSON.stringify(SPECS)
    const [ceo, parent] = specsFor(SPECS, SCREENS, FIRST)
    expect([ceo.id, ceo.activities.map((a) => a.path), ceo.side.items.map((i) => i.path)]).toEqual(['ceo', ['', 'keywords'], ['keywords']])
    expect([parent.id, parent.activities.map((a) => a.path), parent.side.items.length]).toEqual(['parent', ['', 'meals'], 7])
    expect(JSON.stringify(SPECS)).toBe(before)
  })
  it('없는 것을 말하는 글이 빠진다: 회사의 곁글, 부모의 맡는 영역과 그 메시지', () => {
    const [ceo, parent] = specsFor(SPECS, SCREENS, FIRST)
    expect([ceo.scope.items, parent.settings?.areas, parent.settings?.role?.key]).toEqual([[{ id: 'company', label: '회사' }], undefined, 'role'])
    const was = SPECS.find((s) => s.id === 'parent')!
    expect([was.settings?.areas, was.messages!.filter((m) => !parent.messages!.includes(m)).map((m) => m.needs)]).toEqual(['areas', ['areas']])
  })
  it('화면이 선언되면 저절로 다시 나온다', () => {
    const [ceo, parent] = specsFor(SPECS, [...SCREENS, '<앱>/ceo/company/team', '<앱>/parent/home/kids'], FIRST)
    expect([parent.settings?.areas, parent.messages?.length]).toEqual(['areas', SPECS.find((s) => s.id === 'parent')!.messages!.length])
    expect([ceo.activities.map((a) => a.path), parent.activities.map((a) => a.path)]).toEqual([['', 'keywords', 'team'], ['', 'meals', 'kids']])
  })
  it('모든 정의: 흐린 활동 · 흐린 탭 · 더하기 자리 · 감춘 작업 공간이 빠지고, 우리 문서를 가리키는 출처가 없다', () => {
    const list = personasFor(defs, FIRST)
    expect(list.map((d) => d.id)).toEqual(FIRST.personas!.filter((id) => defs.some((d) => d.id === id)))
    for (const d of list) {
      const items = [...d.activities, ...(d.endActivities ?? [])]
      expect([d.id, items.filter((a) => !a.ready), d.tabs.filter((t) => !t.ready), d.scope.addLabel, d.scope.items.filter((i) => FIRST.hide.includes(i.to)), (d.messages ?? []).filter((m) => m.source?.startsWith('docs/'))]).toEqual([d.id, [], [], null, [], []])
      expect(d.messages?.length).toBe(defs.find((x) => x.id === d.id)!.messages?.length)
    }
  })
  it.runIf(EDITION.onlyWorking)('이 판: 첫째는 CEO, 셋뿐이고, 활동마다 빈 화면이 아닌 화면이 선언되어 있다', () => {
    expect(PERSONAS.map((p) => p.id)).toEqual(['ceo', 'writer', 'parent'])
    const shown = (to: string, p: PersonaDef) => ASSEMBLY.screens.some((s) => !s.hop && [s.path].flat().some((path) => path.replace('<앱>/<Lens>', p.base).replace(/^<앱>/, `/${p.app}`) === to))
    for (const p of PERSONAS) for (const a of p.activities) {
      const to = resolveActivity(a.to, p.scope.items[0].to, p.base)
      expect([p.id, a.label, to, personaOf(PERSONAS, to)?.id, shown(to, p) || to === p.home]).toEqual([p.id, a.label, to, p.id, true])
    }
  })
})
