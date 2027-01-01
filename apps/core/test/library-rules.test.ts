// 책장의 서버 규칙 (이슈 #211, docs/spec/spec-bookshelf.md 3-1 · 3-4절, docs/security/security-bookshelf.md BS1 · BS3) — DB 없이. 책 · 볼트는 지어낸 것이다
import { describe, expect, it } from 'vitest'
import { loadPages, writableFields } from '../../../packages/db/src/data'
import { EditError } from '../../../packages/db/src/edit-error'
import { TABLE_RULES } from '../../../packages/db/src/keywords'
import { checkLibraryValues, noteUrlOf } from '../../../packages/db/src/library'
import { HOLDING_TABLES } from '../../../packages/db/src/situation-into'
import { DATA_TABLES, editLogOf, portalEdits, QUIET_ERROR_TABLES, TABLE_APPS } from '../../../packages/db/src/tables/index'

const T = 'portal.library'
// 고친 뒤의 값. 거절이면 'no'
const put = (values: object, before: object | null = { title: '목업', pages: null, page: null }) => {
  try {
    return checkLibraryValues({ ...values }, before as Record<string, unknown> | null)
  } catch (e) {
    if (e instanceof EditError && e.status === 400) return 'no'
    throw e
  }
}
const note = (file: string) => `obsidian://open?vault=Mock&file=${file}`

describe('등록', () => {
  it('다섯 자리에 모두 있고, 상황에 담는 표가 아니다', () => {
    expect([Object.hasOwn(DATA_TABLES, T), TABLE_APPS[T], editLogOf(T) === portalEdits, typeof TABLE_RULES[T], QUIET_ERROR_TABLES.has(T), HOLDING_TABLES.has(T)]).toEqual([true, 'gliam', true, 'function', true, false])
  })
  it('쓸 수 있는 칸은 화면의 열다섯 칸과, 화면의 칸이 아닌 ISBN이다. 키워드는 아직 없다', () => {
    const { pages, errors } = loadPages()
    expect(errors).toEqual([])
    expect([...writableFields(pages, T)].sort()).toEqual(['author', 'coverColor', 'exampleUrls', 'finished', 'inkColor', 'isbn', 'labelIds', 'note', 'noteUrl', 'page', 'pages', 'place', 'publisher', 'status', 'title', 'translator'])
  })
})

describe('ISBN', () => {
  it('빈칸과 붙임표를 떼고, 978 · 979의 13자리이며 끝자리의 셈이 맞는 것만. 까닭에 값이 없다', () => {
    for (const [raw, kept] of [['', ''], [null, ''], ['978-0-00-000000-2', '9780000000002'], [' 9790000000001 ', '9790000000001'], ['9780000000003', 'no'], ['978000000000', 'no'], ['9770000000003', 'no'], ['0000000000', 'no'], ['9780000000002a', 'no']] as const) {
      const got = put({ isbn: raw })
      expect([raw, got === 'no' ? 'no' : got.isbn]).toEqual([raw, kept])
    }
    expect(() => checkLibraryValues({ isbn: '9780000000003' }, null)).toThrow(/^(?!.*978000)/)
  })
})

describe('색', () => {
  it('#과 여섯 자만 소문자로. 까닭에 값이 없다', () => {
    for (const key of ['coverColor', 'inkColor']) {
      for (const [raw, kept] of [['', ''], [null, ''], [' #1F63E0 ', '#1f63e0'], ['#fff', 'no'], ['1f63e0', 'no'], ['red', 'no'], ['var(--x)', 'no'], ['#1f63e0;', 'no'], [['#1f63e0', 'x'], 'no']] as const) {
        const got = put({ [key]: raw }, { coverColor: '#ffffff' })
        expect([key, raw, got === 'no' ? 'no' : got[key]]).toEqual([key, raw, kept])
      }
    }
    expect(() => checkLibraryValues({ title: '목업', coverColor: 'marker' }, null)).toThrow(/^(?!.*marker).*바탕색/)
  })
  it('글자색은 바탕색과 함께만. 바탕만 지우는 것도 거절하고, 색과 상관없는 고침은 그대로 된다', () => {
    const both = { coverColor: '#ffffff', inkColor: '#000000' }
    expect([put({ inkColor: '#000000' }, { coverColor: '', inkColor: '' }), put({ inkColor: '#000000' }, null), put({ coverColor: '' }, both)]).toEqual(['no', 'no', 'no'])
    expect([put({ inkColor: '#1c2b5a' }, both), put({ coverColor: '', inkColor: '' }, both), put({ inkColor: '' }, both), put({ author: '서단추' }, { inkColor: '#000000', coverColor: '' })]).toEqual([{ inkColor: '#1c2b5a' }, { coverColor: '', inkColor: '' }, { inkColor: '' }, { author: '서단추' }])
  })
})

