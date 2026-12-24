import { PUBLIC } from '@madeleine/db/user-folder'
import type { LigandAdapter } from '@madeleine/ligand'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { BookNotices, HowToImport, STATUS_LABELS, useBooks } from '../../../entities/book'
import {
  AUTHORSHIP_LABELS,
  CHECK_LABELS,
  getManifest,
  isLocked,
  KIND_LABELS,
  mockManifest,
  patchGroup,
  postPath,
  type Manifest,
  type ManifestGroup,
  type ManifestPost,
} from '../../../entities/manifest'
import { useFetch } from '@madeleine/foundry/api'
import { formatKst, MASK, useMock } from '@madeleine/foundry/lib'
import { Card, DataTable, Loadable, ReadFailed, Reads, NO_CELLS, useCells, type Column } from '@madeleine/foundry/ui'
import { useCaptureLink } from '@madeleine/foundry/capture-view'
import { MockToggle } from '@madeleine/foundry/mock-toggle'
import { PostViews } from './PostViews'

// 책의 글 목록 (<앞머리>/books/<책>/posts, 이슈 #162 걸음 2에서 책 주소에서 옮김): 매니페스트 요약 카드 + 묶음별 글 목록.
// 브런치 글 주소는 링크로 걸지 않는다 (로그인하지 않은 열람은 조회수를 올린다). 번호만 보이고 주소는 title로
// 제목을 누르면 글 화면(ligand 폼)으로 (spec-gliam-forms 8절)
const checkText = (p: ManifestPost) =>
  [p.checks?.facts && `사실 ${CHECK_LABELS[p.checks.facts]}`, p.checks?.metaphor && `은유 ${CHECK_LABELS[p.checks.metaphor]}`].filter(Boolean).join(' · ')

// 글 고리: 갈무리 보기에서는 href에 책 id · 글 key가 없게 (features/capture-view)
function PostLink({ bookId, post }: { bookId: string; post: ManifestPost }) {
  return (
    <Link className="sentence" {...useCaptureLink()(postPath(bookId, post))}>
      {post.title ?? '제목 없음'}
    </Link>
  )
}

// 늘 보이는 칸은 제목 · 상태 · 메모. 나머지는 그 책의 글에 값이 하나라도 있을 때만 (docs/spec/spec-first-book.md).
// 점검은 빈 점검표({ facts: null, … })도 값으로 친다 — 점검하는 책이라는 뜻이다
const FILLED: Record<string, (p: ManifestPost) => boolean> = {
  no: (p) => p.brunch?.no != null,
  episode: (p) => p.episode != null,
  published: (p) => !!p.brunch?.published,
  authorship: (p) => p.authorship != null,
  parts: (p) => !!p.authorParts?.length,
  file: (p) => !!p.file,
  lock: (p) => p.authorship != null || !!p.correction, // 판정도 교정도 없는 글의 "잠김"은 뜻이 없다
  checks: (p) => p.checks != null,
}
export const columnsFor = (bookId: string, posts: ManifestPost[]) => postColumns(bookId).filter((c) => !Object.hasOwn(FILLED, c.key) || posts.some(FILLED[c.key]))

const postColumns = (bookId: string): Column<ManifestPost>[] => [
  { key: 'no', header: '번호', render: (p) => <span title={p.brunch?.url}>{p.brunch?.no ?? '-'}</span>, align: 'right' },
  { key: 'episode', header: '회차', render: (p) => p.episode ?? '', align: 'right' },
  {
    key: 'title',
    header: '제목',
    render: (p) => <PostLink bookId={bookId} post={p} />,
  },
  {
    key: 'state',
    header: '상태',
    render: (p) => (p.brunch?.published ? <span title={formatKst(p.brunch.published)}>발행</span> : <span className="muted">미발행</span>),
  },
  { key: 'published', header: '발행', render: (p) => formatKst(p.brunch?.published) },
  {
    key: 'authorship',
    header: '판정',
    render: (p) => <span className={`authorship authorship--${p.authorship}`}>{AUTHORSHIP_LABELS[p.authorship] ?? p.authorship}</span>,
  },
  { key: 'parts', header: '작가 부분', render: (p) => p.authorParts?.join(' · ') ?? '' },
  { key: 'file', header: '원고 파일', render: (p) => (p.file ? <code>{p.file}</code> : <span className="muted">아직</span>) },
  { key: 'lock', header: '잠금', render: (p) => (isLocked(p) ? '잠김' : <span className="muted">풀림</span>) },
  { key: 'checks', header: '점검', render: (p) => checkText(p) || <span className="muted">-</span> },
  { key: 'memo', header: '메모', render: (p) => (p.description ? <span title={p.description}>있음</span> : '') },
]

