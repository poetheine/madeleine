// 책장 화면의 셈과 선언 (이슈 #211, docs/spec/spec-bookshelf.md 5절, docs/security/security-bookshelf.md BS4 · BS5). 책 · 볼트는 지어낸 것이다
import { describe, expect, it } from 'vitest'
import { ASSEMBLY } from '../src/app/assembly'
import { isCaptureReady } from '../src/app/capture-ready'
import { byTitle, dayText, exampleLinksOf, findBooks, metaText, noteLinkOf, stateText, toBook, type Book } from '../src/widgets/schema-views/expand/libraryRows'
import { has } from './assembly/parts-out'

const book = (id: number, title: string, more: Partial<Book> = {}): Book => ({ ...toBook({ id, title, status: 'read' }, []), ...more })
const LABELS = [{ id: 1, name: '의자' }, { id: 2, name: '수학' }]
const labelsOf = (b: Book) => LABELS.filter((l) => b.labelIds.includes(l.id))
const ids = (books: Book[]) => books.map((b) => b.id)

describe('차례', () => {
  it('제목의 한국어 차례, 숫자는 수로, 같으면 번호', () => {
    expect(ids(byTitle([book(5, '하루'), book(4, '권 10'), book(3, '권 2'), book(2, '가을'), book(1, '하루')]))).toEqual([2, 3, 4, 1, 5])
  })
})

describe('찾기', () => {
  const books = [book(1, '난로', { labelIds: [1] }), book(2, '등대', { author: '의자 장인' }), book(3, '낡은 의자'), book(4, '의자'), book(5, '구름', { note: '의자', place: '의자 옆' })]
  it('제목 → 지은이 → 번역가 → 출판사 → 레이블. 메모 · 꽂힌 곳 · 주소는 찾지 않는다', () => {
    const more = [book(6, '섬', { publisher: '의자' }), book(7, '비', { translator: '의자' }), book(8, '눈', { exampleUrls: ['https://example.com/의자'], noteUrl: 'https://example.com/의자' })]
    expect(ids(findBooks('의자', [...books, ...more], labelsOf))).toEqual([4, 3, 2, 7, 6, 1])
  })
  it('한 줄은 한 번만, 빈 말이면 모두, 한 글자는 앞이 같을 때만', () => {
    expect(ids(findBooks('의자', [book(1, '의자', { author: '의자', labelIds: [1] })], labelsOf))).toEqual([1])
    expect(ids(findBooks('  ', books, labelsOf))).toEqual([1, 2, 3, 4, 5])
    expect(ids(findBooks('자', books, labelsOf))).toEqual([])
  })
})

describe('줄의 글', () => {
  it('43%: 읽는 중이고 쪽수와 지금 쪽이 모두 있을 때, 소수는 버린다', () => {
    const at = (page: number | null, pages: number | null) => stateText({ reading: true, page, pages, finished: '' })
    expect([at(13, 30), at(29, 100), at(0, 300), at(299, 300), at(300, 300)]).toEqual(['43%', '29%', '0%', '99%', '100%'])
    expect([at(null, 300), at(43, null), at(null, null)]).toEqual(['읽는 중', '읽는 중', '읽는 중'])
  })
  it('읽은 때는 적은 데까지', () => {
    expect(['2026', '2026-05', '2026-05-06'].map(dayText)).toEqual(['2026년', '2026년 5월', '2026년 5월 6일'])
    expect(stateText({ reading: false, page: 3, pages: 10, finished: '' })).toBe('다 읽음')
  })
  it('노트가 메모보다 먼저, 빈 칸은 자리를 두지 않는다', () => {
    expect(metaText(book(1, '가', { finished: '2026', place: '서재 둘째 칸', note: '메모', noteUrl: 'https://example.com/' }))).toBe('2026년 · 서재 둘째 칸 · 노트')
    expect(metaText(book(1, '가', { note: '메모' }))).toBe('다 읽음 · 메모')
    expect(metaText(book(1, '가'))).toBe('다 읽음')
  })
})

describe('가리키는 노트', () => {
  it('https와 Obsidian의 주소 복사만 연다. 저장된 줄이라도 다시 본다', () => {
    expect(noteLinkOf('')).toEqual({ kind: 'none' })
    expect(noteLinkOf('https://example.com/a b')).toEqual({ kind: 'web', href: 'https://example.com/a%20b', place: '' })
    const note = noteLinkOf(`obsidian://open?vault=Mock&file=${encodeURIComponent('독서/의자')}`)
    expect(note.kind === 'obsidian' && note.place).toBe('Mock · 독서/의자')
    for (const bad of ['javascript:alert(1)', 'obsidian://search?vault=Mock&query=x', 'vscode://file/tmp/a', 'file:///tmp/a', '글']) expect([bad, noteLinkOf(bad).kind]).toEqual([bad, 'blocked'])
  })
})

describe('예제 파일', () => {
  it('보이는 이름은 사이트나 파일 이름뿐이고 폴더가 없다. 저장된 줄이라도 다시 보고, 아니면 열지 않는다', () => {
    const got = exampleLinksOf(['https://example.com/a?token=marker', 'vscode://file/Users/marker/예제/시작.ts:3', 'obsidian://open?vault=Mock&file=marker/의자', 'javascript:alert(1)', 'file:///Users/marker'])
    expect(got.map((x) => x && [x.app, x.name])).toEqual([[null, 'example.com'], ['vscode', 'VS Code · 시작.ts'], ['obsidian', 'Obsidian · 의자'], null, null])
  })
  it('줄의 값이 목록이 아니면 없는 것으로 본다', () => {
    expect([toBook({ id: 1, exampleUrls: 'x' }, []).exampleUrls, toBook({ id: 1, exampleUrls: ['a', 3, null] }, []).exampleUrls]).toEqual([[], ['a']])
  })
})

describe('선언', () => {
  it.runIf(has('writer'))('captureReady가 없다 — 갈무리 보기에서는 덮개가 선다', () => {
    const screen = ASSEMBLY.screens.find((s) => s.id === 'library')
    expect([screen?.path, screen?.captureReady]).toEqual(['/gliam/writer/library', undefined])
    expect([isCaptureReady('/gliam/writer/library', ['/gliam/writer']), isCaptureReady('/gliam/writer/books', ['/gliam/writer'])]).toEqual([false, true])
  })
})
