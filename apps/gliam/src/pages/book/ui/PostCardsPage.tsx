import { useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { useFetch } from '@madeleine/foundry/api'
import { useCaptureLink } from '@madeleine/foundry/capture-view'
import { formatKst, MASK, useMock } from '@madeleine/foundry/lib'
import { MockToggle } from '@madeleine/foundry/mock-toggle'
import { Loadable, ReadFailed, Reads, useLeaveGuard } from '@madeleine/foundry/ui'
import { BookNotices, HowToImport, STATUS_LABELS, useBooks, type BookList } from '../../../entities/book'
import { CHECK_LABELS, getManifest, mockManifest, type Manifest, type ManifestPost } from '../../../entities/manifest'
import { CardDeck, lanesOf, postItems, SidePart, type StoryItem } from '../../../widgets/story-cards'
import { PostMemo } from './PostMemo'
import { PostViews } from './PostViews'

// 책의 글 카드 (<앞머리>/books/<책>/posts/cards, 이슈 #177, docs/plan/plan-storyline.md 10절). 글 목록(BookPage)과 같은 매니페스트를 카드로 본다. 원고 파일은 열지 않는다.
// 고른 카드와 거르기는 주소에: ?card=<글 key> · by=status | check (없으면 책의 묶음) · all=1 (책에 안 넣은 묶음까지).
// 쓰는 것은 곁 칸의 메모 하나, 저장 단추를 누를 때만
const BY = { group: '책의 묶음', status: '발행 상태', check: '사실 점검' } as const
type By = keyof typeof BY

const factsOf = (p?: ManifestPost) => CHECK_LABELS[p?.checks?.facts ?? 'none'] ?? p?.checks?.facts ?? ''
const metaphorOf = (p?: ManifestPost) => CHECK_LABELS[p?.checks?.metaphor ?? 'none'] ?? p?.checks?.metaphor ?? ''
const lineOf = (i: StoryItem) => [i.when.date ? formatKst(i.when.date).slice(0, 8) : (i.status ?? '')].filter(Boolean) // 2026. 03

export function PostCardsPage() {
  const { bookId = '' } = useParams()
  return <Screen key={bookId} bookId={bookId} />
}

function Screen({ bookId }: { bookId: string }) {
  const books = useBooks()
  // 책 목록은 저장할 때마다 다시 읽는다(안 들어간 고침의 수). 그동안 앞의 목록을 보여 카드와 곁 칸이 내려가지 않게
  const kept = useRef<BookList | null>(null)
  if (books.state.status === 'ready') kept.current = books.state.data
  const book = kept.current?.books.find((b) => b.id === bookId)
  const listing = books.state.status === 'loading' && !kept.current
  const skip = book !== undefined && !book.hasManifest
  const manifest = useFetch(() => (listing ? new Promise<null>(() => undefined) : skip ? Promise.resolve(null) : getManifest(bookId)), [bookId, listing, skip], !kept.current && books.state.status === 'error' && books.state.unreachable)
  // 이 화면에서 저장했거나 저장하려다 알게 된 메모. 매니페스트를 다시 읽지 않고 그 카드만 바꾼다
  const [memos, setMemos] = useState<ReadonlyMap<string, string | null>>(new Map())
  const { seed } = useMock()
  const [round, setRound] = useState(0) // 버리기로 하면 메모 폼을 처음부터
  const guard = useLeaveGuard(() => setRound((n) => n + 1))
  const [params, setParams] = useSearchParams()
  const all = params.get('all') === '1'
  const byParam = params.get('by') ?? ''
  const by: By = Object.hasOwn(BY, byParam) ? (byParam as By) : 'group'
  const put = (key: string, value: string | null) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now)
        if (value === null) next.delete(key)
        else next.set(key, value)
        return next
      },
      { replace: true, flushSync: true }, // 곧바로 그린다 — 화살표로 빨리 오갈 때 곁 칸이 초점과 어긋나지 않게
    )
  const reload = () => {
    setMemos(new Map())
    if (kept.current) manifest.reload() // 앞의 목록이 없으면 새 목록을 기다렸다가 저절로 다시 읽는다 (listing)
    books.reload()
  }
  const shownId = seed !== null ? MASK : bookId

  return (
    <div className="page">
      <header className="page__head">
        <h2>
          {book?.title ?? shownId}
          {book && <span className="page__sub">{STATUS_LABELS[book.status] ?? book.status} · v{book.version}</span>}
        </h2>
        <div className="page__actions">
          {!skip && <PostViews bookId={bookId} now="cards" />}
          <MockToggle />
          <button type="button" onClick={() => guard.ask(reload)}>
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
            '이 책에는 매니페스트가 없어 보일 글이 없다'
          )}
        </p>
      ) : (
        <Reads states={[books.state, manifest.state]}>
          <ReadFailed state={books.state} what="책 목록을" />
          <Loadable state={manifest.state} what="글 목록을">
            {(read) => {
              if (!read) return null
              const real = withMemos(read, memos)
              const data = seed !== null ? mockManifest(real, seed) : real
              const items = postItems(bookId, data.groups, all)
              const posts = new Map(data.groups.flatMap((g) => g.posts.map((p) => [p.key, p] as const)))
              const checked = [...posts.values()].some((p) => p.checks?.facts || p.checks?.metaphor) // 점검을 쓰지 않는 책이면 "미점검"을 되풀이하지 않는다
              const lanes =
                by === 'status'
                  ? lanesOf(items, (i) => (i.status ? { id: i.status, label: i.status } : null), '상태 없음')
                  : by === 'check'
                    ? lanesOf(items, (i) => (posts.get(i.id)?.checks?.facts ? { id: posts.get(i.id)!.checks!.facts!, label: `사실 점검: ${factsOf(posts.get(i.id))}` } : null), '사실 점검: 미점검')
                    : lanesOf(items, (i) => i.group, '묶음 없음')
              const open = params.get('card')
              const chosen = items.find((i) => i.id === open)
              const post = posts.get(chosen?.id ?? '')
              const groups = new Set(items.flatMap((i) => (i.group ? [i.group.id] : []))).size
              return (
                <>
                  {book && <BookNotices book={book} shownId={shownId} />}
                  <div className="sc-tools">
                    <span className="muted">
                      글 {items.length}편{groups > 0 && ` · 묶음 ${groups}`}
                    </span>
                    <label>
                      묶기{' '}
                      <select value={by} onChange={(e) => put('by', e.target.value === 'group' ? null : e.target.value)}>
                        {Object.entries(BY).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="checkbox">
                      <input type="checkbox" checked={!all} onChange={(e) => put('all', e.target.checked ? null : '1')} /> 책에 넣을 묶음만
                    </label>
                  </div>
                  <Blanks items={items} all={all} by={by} total={posts.size} />
                  {items.length > 0 && (
                    <CardDeck
                      label="글 카드"
                      lanes={lanes}
                      lineOf={lineOf}
                      unit="편"
                      open={open}
                      onOpen={(id) => put('card', id)}
                      sub={[chosen?.group?.label ?? '묶음 없음', post?.episode != null && `${post.episode}화`].filter(Boolean).join(' · ')}
                    >
                      {chosen && post && (
                        <>
                          <PostMemo
                            key={`${post.key}/${seed ?? 'real'}/${round}`}
                            bookId={bookId}
                            postKey={post.key}
                            memo={post.description ?? null}
                            mocked={seed !== null}
                            guard={guard}
                            onStored={(memo) => setMemos((m) => new Map(m).set(post.key, memo))}
                            onSaved={books.reload}
                          />
                          <dl>
                            <SidePart name="발행">{post.brunch?.published ? formatKst(post.brunch.published) : '미발행'}</SidePart>
                            {checked && <SidePart name="사실 점검">{factsOf(post)}</SidePart>}
                            {checked && <SidePart name="은유 점검">{metaphorOf(post)}</SidePart>}
                          </dl>
                          <PostLink to={chosen.to} />
                        </>
                      )}
                    </CardDeck>
                  )}
                </>
              )
            }}
          </Loadable>
        </Reads>
      )}
    </div>
  )
}

