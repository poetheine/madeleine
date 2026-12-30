// 갈무리 보기의 순수한 부분 시험 (이슈 #103, docs/plan/plan-capture-safe.md 걸음 1 ~ 3 · 정한 것 3 · 4 · 5 · 6 · 7 · 2). 값은 모두 지어낸 것이다
// 작가 화면의 목업 · 교정 줄을 부르는 줄은 apps/gliam/test/capture-view.test.ts (docs/plan/plan-gliam-app.md 7절 10)
import { CAPTURE_KEY, captureAddress, captureUrl, errorReason, isCaptureShortcut, isTypingTarget, keepCapture, MASK, parseCapture, readCapture, type CaptureKey } from '../../../packages/foundry/src/shared/lib/capture'
import { mockSessionRoot } from '@madeleine/foundry/lib'
import { isCaptureReady } from '../src/app/capture-ready'
import { has } from './assembly/parts-out'

declare const describe: (name: string, fn: () => void) => void
type It = (name: string, fn: () => void) => void
declare const it: It & { runIf: (ok: boolean) => It }
declare const expect: (v: unknown) => { toBe: (x: unknown) => void; toEqual: (x: unknown) => void; not: { toBe: (x: unknown) => void } }

const area = (data: Record<string, string>) => () => ({
  getItem: (k: string) => data[k] ?? null,
  setItem: (k: string, v: string) => void (data[k] = v),
  removeItem: (k: string) => void delete data[k],
})
const blocked = () => {
  throw new Error('막힘')
}

describe('기억 (정한 것 3)', () => {
  it('기본 끔, 켜면 씨앗까지 남고 끄면 열쇠가 사라진다', () => {
    const data: Record<string, string> = {}
    expect(readCapture(area(data))).toBe(null)
    keepCapture(area(data), 4242)
    expect(Object.keys(data)).toEqual([CAPTURE_KEY])
    expect(readCapture(area(data))).toBe(4242)
    keepCapture(area(data), null)
    expect(data).toEqual({})
    expect(readCapture(area(data))).toBe(null)
  })
  it('꼴이 다르면 끔 (판 · 정수 · 범위 · JSON)', () => {
    for (const raw of ['', 'on', '1', '{"seed":5}', '{"v":2,"seed":5}', '{"v":1,"seed":-1}', '{"v":1,"seed":1.5}', '{"v":1,"seed":"5"}', `{"v":1,"seed":${2 ** 31}}`, 'null', '[1]'])
      expect(parseCapture(raw)).toBe(null)
    expect(parseCapture('{"v":1,"seed":0}')).toBe(0)
  })
  it('막힌 저장소는 끔이고 던지지 않는다 · 기억 실패를 알린다 (이 탭에서만)', () => {
    expect(readCapture(blocked)).toBe(null)
    expect(keepCapture(blocked, 7)).toBe(false)
    expect(keepCapture(blocked, null)).toBe(false)
    expect(keepCapture(area({}), 7)).toBe(true)
  })
})

describe('가림 글자 (정한 것 6)', () => {
  it('고정 8자 점 줄', () => {
    expect(MASK.length).toBe(8)
    expect(/^•{8}$/.test(MASK)).toBe(true)
  })
})