describe('노트의 주소', () => {
  it('빈 글 · http(s) · obsidian://open만. 다시 짠 주소를 준다', () => {
    const cases: [string, string | null][] = [
      ['', ''],
      ['  ', ''],
      ['HTTPS://Example.com/a b', 'https://example.com/a%20b'],
      ['http://example.com', 'http://example.com/'],
      [note('독서/의자'), note(encodeURIComponent('독서/의자'))],
      [note('a%2Fb%23.c'), note('a%2Fb%23.c')], // 머리말은 조각이 아니다
      [note('a.b/c.d'), note('a.b%2Fc.d')],
      [note('.obsidian/app'), null],
      [note('.obsidian%2Fapp'), null],
      [note('a/.b/c'), null],
      [note('a/.b%23c'), null],
      [note('a/../b'), null],
      ['obsidian://search?vault=Mock&query=a', null],
      ['vscode://file/a/b.md', null],
      ['javascript:void(0)', null],
      ['file:///a', null],
      ['그냥 글', null],
    ]
    for (const [raw, href] of cases) expect([raw, noteUrlOf(raw)?.href ?? null]).toEqual([raw, href])
    expect(noteUrlOf(note('%EA%B0%80%20%2B/b%23c'))).toMatchObject({ kind: 'obsidian', vault: 'Mock', file: '가 +/b#c' })
  })
  it('2000자까지. 다시 짜서 길어진 것도 잰다', () => {
    const web = (n: number) => 'https://example.com/'.padEnd(n, 'q')
    expect([noteUrlOf(web(2000))?.href.length, noteUrlOf(web(2001))]).toEqual([2000, null])
    expect([noteUrlOf(note('가'.repeat(200)))?.kind, noteUrlOf(note('가'.repeat(300)))]).toEqual(['obsidian', null])
    expect(noteUrlOf(`https://example.com/${'가'.repeat(300)}`)).toBe(null)
  })
  it('까닭에 받은 주소가 없다', () => {
    expect(() => checkLibraryValues({ noteUrl: note('.zzz') }, null)).toThrow('제목는 비울 수 없다')
    expect(() => checkLibraryValues({ noteUrl: note('.zzz') }, { title: '목업' })).toThrow(/^노트의 주소는 https나 Obsidian의 주소 복사로 적는다$/)
  })
})

describe('칸', () => {
  it('글: 앞뒤를 다듬고 길이와 보이지 않는 글자를 본다', () => {
    expect(put({ title: ' 목업 책 ' }, null)).toEqual({ title: '목업 책' })
    expect([put({}, null), put({ title: '  ' }), put({ title: '가\n나' }), put({ author: `가${String.fromCharCode(0x200b)}` })]).toEqual(['no', 'no', 'no', 'no'])
    for (const [key, max] of [['title', 200], ['author', 200], ['place', 200], ['note', 500]] as const) expect([key, put({ [key]: '😀'.repeat(max) }) !== 'no', put({ [key]: '가'.repeat(max + 1) })]).toEqual([key, true, 'no'])
    expect(put({ note: '한 줄\r\n두 줄' })).toEqual({ note: '한 줄\n두 줄' })
  })
  it('읽기는 둘뿐이고 비면 다 읽음', () => {
    expect([put({ status: '' }), put({ status: 'reading' }), put({ status: 'done' })]).toEqual([{ status: 'read' }, { status: 'reading' }, 'no'])
  })
  it('쪽: 폭, 그리고 한 칸씩 고칠 때도 지금 쪽이 쪽수를 넘지 않는다', () => {
    const at = (values: object, before: object = {}) => put(values, { title: '목업', pages: null, page: null, ...before }) !== 'no'
    expect([at({ pages: 1 }), at({ pages: 99999 }), at({ page: 0 }), at({ page: 99999 }), at({ pages: null, page: null })]).toEqual([true, true, true, true, true])
    expect([at({ pages: 0 }), at({ pages: 100000 }), at({ page: 100000 }), at({ pages: 10, page: 11 })]).toEqual([false, false, false, false])
    expect([at({ page: 300 }, { pages: 300 }), at({ page: 301 }, { pages: 300 }), at({ pages: 99 }, { page: 100 }), at({ pages: null }, { pages: 300, page: 100 })]).toEqual([true, false, false, true])
    expect(put({ status: 'read' }, { title: '목업', pages: 300, page: 100 })).toEqual({ status: 'read' }) // 지금 쪽을 지우지 않는다
  })
  it('다 읽은 때: 해 · 달 · 날 가운데 아는 만큼, 있는 날만', () => {
    for (const s of ['', '2026', '2026-05', '2026-05-16', '2024-02-29']) expect(put({ finished: s })).toEqual({ finished: s })
    for (const s of ['2026-02-30', '2026-02-29', '2026-13', '2026-00', '2026-05-00', '2026-5', '26', '2026.05', '올해']) expect([s, put({ finished: s })]).toEqual([s, 'no'])
  })
})