function count<T>(items: T[], key: (item: T) => string) {
  const out: Record<string, number> = {}
  for (const item of items) out[key(item)] = (out[key(item)] ?? 0) + 1
  return out
}

function Summary({ manifest, groups }: { manifest: Manifest; groups: ManifestGroup[] }) {
  const posts = groups.flatMap((g) => g.posts)
  const byAuthorship = count(posts.filter((p) => p.authorship != null), (p) => p.authorship)
  return (
    <div className="cards">
      <Card title="묶음">
        <p className="big">{groups.length}</p>
        <p className="muted">전체 {manifest.groups.length} · 책에 넣을 묶음 {manifest.groups.filter((g) => g.include).length}</p>
      </Card>
      <Card title="글">
        <p className="big">{posts.length}</p>
        <p className="muted">원고 파일 있음 {posts.filter((p) => p.file).length}{posts.some(FILLED.lock) && ` · 잠김 ${posts.filter(isLocked).length}`}</p>
      </Card>
      {Object.keys(byAuthorship).length > 0 && (
        <Card title="판정">
          {Object.entries(byAuthorship).map(([k, n]) => (
            <p key={k}>
              {AUTHORSHIP_LABELS[k] ?? k} <strong>{n}</strong>
            </p>
          ))}
        </Card>
      )}
      {manifest.groups.some((g) => g.posts.some(FILLED.parts)) && (
        <Card title="작가 부분이 있는 글">
          {['도움말', '요청 원문', '하이라이트'].map((part) => (
            <p key={part}>
              {part} <strong>{posts.filter((p) => p.authorParts?.includes(part)).length}</strong>
            </p>
          ))}
        </Card>
      )}
    </div>
  )
}

// 묶음 머리의 "책에 넣음": 다른 폼과 같은 ligand 어댑터의 checkbox 칸. 칸을 받기 전과 못 받았을 때는 글로 보인다 (shared/ui/cells.tsx)
function GroupInclude({ bookId, group, cells, onChanged }: { bookId: string; group: ManifestGroup; cells: LigandAdapter | null; onChanged: () => void }) {
  const { seed } = useMock()
  const mocked = seed !== null // 목업 표시 중에는 고치지 못하게
  const Checkbox = cells?.cells.checkbox
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const slug = group.slug
  if (!slug) return null
  return (
    <span className="group-include" title={PUBLIC ? '책에 넣을지 (DB에 저장된다. 책 화면의 “고친 것을 파일에 적기”로 파일에도 적는다)' : '책에 넣을지 (화면에서 고침 → 파일에는 책 화면의 “고친 것을 파일에 적기”로)'}>
      {Checkbox && (
        <Checkbox
          schema={{ key: 'include', label: `${group.title ?? (mocked ? MASK : slug)} 책에 넣음`, type: 'checkbox', disabled: busy || mocked }}
          value={group.include ?? false}
          onChange={async (next) => {
            setBusy(true)
            setError(null)
            try {
              await patchGroup(bookId, slug, next)
              onChanged()
            } catch (e) {
              setError(e instanceof Error ? e.message : String(e))
            } finally {
              setBusy(false)
            }
          }}
        />
      )}
      {Checkbox || group.include ? '책에 넣음' : '책에 안 넣음'}
      {error && <span className="error"> {error}</span>}
    </span>
  )
}

