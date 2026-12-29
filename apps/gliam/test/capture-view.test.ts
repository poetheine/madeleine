// 갈무리 보기의 순수한 부분 시험 가운데 작가 화면 코드(apps/gliam/src)를 부르는 줄 (이슈 #103 · docs/plan/plan-capture-safe.md 정한 것 4 · 5 · 6, docs/plan/plan-gliam-app.md 7절 10).
// 나머지는 apps/core/test/capture-view.test.ts. 값은 모두 지어낸 것이다
import { isPublicGroup, isPublicPost, MASK } from '../../../packages/foundry/src/shared/lib/capture'
import type { Book } from '../src/entities/book'
import { mockGroup, mockManifest, mockPost, type Manifest, type ManifestGroup, type ManifestPost } from '../src/entities/manifest'
import { editRows } from '../src/widgets/writer-home'

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (v: unknown) => { toBe: (x: unknown) => void; toEqual: (x: unknown) => void; not: { toBe: (x: unknown) => void } }

describe('공개 규칙 (정한 것 4 · 5)', () => {
  const post = (key: string, title: string, brunch: ManifestPost['brunch']): ManifestPost => ({ key, title, episode: null, brunch, file: 'docs/x.md', authorship: 'author', description: '지어낸 메모' })
  const up = post('up-1', '지어낸 공개 글', { no: 77, url: 'https://brunch.example/@someone/77', published: '2026-01-02T03:04:05Z', fileName: 'Brunch_20260102-120405.md', fixed: false })
  const down = post('down-1', '지어낸 비공개 글', null)
  it('올라간 글은 제목 · 번호 · 발행 시각 그대로, 주소 · 파일 · 메모는 목업', () => {
    expect(isPublicPost(up)).toBe(true)
    const m = mockPost(up, 11)
    expect(m.title).toBe('지어낸 공개 글')
    expect(m.brunch?.no).toBe(77)
    expect(m.brunch?.published).toBe('2026-01-02T03:04:05Z')
    expect(m.brunch?.url.includes('someone')).toBe(false)
    expect(m.file).not.toBe('docs/x.md')
    expect(m.description).not.toBe('지어낸 메모')
  })
  it('brunch가 있어도 발행 시각이 비면 공개로 치지 않는다 (제목 목업)', () => {
    const noDate = post('nodate-1', '지어낸 발행 전 글', { no: 78, url: 'https://brunch.example/@someone/78', published: null, fileName: null, fixed: false })
    expect(isPublicPost(noDate)).toBe(false)
    expect(mockPost(noDate, 11).title).not.toBe('지어낸 발행 전 글')
    expect(mockPost(noDate, 11).brunch?.no).toBe(78)
  })
  it('안 올라간 글은 제목도 목업 · 같은 씨앗이면 같은 값', () => {
    expect(isPublicPost(down)).toBe(false)
    expect(mockPost(down, 11).title).not.toBe('지어낸 비공개 글')
    expect(mockPost(down, 11).title).toBe(mockPost(down, 11).title)
  })
  it('url이 있는 묶음 이름만 그대로, 책 제목 · 엮은이는 목업', () => {
    const g = (title: string, url: string | null): ManifestGroup => ({ title, kind: 'magazine', slug: title, url, include: true, posts: [up, down] })
    expect(isPublicGroup(g('a', 'https://brunch.example/magazine/a'))).toBe(true)
    expect(mockGroup(g('지어낸 공개 묶음', 'https://brunch.example/magazine/a'), 3, 0).title).toBe('지어낸 공개 묶음')
    expect(mockGroup(g('지어낸 비공개 묶음', null), 3, 1).title).not.toBe('지어낸 비공개 묶음')
    const manifest: Manifest = { title: '지어낸 책', credit: '지어낸 사람 엮음', groups: [g('지어낸 비공개 묶음', null)] }
    const mm = mockManifest(manifest, 3)
    expect(mm.title).not.toBe('지어낸 책')
    expect(mm.credit).not.toBe('지어낸 사람 엮음')
  })
})

describe('교정 기다림의 못 찾은 대상', () => {
  const book = { id: 'made-up', title: '지어낸 책' } as Book
  const edit = (target: string) => ({ id: 1, at: '2026-01-01T00:00:00Z', bookId: 'made-up', target, field: 'description', before: null, after: null, settledAt: null, outcome: null, differs: true as const })
  it('켬이면 post:<key> · group:<slug> 날 글 대신 가림 글자', () => {
    expect(editRows([{ book, edits: [edit('post:made-up-key')] }], true)[0].post).toBe(MASK)
    expect(editRows([{ book, edits: [edit('group:made-up-slug')] }], true)[0].post).toBe(MASK)
    expect(editRows([{ book, edits: [edit('post:made-up-key')] }])[0].post).toBe('post:made-up-key')
  })
})
