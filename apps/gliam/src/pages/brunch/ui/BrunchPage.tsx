import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import {
  AUTHORSHIP_LABELS,
  getManifest,
  groupId,
  KIND_LABELS,
  mockManifest,
  postPath,
  type ManifestGroup,
  type ManifestPost,
} from '../../../entities/manifest'
import { useCaptureLink } from '@madeleine/foundry/capture-view'
import { MockToggle } from '@madeleine/foundry/mock-toggle'
import { useFetch } from '@madeleine/foundry/api'
import { postsPath, writerPath } from '../../../shared/lens'
import { BRUNCH_BOOK } from '../../../shared/config'
import { formatKst, MASK, useMock } from '@madeleine/foundry/lib'
import { DataTable, Loadable, type Column } from '@madeleine/foundry/ui'

// Brunch 작업 공간 (깊이 2): 같은 매니페스트를 발행처(온라인) 쪽에서 본다 — 매거진 · 브런치북 단위
// 고치기는 Books 쪽 글 목록 · 글 화면에서. 여기는 읽기만
// 브런치 글 주소는 링크로 걸지 않는다 (로그인하지 않은 열람은 조회수를 올린다)
// 갈무리 보기에서는 href에 묶음 slug · 책 id가 없게 (features/capture-view)
function PrivateLink({ to, children }: { to: string; children: ReactNode }) {
  return <Link {...useCaptureLink()(to)}>{children}</Link>
}

const groupColumns: Column<{ group: ManifestGroup; id: string }>[] = [
  { key: 'title', header: '이름', render: ({ group, id }) => <PrivateLink to={writerPath(`/brunch/${id}`)}>{group.title ?? '(이름 없음)'}</PrivateLink> },
  { key: 'kind', header: '종류', render: ({ group }) => KIND_LABELS[group.kind] ?? group.kind },
  { key: 'posts', header: '글', render: ({ group }) => group.posts.length, align: 'right' },
  {
    key: 'latest',
    header: '마지막 발행',
    render: ({ group }) => formatKst(group.posts.map((p) => p.brunch?.published ?? '').sort().at(-1) || null),
  },
  { key: 'include', header: '책에 넣음', render: ({ group }) => (group.include ? '넣음' : <span className="muted">-</span>) },
]

const postColumns = (book: string): Column<ManifestPost>[] => [
  { key: 'no', header: '번호', render: (p) => <span title={p.brunch?.url}>{p.brunch?.no ?? '-'}</span>, align: 'right' },
  { key: 'title', header: '제목', render: (p) => <PrivateLink to={postPath(book, p)}>{p.title ?? '제목 없음'}</PrivateLink> },
  { key: 'published', header: '발행', render: (p) => formatKst(p.brunch?.published) },
  { key: 'authorship', header: '판정', render: (p) => <span className={`authorship authorship--${p.authorship}`}>{AUTHORSHIP_LABELS[p.authorship] ?? p.authorship}</span> },
  { key: 'parts', header: '작가 부분', render: (p) => p.authorParts?.join(' · ') ?? '' },
]

export const BrunchPage = () =>
  BRUNCH_BOOK ? (
    <Brunch book={BRUNCH_BOOK} />
  ) : (
    <div className="page">
      <p className="muted">발행한 글을 들여오는 길이 아직 없다</p>
    </div>
  )

function Brunch({ book }: { book: string }) {
  const { groupId: wanted } = useParams()
  const manifest = useFetch(() => getManifest(book), [book])
  const { seed } = useMock()
  return (
    <div className="page">
      <Loadable state={manifest.state}>
        {(real) => {
          const data = seed !== null ? mockManifest(real, seed) : real
          const rows = data.groups.map((group, i) => ({ group, id: groupId(group, i) }))
          const picked = wanted ? rows.find((r) => r.id === wanted) : undefined
          return (
            <>
              <header className="page__head">
                <h2>
                  {picked ? (picked.group.title ?? '(이름 없음)') : '브런치'}
                  <span className="page__sub">
                    {picked
                      ? `${KIND_LABELS[picked.group.kind] ?? picked.group.kind} · ${picked.group.posts.length}편`
                      : `매거진 · 브런치북 ${rows.length}개 · 글 ${rows.reduce((n, r) => n + r.group.posts.length, 0)}편`}
                  </span>
                </h2>
                <div className="page__actions">
                  <MockToggle />
                  <button type="button" onClick={manifest.reload}>
                    새로 보기
                  </button>
                </div>
              </header>
              <p className="muted">
                발행처(온라인) 쪽에서 본 글 목록. 원천은 <PrivateLink to={postsPath(book)}>{data.title}</PrivateLink> 매니페스트 · 고치기는 책의 글 목록과 글 화면에서
              </p>
              {wanted && !picked ? (
                <p className="error">이 묶음을 찾지 못함: {seed !== null ? MASK : wanted}</p>
              ) : picked ? (
                <>
                  {picked.group.description && <p className="muted">{picked.group.description}</p>}
                  <DataTable columns={postColumns(book)} rows={picked.group.posts} rowKey={(p) => p.key} />
                </>
              ) : (
                <DataTable columns={groupColumns} rows={rows} rowKey={(r) => r.id} />
              )}
            </>
          )
        }}
      </Loadable>
    </div>
  )
}