describe('촬영용 주소 (정한 것 7)', () => {
  it('식별자가 든 주소는 그 화면 묶음의 첫 주소로 — 새 꼴 /<앱>/<Lens>/…', () => {
    expect(captureAddress('/gliam/writer/books/some-book')).toBe('/gliam/writer/books')
    expect(captureAddress('/gliam/writer/books/some-book/posts/brunch/12')).toBe('/gliam/writer/books')
    expect(captureAddress('/gliam/writer/brunch/some-group')).toBe('/gliam/writer/brunch')
    expect(captureAddress('/studio/director/works/some-work/look/2')).toBe('/studio/director/works')
    expect(captureAddress('/gliam/writer/set/name/table')).toBe('/gliam/writer/set')
    expect(captureAddress('/cns/ceo/document/my-context')).toBe('/cns/ceo') // 목록 화면이 없다 → 그 Lens의 홈으로 가는 주소
    expect(captureAddress('/gliam/writer/books/some-book/set/name/table')).toBe('/gliam/writer/books')
    expect(captureAddress('/gliam/writer/sessions/root-a/0000-1111')).toBe('/gliam/writer/sessions')
    expect(captureAddress('/cns/ceo/sessions/root-a/0000-1111')).toBe('/cns/ceo/sessions')
    expect(captureAddress('/cns/parent/sessions/root-a/0000-1111')).toBe('/cns/parent/sessions')
    expect(captureAddress('/cns/student-elementary/sessions/root-a/0000-1111')).toBe('/cns/student-elementary/sessions')
    // 라우터는 대소문자를 가리지 않고 칸마다 퍼센트를 풀어 같은 화면을 연다 (security-route-rule RT1)
    expect(captureAddress('/gliam/writer/Books/some-book')).toBe('/gliam/writer/books')
    expect(captureAddress('/gliam/writer/%62ooks/some-book')).toBe('/gliam/writer/books')
    expect(captureAddress('/CNS/CEO/SESSIONS/root-a/0000-1111')).toBe('/CNS/CEO/sessions')
    expect(captureAddress('/gliam/writer/books%2Fsome-book')).toBeNull() // 한 칸 안의 / — 라우터도 책 화면을 열지 않는다
    expect(captureAddress('/cns/ceo/sessions/f12')).toBe('/cns/ceo/sessions') // 폴더 하나
    expect(captureAddress('/gliam/writer/sessions/broken')).toBe('/gliam/writer/sessions')
  })
  it('앞머리가 몇 칸이든 가장 앞의 이름에서 자른다 — 옛 꼴 · 두 칸 앞머리 · 뒤 칸에 다른 이름이 들어도', () => {
    expect(captureAddress('/books/some-book')).toBe('/books')
    expect(captureAddress('/sessions/root-a/0000-1111')).toBe('/sessions')
    expect(captureAddress('/student/elementary/sessions/root-a/0000-1111')).toBe('/student/elementary/sessions') // 걸음 3 전에 놓치던 꼴
    expect(captureAddress('/a/b/c/sessions/root-a/0000-1111')).toBe('/a/b/c/sessions')
    expect(captureAddress('/cns/ceo/sessions/books/0000-1111')).toBe('/cns/ceo/sessions') // 등록 이름이 books여도 뒤 칸을 남기지 않는다
    expect(captureAddress('/gliam/writer/books/sessions/x')).toBe('/gliam/writer/books')
  })
  it('식별자가 없는 주소는 그대로 (null)', () => {
    for (const p of ['/', '/cns', '/gliam', '/gliam/writer', '/gliam/writer/books', '/gliam/writer/books/', '/gliam/writer/brunch', '/gliam/writer/today', '/gliam/writer/sessions', '/gliam/writer/sessions/', '/cns/parent/sessions', '/cns/student-elementary/sessions', '/cns/memo', '/gliam/writer/settings', '/cns/dev/plan/capture-safe', '/cns/trader/overview'])
      expect(captureAddress(p)).toBe(null)
  })
  it('바꾸는 주소는 쿼리 · 해시까지 빼고, 아니면 그대로', () => {
    expect(captureUrl({ pathname: '/cns/ceo/sessions/a/b', search: '?at=3', hash: '#x' })).toBe('/cns/ceo/sessions')
    expect(captureUrl({ pathname: '/cns/ceo/keywords', search: '?open=1', hash: '' })).toBe('/cns/ceo/keywords?open=1')
    expect(captureUrl({ pathname: '/cns/ceo/sessions', search: '?tab=manage', hash: '' })).toBe('/cns/ceo/sessions?tab=manage')
  })
})

