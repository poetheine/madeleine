// 탭마다 페르소나 · 페르소나마다 메모의 저장 규칙 시험 (docs/plan/plan-memo-list.md 4절 · 5-5절 · 9절). 돌리는 길은 related.test.ts와 같다. 글은 목업이다
import { draftKey, moveLegacyDraft, readDraft, writeDraft } from '../src/entities/memo/model/draft'
import { markSeen, seenOther } from '../src/entities/memo/model/seen'
import { choosePersona, LAST_KEY, pinTab, readPersonaId, TAB_KEY } from '../../../packages/foundry/src/shared/persona/tab'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (v: unknown) => { toBe: (x: unknown) => void; toEqual: (x: unknown) => void }

function store(init: Record<string, string> = {}) {
  const data: Record<string, string> = { ...init }
  const log: string[] = []
  const s = {
    data,
    log,
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => {
      log.push(`set ${k}`)
      data[k] = v
    },
    removeItem: (k: string) => {
      log.push(`remove ${k}`)
      delete data[k]
    },
  }
  return Object.assign(() => s, { data, log, s })
}
const blocked = () => {
  throw new Error('막힘')
}
const OLD = 'madeleine.memo.draft'
const draft = (text: string) => JSON.stringify({ text, savedAt: '2026-11-24T00:00:00.000Z' })

describe('탭의 페르소나', () => {
  it('탭의 값이 마지막에 고른 값보다 앞, 둘 다 없으면 null', () => {
    expect(readPersonaId(store({ [TAB_KEY]: 'parent' }), store({ [LAST_KEY]: 'ceo' }))).toBe('parent')
    expect(readPersonaId(store(), store({ [LAST_KEY]: 'ceo' }))).toBe('ceo')
    expect(readPersonaId(store(), store())).toBe(null)
  })
  it('물려받아 고정하면 다른 탭이 바꿔도 그대로, 마지막 값은 적지 않는다', () => {
    const last = store({ [LAST_KEY]: 'trader' })
    const c = store()
    pinTab(c, readPersonaId(c, last)!)
    expect(last.log).toEqual([])
    choosePersona(store(), last, 'parent') // 다른 탭
    expect(last.data[LAST_KEY]).toBe('parent')
    expect(readPersonaId(c, last)).toBe('trader')
    pinTab(c, 'parent') // 이미 있는 탭의 값은 덮지 않는다
    expect(c.data[TAB_KEY]).toBe('trader')
  })
  it('탭의 값이 그대로면(새로 고침) 마지막 값을 적지 않는다', () => {
    const last = store({ [LAST_KEY]: 'trader' })
    choosePersona(store({ [TAB_KEY]: 'parent' }), last, 'parent')
    expect(last.data[LAST_KEY]).toBe('trader')
    choosePersona(store({ [TAB_KEY]: 'parent' }), last, 'ceo')
    expect(last.data[LAST_KEY]).toBe('ceo')
  })
  it('어느 저장소가 막혀도 던지지 않고 남은 쪽으로', () => {
    expect(readPersonaId(blocked, blocked)).toBe(null)
    expect(readPersonaId(blocked, store({ [LAST_KEY]: 'ceo' }))).toBe('ceo')
    pinTab(blocked, 'ceo')
    const last = store()
    choosePersona(blocked, last, 'ceo')
    expect(last.data).toEqual({ [LAST_KEY]: 'ceo' })
    choosePersona(blocked, blocked, 'ceo')
  })
})

