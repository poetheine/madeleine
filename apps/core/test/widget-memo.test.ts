// 껍데기 공통 메모의 전용 id · 탭 기억 시험 (docs/spec/spec-top-header.md 6절). 돌리는 길은 related.test.ts와 같다. 글은 목업이다
import { draftKey, moveLegacyDraft, readDraft, WIDGET_MEMO_ID, writeDraft } from '../src/entities/memo/model/draft'
import { CLOSED, keepMemoTab, MEMO_TAB_KEY, readMemoTab } from '../src/widgets/widget-bar/model/tab'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (v: unknown) => { toBe: (x: unknown) => void; toEqual: (x: unknown) => void }

function store(init: Record<string, string> = {}) {
  const data: Record<string, string> = { ...init }
  const s = {
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => void (data[k] = v),
    removeItem: (k: string) => void delete data[k],
  }
  return Object.assign(() => s, { data })
}
const blocked = () => {
  throw new Error('막힘')
}

describe('공통 메모의 id', () => {
  it('페르소나 id의 꼴이 아니고 옛 글 열쇠와도 다르다', () => {
    expect(/^[a-z0-9-]{1,40}$/.test(WIDGET_MEMO_ID)).toBe(false)
    expect(draftKey(WIDGET_MEMO_ID)).toBe('madeleine.memo.draft.@widget-bar')
  })
  it('페르소나 글과 따로 읽고 쓴다', () => {
    const area = store()
    writeDraft('ceo', '목업 가', area)
    writeDraft(WIDGET_MEMO_ID, '목업 나', area)
    expect(readDraft('ceo', area)?.text).toBe('목업 가')
    expect(readDraft(WIDGET_MEMO_ID, area)?.text).toBe('목업 나')
    writeDraft(WIDGET_MEMO_ID, '', area)
    expect(Object.keys(area.data)).toEqual([draftKey('ceo')])
  })
  it('옛 글을 가로채지 않는다 — 그 뒤에 여는 페르소나가 받는다', () => {
    const old = JSON.stringify({ text: '목업 옛 글', savedAt: '2026-11-24T00:00:00.000Z' })
    const area = store({ 'madeleine.memo.draft': old })
    expect(moveLegacyDraft(WIDGET_MEMO_ID, area)).toBe('none')
    expect(area.data).toEqual({ 'madeleine.memo.draft': old })
    expect(moveLegacyDraft('ceo', area)).toBe('moved')
    // 글이 같아도 공통 메모가 옛 열쇠를 걷지 않는다
    const same = store({ 'madeleine.memo.draft': old, [draftKey(WIDGET_MEMO_ID)]: old })
    expect(moveLegacyDraft(WIDGET_MEMO_ID, same)).toBe('none')
    expect(same.data['madeleine.memo.draft']).toBe(old)
  })
})

describe('Drawer의 탭 기억', () => {
  it('적은 대로 읽고, 열림 · 핀만 담는다', () => {
    for (const v of [{ open: true, pinned: false }, { open: true, pinned: true }, { open: false, pinned: true }, CLOSED]) {
      const area = store()
      keepMemoTab(area, Object.assign({ text: '목업' }, v))
      expect(readMemoTab(area)).toEqual(v)
      expect(Object.keys(JSON.parse(area.data[MEMO_TAB_KEY]))).toEqual(['open', 'pinned'])
    }
  })
  it('없음 · 깨진 값 · 다른 꼴 · 막힌 저장소는 닫힘', () => {
    expect(readMemoTab(store())).toEqual(CLOSED)
    for (const raw of ['{', 'null', '1', '"open"', '{"open":"true","pinned":1}']) expect(readMemoTab(store({ [MEMO_TAB_KEY]: raw }))).toEqual(CLOSED)
    expect(readMemoTab(blocked)).toEqual(CLOSED)
    keepMemoTab(blocked, CLOSED)
  })
})
