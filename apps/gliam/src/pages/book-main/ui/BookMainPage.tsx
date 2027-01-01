import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { keyBlocked, useFetch } from '@madeleine/foundry/api'
import { useCaptureLink } from '@madeleine/foundry/capture-view'
import { errorReason, formatKst, isPublicPost, MASK, useMock } from '@madeleine/foundry/lib'
import { MockToggle } from '@madeleine/foundry/mock-toggle'
import { CaptureHidden, DataTable, Loadable, ReadFailed, Reads, type Column } from '@madeleine/foundry/ui'
import { BookNotices, HowToImport, STATUS_LABELS, useBooks, type BookList } from '../../../entities/book'
import { SetCards, setsOfBook, useHidesSets, useSets } from '../../../entities/character-set'
import { getDashboard, mockDashboard, postFinder, troubleOf, type Dashboard, type DashboardAnswer, type DashPost, type PostRef } from '../../../entities/dashboard'
import { getManifest, groupId, isLocked, KIND_LABELS, mockManifest, postPath, type Manifest, type ManifestGroup, type ManifestPost } from '../../../entities/manifest'
import { BRUNCH_BOOK } from '../../../shared/config'
import { postsPath, setPath, writerPath } from '../../../shared/lens'
import { Closed, MadeFiles, madeOf, NewSet, useBringIn, useWriteBack } from '../../../widgets/book-files'
import { Choices } from './Choices'
import { AuthorTurn, Checks, Facts, Gates, IssueHost, Items, Posts, Section } from './Progress'
import './book-main.css'

// 책별 메인 (이슈 #162 걸음 2, docs/plan/plan-writing-environment.md 5-1절): 다음에 할 것이 위, 그 아래 진척 · 관문 · 글 · 세트 · 재료가 된 매거진.
// 자료 넷이 따로 온다: 책 목록(제목 · 상태) · 매니페스트(DB 사본) · 진척 파일 · 세트 목록. 하나가 없거나 틀려도 나머지는 선다. 앱 서버에 닿지 못하면 안내 하나만 (foundry의 Reads). 쓰는 것은 단추 셋(파일에서 다시 들이기 · 고친 것을 파일에 적기 · 세트 만들기)뿐이다

type Post = { post: ManifestPost; group: ManifestGroup }
/** 책에 실을 글: "책에 넣음"인 묶음의 글. 고른 묶음이 하나도 없으면 매니페스트의 글 모두 */
function postsInBook(m: Manifest): Post[] {
  const picked = m.groups.filter((g) => g.include)
  return (picked.length ? picked : m.groups).flatMap((group) => group.posts.map((post) => ({ post, group })))
}

// 책 · 글 · 묶음 고리: 갈무리 보기에서는 href에 식별자가 없게
const PrivateLink = ({ to, children }: { to: string; children: ReactNode }) => <Link {...useCaptureLink()(to)}>{children}</Link>

// 책마다 새로 선다 — 앞 책의 들인 결과와 적던 세트 이름이 옆 책에 남지 않게
export function BookMainPage() {
  const { bookId = '' } = useParams()
  return <BookMain key={bookId} bookId={bookId} />
}