const PostLink = ({ to }: { to: string }) => (
  <p>
    <Link {...useCaptureLink()(to)}>글 화면으로</Link>
  </p>
)

// 빈 까닭 한 줄: 한 편에도 적히지 않은 것만. 몇 편에라도 있으면 말하지 않는다
function Blanks({ items, all, by, total }: { items: StoryItem[]; all: boolean; by: By; total: number }) {
  if (!items.length) return <p className="muted">{total && !all ? '책에 넣을 묶음으로 고른 글이 없다. “책에 넣을 묶음만”을 끄면 모든 글이 보인다' : '이 책의 매니페스트에 글이 없다'}</p>
  const none = [items.every((i) => !i.group) && '묶음', items.every((i) => !i.when.date) && '발행일', items.every((i) => !i.summary) && '메모'].filter(Boolean)
  if (!none.length) return null
  return (
    <p className="muted">
      아직 적히지 않은 것: {none.join(' · ')}
      {by === 'group' && none.includes('묶음') && '. 묶지 않고 적힌 차례로 이었다'}
    </p>
  )
}

const withMemos = (m: Manifest, memos: ReadonlyMap<string, string | null>): Manifest =>
  memos.size ? { ...m, groups: m.groups.map((g) => ({ ...g, posts: g.posts.map((p) => (memos.has(p.key) ? { ...p, description: memos.get(p.key) } : p)) })) } : m