function Group({ bookId, group, columns, cells, onChanged }: { bookId: string; columns: Column<ManifestPost>[]; group: ManifestGroup; cells: LigandAdapter | null; onChanged: () => void }) {
  return (
    <section className="manifest-group">
      <h3 className="section-title">
        {group.title ?? <span className="muted">(이름 없음)</span>}
        <span className="manifest-group__meta">
          {KIND_LABELS[group.kind] ?? group.kind} · {group.posts.length}편
        </span>
        <GroupInclude bookId={bookId} group={group} cells={cells} onChanged={onChanged} />
      </h3>
      {group.description && <p className="muted">{group.description}</p>}
      {group.posts.length ? (
        <DataTable columns={columns} rows={group.posts} rowKey={(p) => p.key} />
      ) : (
        <p className="muted">글 없음</p>
      )}
    </section>
  )
}

export function BookPage() {
  const { bookId = '' } = useParams()
  const books = useBooks()
  const book = books.state.status === 'ready' ? books.state.data.books.find((b) => b.id === bookId) : undefined
  // 매니페스트가 없는 책은 묻지 않는다. 목록을 읽는 동안은 기다린다 (목록을 못 읽었으면 그냥 묻는다)
  const listing = books.state.status === 'loading'
  const skip = book !== undefined && !book.hasManifest
  const manifest = useFetch(
    () => (listing ? new Promise<null>(() => undefined) : skip ? Promise.resolve(null) : getManifest(bookId)),
    [bookId, listing, skip],
    books.state.status === 'error' && books.state.unreachable, // 책 목록이 돌아오면 저절로 다시 읽는다
  )
  const [onlyIncluded, setOnlyIncluded] = useState(true)
  const { cells, failed } = useCells(['checkbox'], !skip)
  const { seed } = useMock()
  // 화면 글에 찍히는 책 id: 갈무리 보기에서는 가림 글자 (주소에 쓰는 bookId는 그대로)
  const shownId = seed !== null ? MASK : bookId
  const changed = () => {
    books.reload() // 목록을 기다렸다가 매니페스트도 다시 읽는다 (listing)
  }

  return (
    <div className="page">
      <header className="page__head">
        <h2>
          {book?.title ?? shownId}
          {book && <span className="page__sub">{STATUS_LABELS[book.status] ?? book.status} · v{book.version}</span>}
        </h2>
        <div className="page__actions">
          {!skip && <PostViews bookId={bookId} now="table" />}
          {!skip && (
            <label className="checkbox">
              <input type="checkbox" checked={onlyIncluded} onChange={(e) => setOnlyIncluded(e.target.checked)} /> 책에 넣을 묶음만
            </label>
          )}
          <MockToggle />
          <button type="button" onClick={changed}>
            새로 보기
          </button>
        </div>
      </header>
      {skip ? (
        <p className="muted">
          {book?.manifest ? (
            <>
              매니페스트를 아직 DB로 들여오지 않았다 → <HowToImport shownId={shownId} />
            </>
          ) : (
            <>
              이 책에는 매니페스트가 없다. 매니페스트를 두면 <code>books.json</code>의 <code>manifest</code>에 파일 이름을 적는다
            </>
          )}
        </p>
      ) : (
        <Reads states={[books.state, manifest.state]}>
          <ReadFailed state={books.state} what="책 목록을" />
          <Loadable state={manifest.state} what="글 목록을">
            {(real) => {
              if (!real) return null
              const data = seed !== null ? mockManifest(real, seed) : real
              const groups = onlyIncluded ? data.groups.filter((g) => g.include) : data.groups
              const columns = columnsFor(bookId, data.groups.flatMap((g) => g.posts))
              return (
                <>
                  {book && <BookNotices book={book} shownId={shownId} />}
                  <p className="muted">
                    {data.credit && <>{data.credit} · </>}
                    {data.description}
                    {data.source && <> · 수집 {Object.values(data.source).map((v) => formatKst(v)).join(' / ')}</>}
                  </p>
                  <Summary manifest={data} groups={groups} />
                  {failed && (
                    <p className="error" role="alert">
                      {NO_CELLS}
                    </p>
                  )}
                  {groups.map((g, i) => (
                    <Group key={g.slug ?? `${g.kind}-${i}`} bookId={bookId} group={g} columns={columns} cells={cells} onChanged={changed} />
                  ))}
                </>
              )
            }}
          </Loadable>
        </Reads>
      )}
    </div>
  )
}