function BookMain({ bookId }: { bookId: string }) {
  const books = useBooks()
  const { seed, on } = useMock()
  const sets = useSets(on)
  const listing = books.state.status === 'loading'
  const book = books.state.status === 'ready' ? books.state.data.books.find((b) => b.id === bookId) : undefined
  const unknown = books.state.status === 'ready' && !book
  // 없다고 아는 것은 묻지 않는다. 목록을 읽는 동안은 기다린다 (목록을 못 읽었으면 그냥 묻는다)
  const ask = <T,>(need: boolean, load: () => Promise<T>, none: T) => (listing ? new Promise<T>(() => undefined) : need ? load() : Promise.resolve(none))
  const booksLost = books.state.status === 'error' && !!books.state.unreachable // 책 목록이 돌아오면 아래 둘도 저절로 다시 읽는다
  const wantManifest = !unknown && (book?.hasManifest ?? true)
  const wantDashboard = !unknown && (book ? !!book.hasDashboard : true)
  const manifest = useFetch(() => ask<Manifest | null>(wantManifest, () => getManifest(bookId), null), [bookId, listing, wantManifest], booksLost)
  const dashboard = useFetch(() => ask<DashboardAnswer>(wantDashboard, () => getDashboard(bookId), { state: 'none' }), [bookId, listing, wantDashboard], booksLost)

  const shownId = seed !== null ? MASK : bookId
  const real = manifest.state.status === 'ready' ? manifest.state.data : null
  const m = useMemo(() => real && (seed !== null ? mockManifest(real, seed) : real), [real, seed])
  const answer = dashboard.state.status === 'ready' ? dashboard.state.data : null
  const d = useMemo(() => {
    if (answer?.state !== 'ok') return null
    if (seed === null) return answer.dashboard
    // 공개된 글의 제목은 매니페스트의 것으로 — 진척 파일의 제목은 다를 수 있다
    const open = new Map((real?.groups ?? []).flatMap((g) => g.posts).filter(isPublicPost).map((p) => [p.key, p.title]))
    return mockDashboard(answer.dashboard, seed, (key) => open.get(key) ?? null)
  }, [answer, real, seed])

  const reload = () => {
    sets.reload()
    books.reload() // 목록을 기다렸다가 매니페스트와 진척도 다시 읽는다 (listing)
  }
  // 다시 읽는 동안에도 단추와 결과가 그대로 서 있게 마지막 목록을 쓴다
  const last = useRef<BookList | null>(null)
  if (books.state.status === 'ready') last.current = books.state.data
  const closed = last.current?.closed
  const known = last.current?.books.find((b) => b.id === bookId)
  const bring = useBringIn(known ? [known] : [], reload, closed, () => back.hush())
  const hidesSets = useHidesSets(known && !!known.noSet, sets.state, bookId)
  const title = useRef<HTMLHeadingElement>(null)
  const back = useWriteBack(bookId, closed, reload, title, bring.clear)
  const made = madeOf(useLocation().state)
  const navigate = useNavigate()
  // 만들 때 못 들인 책을 그 뒤에 들였으면 "들이지 못했다"를 거둔다
  const late = made?.id === bookId && made.imported === false && book?.fresh === true
  useEffect(() => {
    if (late) navigate('.', { replace: true, state: { made: { ...made, imported: true } } })
  }, [late])
  const reads = [books.state, ...(wantManifest ? [manifest.state] : []), ...(wantDashboard ? [dashboard.state] : []), ...(on ? [] : [sets.state])]
  const reading = [manifest.state, dashboard.state].some((s) => s.status === 'loading')
  const trouble = dashboard.state.status === 'error' ? ['진척 자료를 불러오지 못했다', errorReason(dashboard.state.message, on)].filter(Boolean).join(' — ') : answer ? troubleOf(answer, on) : ''

  return (
    <div className="page book-main">
      <header className="page__head book-head">
        <h2 ref={title} tabIndex={-1}>
          {book?.title ?? shownId}
          {book && (
            <span className="page__sub">
              {STATUS_LABELS[book.status] ?? book.status} · v{book.version}
            </span>
          )}
        </h2>
        <div className="page__actions">
          <MockToggle />
          {last.current && !unknown && bring.button}
          <button type="button" onClick={reload}>
            새로 보기
          </button>
        </div>
      </header>
      {!unknown && <Closed why={closed} />}
      {bring.result}
      {made && made.id === bookId && (
        <MadeFiles made={made} next={<>이 파일을 고치고 “파일에서 다시 들이기”를 누르면 된다. 편집기에 책 목록을 열어 두었으면 다시 연다.</>} onClose={() => (navigate('.', { replace: true, state: null }), title.current?.focus())} />
      )}
      {unknown ? (
        <p className="error">책 목록에 없는 책: {shownId}</p>
      ) : (
        <>
          {d && (d.updated || d.note || d.issueBase) && (
            <p className="muted bm-note">
              {d.updated && <strong>진척 자료 {d.updated}</strong>}
              {d.note && <span>{d.note}</span>}
              <IssueHost base={d.issueBase} />
            </p>
          )}
          {known && <BookNotices book={known} buttons={{ write: back.button, bring: bring.next }} />}
          {back.panel}
          <Reads states={reads}>
            {(reach) => (
              <>
                {trouble && !keyBlocked() && !reading && reach === 'open' && (
                  <p className="stale-note" role="status">
                    진척 자료를 보이지 못한다: {trouble}. 나머지 칸은 그대로 선다
                  </p>
                )}
                {(reading || reach === 'waiting') && <p className="muted">불러오는 중…</p>}
                {!reading && <ReadFailed state={books.state} what="책 목록을" />}
                {!reading && <ReadFailed state={manifest.state} what="글 목록을" />}
                {!reading && <Body bookId={bookId} d={d} m={m} />}
                {!reading && manifest.state.status === 'ready' && !m && !d && <p className="muted">글 목록을 두면 여기에 나온다 — {book?.manifest ? <>매니페스트를 아직 DB로 들여오지 않았다 → <HowToImport /></> : <><code>books.json</code>의 <code>manifest</code> 칸에 매니페스트 파일 이름을 적는다</>}</p>}
                <div className="bm-pair">
                  {(on || !hidesSets) && <Section title="묶인 세트">{on ? <CaptureHidden what="세트 목록" /> : <><BoundSets bookId={bookId} state={sets.state} />{last.current && <div className="bm-more"><NewSet bookId={bookId} closed={closed} /></div>}</>}</Section>}
                  {m && <Magazines bookId={bookId} m={m} />}
                </div>
              </>
            )}
          </Reads>
        </>
      )}
    </div>
  )
}