describe('단축키 (정한 것 2)', () => {
  const key = (k: Partial<CaptureKey>): CaptureKey => ({ code: 'Period', shiftKey: true, altKey: false, metaKey: false, ctrlKey: false, isComposing: false, keyCode: 190, defaultPrevented: false, repeat: false, ...k })
  it('맥 ⌘⇧. · 그 밖 Ctrl+Shift+.', () => {
    expect(isCaptureShortcut(key({ metaKey: true }), true)).toBe(true)
    expect(isCaptureShortcut(key({ ctrlKey: true }), false)).toBe(true)
    expect(isCaptureShortcut(key({ ctrlKey: true }), true)).toBe(false)
    expect(isCaptureShortcut(key({ metaKey: true }), false)).toBe(false)
  })
  it('Shift 없음 · Alt · 다른 글쇠 · 조합 중 · 되풀이 · 이미 받은 키는 넘긴다 (⌘K와 겹치지 않음)', () => {
    for (const k of [{ shiftKey: false }, { altKey: true }, { code: 'KeyK' }, { isComposing: true }, { keyCode: 229 }, { repeat: true }, { defaultPrevented: true }, { ctrlKey: true }])
      expect(isCaptureShortcut(key({ metaKey: true, ...k }), true)).toBe(false)
  })
  it('글 칸 안에서는 듣지 않는다', () => {
    expect(isTypingTarget({ tagName: 'TEXTAREA' })).toBe(true)
    expect(isTypingTarget({ tagName: 'INPUT', type: 'text' })).toBe(true)
    expect(isTypingTarget({ tagName: 'INPUT', type: 'search' })).toBe(true)
    expect(isTypingTarget({ tagName: 'DIV', isContentEditable: true })).toBe(true)
    expect(isTypingTarget({ tagName: 'INPUT', type: 'checkbox' })).toBe(false)
    expect(isTypingTarget({ tagName: 'BUTTON' })).toBe(false)
    expect(isTypingTarget({ tagName: 'BODY' })).toBe(false)
    expect(isTypingTarget(null)).toBe(false)
  })
})

describe('세션 등록 이름의 목업', () => {
  it('같은 씨앗 · 이름이면 같은 글, 실제 이름은 남지 않는다', () => {
    expect(mockSessionRoot(5, 'made-up-root')).toBe(mockSessionRoot(5, 'made-up-root'))
    expect(mockSessionRoot(5, 'made-up-root').includes('made-up')).toBe(false)
  })
})

describe('오류의 까닭 글', () => {
  it('켬이면 싣지 않고 끔이면 그대로', () => {
    expect(errorReason('404 /api/books/made-up/manifest', true)).toBe('')
    expect(errorReason('404 /api/books/made-up/manifest', false)).toBe('404 /api/books/made-up/manifest')
  })
})

describe('갈무리 준비됨 (덮개 — 기본이 가림)', () => {
  const bases = ['/gliam/writer', '/cns/parent', '/cns/ceo', '/cns/student-elementary', '/studio/director']
  // 준비됨은 그 묶음의 선언에 있다 — 묶음을 뺀 사본(scripts/without.mjs)에서는 빠진다
  it.runIf(has('writer', 'sessions'))('잰 화면만 준비됨', () => {
    for (const p of ['/gliam/writer/today', '/gliam/writer/books', '/gliam/writer/books/x', '/gliam/writer/books/x/posts', '/gliam/writer/books/x/posts/brunch/1', '/gliam/writer/brunch', '/gliam/writer/brunch/g', '/gliam/writer/sessions', '/gliam/writer/sessions/r/i', '/cns/parent/sessions', '/cns/parent/sessions/r/i', '/cns/student-elementary/sessions/r/i'])
      expect(isCaptureReady(p, bases)).toBe(true)
  })
  it('그 밖은 덮인다 (휴지통 · 받은 것 · 스키마 페이지 · 세트 · 에이전트 공간 · 서비스 · 설정 · 키워드 · 다른 페르소나 홈 · 모르는 주소)', () => {
    for (const p of ['/studio/director', '/studio/director/today', '/studio/director/trash', '/gliam/writer/trash', '/cns/parent/trash', '/gliam/writer/received', '/cns/parent/received', '/studio/director/works', '/studio/director/works/x', '/studio/director/works/x/look/1', '/gliam/writer/set', '/gliam/writer/set/a', '/gliam/writer/books/x/set', '/gliam/writer/books/x/set/a', '/gliam/writer/books/x/set/a/sheet', '/gliam/writer/agents', '/gliam/writer/services', '/gliam/writer/settings', '/gliam/writer/personas', '/gliam/writer/keywords', '/gliam/writer/links', '/gliam/writer/conversations', '/cns/parent/home', '/cns/parent/meals', '/cns/ceo/keywords', '/cns/trader/overview', '/cns/dev/ligand', '/new-screen', '/books', '/books/x', '/today', '/sessions/r/i', '/gliam/writer/books/x/posts/k'])
      expect(isCaptureReady(p, bases)).toBe(false)
  })
})