describe('페르소나마다 쓰다 만 글', () => {
  it('서로 섞이지 않고, 빈 글은 키를 남기지 않는다', () => {
    const a = store()
    writeDraft('ceo', '가나다', a)
    expect(readDraft('ceo', a)?.text).toBe('가나다')
    expect(readDraft('parent', a)).toBe(null)
    writeDraft('parent', '라', a)
    writeDraft('ceo', '', a)
    expect(Object.keys(a.data)).toEqual([draftKey('parent')])
  })
  it('꼴이 다른 값은 없는 것으로, 막힌 저장소는 null', () => {
    expect(readDraft('ceo', store({ [draftKey('ceo')]: '{깨짐' }))).toBe(null)
    expect(readDraft('ceo', store({ [draftKey('ceo')]: '"글"' }))).toBe(null)
    expect(readDraft('ceo', blocked)).toBe(null)
    writeDraft('ceo', '글', blocked)
  })
})

describe('옛 글 옮기기', () => {
  it('새 키에 쓴 뒤에 옛 키를 걷고, 저장한 때까지 그대로. 두 번째 페르소나는 받지 않는다', () => {
    const a = store({ [OLD]: draft('옛 글') })
    expect(moveLegacyDraft('parent', a)).toBe('moved')
    expect(a.log).toEqual([`set ${draftKey('parent')}`, `remove ${OLD}`])
    expect(a.data).toEqual({ [draftKey('parent')]: draft('옛 글') })
    expect(moveLegacyDraft('ceo', a)).toBe('none')
    expect(readDraft('ceo', a)).toBe(null)
  })
  it('새 키에 다른 글이 있으면 덮지도 걷지도 않는다 (그다음 빈 페르소나가 받는다)', () => {
    const a = store({ [OLD]: draft('옛 글'), [draftKey('parent')]: draft('새 글') })
    expect(moveLegacyDraft('parent', a)).toBe('kept')
    expect(a.log).toEqual([])
    expect(moveLegacyDraft('ceo', a)).toBe('moved')
    expect(a.data).toEqual({ [draftKey('parent')]: draft('새 글'), [draftKey('ceo')]: draft('옛 글') })
  })
  it('같은 글이 이미 있으면 옛 키만 걷는다', () => {
    const a = store({ [OLD]: draft('글'), [draftKey('parent')]: draft('글') })
    expect(moveLegacyDraft('parent', a)).toBe('same')
    expect(a.data).toEqual({ [draftKey('parent')]: draft('글') })
  })
  it('새 키의 값이 읽히지 않는 꼴이어도 덮지 않는다', () => {
    const a = store({ [OLD]: draft('글'), [draftKey('parent')]: '{깨짐' })
    expect(moveLegacyDraft('parent', a)).toBe('kept')
    expect(a.log).toEqual([])
  })
  it('쓰기가 실패하거나 쓴 것이 남지 않으면 옛 키를 걷지 않는다', () => {
    const full = store({ [OLD]: draft('글') })
    full.s.setItem = () => {
      throw new Error('자리 없음')
    }
    expect(moveLegacyDraft('parent', full)).toBe('kept')
    const lossy = store({ [OLD]: draft('글') })
    lossy.s.setItem = () => undefined
    expect(moveLegacyDraft('parent', lossy)).toBe('kept')
    expect([full.data, lossy.data]).toEqual([{ [OLD]: draft('글') }, { [OLD]: draft('글') }])
    expect(moveLegacyDraft('parent', blocked)).toBe('kept')
  })
  it('옛 글이 없거나 꼴이 다르면 아무것도 하지 않는다', () => {
    const a = store({ [OLD]: '{깨짐' })
    expect([moveLegacyDraft('parent', store()), moveLegacyDraft('parent', a)]).toEqual(['none', 'none'])
    expect(a.log).toEqual([])
  })
})

describe('바뀐 것을 알리기', () => {
  it('처음 · 그대로면 없음, 바뀌면 앞의 id를 한 번만', () => {
    const a = store()
    expect(seenOther('writer', a)).toBe(null)
    markSeen('writer', a)
    expect(seenOther('writer', a)).toBe(null)
    expect(seenOther('parent', a)).toBe('writer')
    markSeen('parent', a)
    expect(seenOther('parent', a)).toBe(null)
    expect(seenOther('parent', blocked)).toBe(null)
    markSeen('parent', blocked)
  })
})