function Body({ bookId, d, m }: { bookId: string; d: Dashboard | null; m: Manifest | null }) {
  const posts = useMemo(() => (m ? postsInBook(m) : []), [m])
  // 글 줄 → 글 화면: 매니페스트의 같은 key, 없으면 같은 브런치 번호
  const find = useMemo(() => {
    const all = (m?.groups ?? []).flatMap((g) => g.posts)
    const byKey = new Map(all.map((p) => [p.key, p]))
    const byNo = new Map(all.flatMap((p) => (p.brunch ? [[p.brunch.no, p] as const] : [])))
    return (p: DashPost) => (p.key !== null ? byKey.get(p.key) : undefined) ?? (p.post !== null ? byNo.get(p.post) : undefined)
  }, [m])
  // 물음에 걸린 글의 이름과 주소: 매니페스트의 제목 → 진척 파일의 제목 → 번호. 고리는 매니페스트에 있는 글만. 위의 find와 달리 key가 있으면 key로만 찾는다 (BD18)
  const postOf = useMemo(() => {
    const inManifest = postFinder((m?.groups ?? []).flatMap((g) => g.posts), (p) => ({ key: p.key, post: p.brunch?.no ?? null }))
    const inFile = postFinder(d?.posts ?? [], (p) => p)
    return (ref: PostRef) => {
      const post = inManifest(ref)
      return { title: post?.title ?? inFile(ref)?.title ?? (ref.post !== null ? `글 ${ref.post}` : '번호 없는 글'), href: post ? postPath(bookId, post) : null }
    }
  }, [bookId, d, m])
  // 숫자의 이름은 파일이 준 것으로: 거리에서 세는 첫 글 단계의 이름 ("사실 점검")
  const name = d?.postSteps.find((s) => s.from === 'items')?.label ?? '점검'
  const toPosts = <PrivateLink to={postsPath(bookId)}>글 목록 보기</PrivateLink>
  return (
    <>
      {d && <Choices bookId={bookId} part={d.choices} postOf={postOf} />}
      {d && <AuthorTurn gates={d.gates} base={d.issueBase} />}
      <Facts facts={d?.facts.length ? d.facts : m ? manifestFacts(m, posts) : []} />
      {d?.items.length ? <Checks d={d} name={name} /> : posts.length > 0 && <CheckCounts posts={posts} />}
      {d && <Gates gates={d.gates} base={d.issueBase} />}
      {d?.posts.length ? (
        <Posts
          d={d}
          count={m ? (posts.length === d.posts.length ? toPosts : <>매니페스트의 책에 실을 글은 {posts.length}편 · {toPosts}</>) : undefined}
          hrefOf={(p) => {
            const post = find(p)
            return post ? postPath(bookId, post) : null
          }}
        />
      ) : (
        m && (
          <p className="muted">
            {d && '진척 자료에 글마다의 줄이 없다 · '}매니페스트의 책에 실을 글 {posts.length}편 · {toPosts}
          </p>
        )
      )}
      {d && <Items d={d} name={name} />}
    </>
  )
}

