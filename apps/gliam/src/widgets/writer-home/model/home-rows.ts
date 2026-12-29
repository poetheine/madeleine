import type { HomeReadRow } from '@schemas/home-reads'
import type { Book } from '../../../entities/book'
import type { Edit, Manifest, ManifestPost } from '../../../entities/manifest'
import { MASK } from '@madeleine/foundry/lib'

// 작가 홈의 줄 — 순수 함수 (docs/plan/plan-persona-home.md 4-3절). 제목 · 번호 · 상태 · 날짜까지만, 원고 본문과 고친 값은 싣지 않는다

export type BookManifest = { book: Book; manifest: Manifest }
type Show = { status: (status: string) => string; when: (iso: string) => string }

const postsOf = (m: Manifest): ManifestPost[] => m.groups.flatMap((g) => g.posts)
const no = (p: ManifestPost) => (p.brunch?.no != null ? String(p.brunch.no) : '')

// 붙든 책: 책 목록과 같은 차례
export function bookRows(books: Book[], manifests: BookManifest[], show: Show): HomeReadRow<'writer.books'>[] {
  return books.map((b, i) => {
    const m = manifests.find((x) => x.book.id === b.id)?.manifest
    return {
      id: i + 1,
      title: b.title,
      status: show.status(b.status),
      posts: m ? `글 ${postsOf(m).length}` : '',
      imported: b.importedAt ? `들여옴 ${show.when(b.importedAt)}` : '',
      fresh: b.fresh === null ? '' : b.fresh ? '파일과 같음' : '파일이 바뀜',
    }
  })
}

// 교정 기다림: 파일과 다른 칸마다 마지막 고침 하나, 최근 것부터. 어느 칸이 다른지는 서버의 답을 쓴다 — 책 화면의 안내와 수가 같다 (docs/security/security-book-drift.md BD1). 무엇을 고쳤나는 글 화면의 칸 이름으로
const FIELD_NAMES: Record<string, string> = { description: '메모', 'checks.facts': '사실 점검', 'checks.metaphor': '은유 점검', include: '책에 넣음' }

// masked: 갈무리 보기 — 매니페스트에서 못 찾은 대상의 날 글(post:<key> · group:<slug>)은 가림 글자로
export function editRows(sources: { book: Book; edits: Edit[]; manifest?: Manifest }[], masked = false): HomeReadRow<'writer.edits'>[] {
  return sources
    .flatMap(({ book, edits, manifest }) =>
      edits
        .filter((e) => e.differs)
        .map((e) => ({ id: e.id, post: targetName(e.target, manifest, masked), book: book.title, field: FIELD_NAMES[e.field] ?? e.field, at: e.at })),
    )
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.id - a.id)
}

// target: 'post:<key>' | 'group:<slug>'. 매니페스트에서 못 찾으면 target 그대로
function targetName(target: string, manifest: Manifest | undefined, masked: boolean): string {
  const cut = target.indexOf(':')
  const id = target.slice(cut + 1)
  const raw = masked ? MASK : target
  if (target.slice(0, cut) === 'group') return manifest?.groups.find((g) => g.slug === id)?.title ?? raw
  const post = manifest && postsOf(manifest).find((p) => p.key === id)
  return (post && [no(post), post.title].filter(Boolean).join(' ')) || raw
}

// 최근 발행: 발행일이 있는 글, 최근 것부터 (카드에 보이는 줄 수는 HOME_READS의 max)
export function publishedRows(manifests: BookManifest[]): HomeReadRow<'writer.posts'>[] {
  return manifests
    .flatMap(({ book, manifest }) => postsOf(manifest).flatMap((p) => (p.brunch?.published ? [{ post: p, book, published: p.brunch.published }] : [])))
    .sort((a, b) => Date.parse(b.published) - Date.parse(a.published))
    .map(({ post, book, published }, i) => ({ id: i + 1, no: no(post), title: post.title ?? '제목 없음', book: book.title, published }))
}