// 진척 파일에 책 정보가 없을 때: 매니페스트로 셀 수 있는 것만
const manifestFacts = (m: Manifest, posts: Post[]) => [
  { label: '책에 실을 글', value: `${posts.length}편` },
  { label: '책에 넣을 묶음', value: `${m.groups.filter((g) => g.include).length} / ${m.groups.length}` },
  // 판정도 교정도 없는 책의 "잠김"은 뜻이 없다
  ...(posts.some(({ post }) => post.authorship != null || post.correction) || !posts.length ? [{ label: '잠긴 글', value: `${posts.filter(({ post }) => isLocked(post)).length}편` }] : []),
]

// 점검 거리가 없을 때: 매니페스트에 점검 값이 적힌 글의 수. 진척률로 그리지 않는다
function CheckCounts({ posts }: { posts: Post[] }) {
  const of = (field: 'facts' | 'metaphor') => posts.filter(({ post }) => post.checks?.[field]).length
  return (
    <p className="bm-counts">
      <span>
        사실 점검 <strong>{of('facts')} / {posts.length}</strong>
      </span>
      <span>
        은유 점검 <strong>{of('metaphor')} / {posts.length}</strong>
      </span>
      <span className="muted">매니페스트에 점검 값이 적힌 글</span>
    </p>
  )
}

function BoundSets({ bookId, state }: { bookId: string } & Pick<ReturnType<typeof useSets>, 'state'>) {
  return (
    <Loadable state={state} what="세트 목록을">
      {(data) => {
        const sets = setsOfBook(data.sets, bookId)
        return sets.length ? (
          <SetCards sets={sets} label="묶인 세트" hrefOf={(name) => setPath(bookId, name)} />
        ) : (
          <p className="muted">
            묶인 세트 없음 — 세트 노트 Frontmatter의 <code>books</code> 칸에 이 책의 id를 적으면 여기에 선다
          </p>
        )
      }}
    </Loadable>
  )
}

function Magazines({ bookId, m }: { bookId: string; m: Manifest }) {
  const rows = m.groups.map((group, i) => ({ group, id: groupId(group, i) })).filter(({ group }) => group.include)
  if (!rows.length) return null
  const columns: Column<{ group: ManifestGroup; id: string }>[] = [
    {
      key: 'title',
      header: '이름',
      // 브런치 화면은 매니페스트 하나만 읽는다 (shared/config.ts) — 다른 책의 묶음은 이름만
      render: ({ group, id }) => <span className="sentence">{bookId === BRUNCH_BOOK ? <PrivateLink to={writerPath(`/brunch/${encodeURIComponent(id)}`)}>{group.title ?? '(이름 없음)'}</PrivateLink> : (group.title ?? '(이름 없음)')}</span>,
    },
    { key: 'kind', header: '종류', render: ({ group }) => KIND_LABELS[group.kind] ?? group.kind },
    { key: 'posts', header: '글', render: ({ group }) => group.posts.length, align: 'right' },
    { key: 'last', header: '마지막 발행', render: ({ group }) => formatKst(group.posts.map((p) => p.brunch?.published ?? '').sort().at(-1) || null) },
  ]
  return (
    <Section title={`재료가 된 매거진 (${rows.length})`} tall={rows.length > 12}>
      <DataTable columns={columns} rows={rows} rowKey={(r) => r.id} />
    </Section>
  )
}
