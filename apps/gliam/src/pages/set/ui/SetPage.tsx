import { useCallback, useRef, useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router'
import { useBooks } from '../../../entities/book'
import { getSet, mergeInterviews, sceneAt, SetCards, setsOfBook, unknownBooks, useSets, useShowSet, type Interview, type SetDetail } from '../../../entities/character-set'
import { useFetch } from '@madeleine/foundry/api'
import { PUBLIC, USER_FOLDER } from '@madeleine/db/user-folder'
import { bookPath, setPath } from '../../../shared/lens'
import { Loadable, Opened, ReadFailed, Reads } from '@madeleine/foundry/ui'
import { ViewLinks } from '../../../shared/ui/ViewLinks'
import { CardsView } from './CardsView'
import { HotseatView } from './HotseatView'
import { MatrixView } from './MatrixView'
import { RelationsView } from './RelationsView'
import { SheetView } from './SheetView'
import { StageView } from './StageView'
import './set.css'

// 세트 (이슈 #85 걸음 1 · 2 · 3, docs/plan/plan-character-set.md 11-1 · 11-4절): 작가 페르소나 /set. 쓰기는 둘 — 핫시팅 인터뷰 노트 새로 만들기 · 카드 노트의 앞머리 칸 고치기(인물 시트 · 장면 · 사실). 모델 없음.
// 주소: /set = 세트 목록 · /set/<이름> = 무대(기본) · /matrix = 표 · /sheet = 인물 시트 · /hotseat = 핫시팅 기록 · /relations = 관계도 · /cards = 장면 카드 (이슈 #177).
// 책 안의 주소 /books/<책>/set/… 도 같은 화면이다 (이슈 #162 걸음 1, docs/plan/plan-writing-environment.md 4-1절) — 안의 고리는 들어온 쪽을 지킨다 (bookId를 넘긴다).
// 고른 장면 · 인물은 ?scene=<순서>&who=<인물 id> (보기를 바꿔도 이어지고, 주소를 나눌 수 있게)
const VIEWS = [
  { key: '', label: '무대' },
  { key: 'matrix', label: '표' },
  { key: 'cards', label: '카드' },
  { key: 'sheet', label: '인물 시트' },
  { key: 'hotseat', label: '핫시팅' },
  { key: 'relations', label: '관계도' },
] as const

const RULE = '세트는 원고를 읽지도 쓰지도 않는다 — 원고 폴더 밖의 볼트에 있고, 화면이 쓰는 것은 새로 만드는 세트와 세트 볼트 안의 핫시팅 인터뷰 노트(새 노트)와 카드 노트의 Frontmatter 칸뿐이다'

export function SetPage() {
  const { bookId, name, view } = useParams()
  if (name && view !== undefined && !VIEWS.some((v) => v.key === view)) return <Navigate to={setPath(bookId, name)} replace />
  if (bookId !== undefined) return <InBook bookId={bookId} name={name} view={view ?? ''} />
  return name ? <SetScreen key={name} name={name} view={view ?? ''} /> : <SetIndex />
}

// 책 안 (이슈 #162 걸음 1): 책 목록에 있는 책인지 먼저 본다. 목록을 못 읽었으면 그냥 연다 (책 화면과 같게)
type Inside = { bookId: string; name?: string; view: string }
function InBook(props: Inside) {
  return (
    <Opened visit={`${props.bookId}/${props.name ?? ''}`} states={[useBooks().state]}>
      <Bound {...props} />
    </Opened>
  )
}

function Bound({ bookId, name, view }: Inside) {
  const { state } = useBooks()
  const asked = useRef(false) // 다시 읽는 동안에는 보던 화면을 내리지 않는다
  if (state.status !== 'loading') asked.current = true
  if (state.status === 'loading' && !asked.current)
    return (
      <div className="page">
        <p className="muted">불러오는 중…</p>
      </div>
    )
  if (state.status === 'ready' && !state.data.books.some((b) => b.id === bookId))
    return (
      <div className="page">
        <header className="page__head">
          <h2>{bookId}</h2>
        </header>
        <p className="error">불러오지 못함: 책 목록에 없는 책이다</p>
      </div>
    )
  return name ? <SetScreen key={name} name={name} view={view} bookId={bookId} /> : <BookSets key={bookId} bookId={bookId} />
}

// /books/<책>/set: 이 책을 쓴다고 적은 세트. 하나뿐이면 목록 대신 그 세트를 그린다
function BookSets({ bookId }: { bookId: string }) {
  const { state, reload } = useSets()
  const title = useBookTitle()(bookId)
  const list = useBooks()
  const books = list.state
  const noSet = books.status === 'ready' && books.data.books.find((b) => b.id === bookId)?.noSet // 책 화면에 세트 자리가 없다
  const open = books.status === 'ready' && !books.data.closed && !noSet
  const again = () => (list.reload(), reload())
  const mine = state.status === 'ready' ? setsOfBook(state.data.sets, bookId) : []
  if (mine.length === 1)
    return (
      <Opened visit={bookId} states={[state]}>
        <SetScreen key={mine[0].name} name={mine[0].name} view="" bookId={bookId} />
      </Opened>
    )
  return (
    <div className="page set-page">
      <header className="page__head">
        <h2>
          세트
          <span className="page__sub">{title}</span>
        </h2>
        <div className="page__actions">
          <button type="button" onClick={again}>
            새로 보기
          </button>
        </div>
      </header>
      <p className="set-rule muted">{RULE}</p>
      <Reads states={[books, state]}>
        <ReadFailed state={books} what="책 목록을" />
        <Loadable state={state} what="세트 목록을">
          {() =>
            mine.length ? (
              <SetCards sets={mine} label="이 책의 세트" hrefOf={(name) => setPath(bookId, name)} />
            ) : (
              <div className="set-empty">
                <p>이 책에 묶인 세트가 없다.</p>
                {noSet && (
                  <p>
                    매니페스트에 세트를 쓰지 않는다고 적혀 있다 (<code>"set": false</code>). 세트를 묶으면 그래도 보인다.
                  </p>
                )}
                {open && (
                  <p>
                    <Link to={bookPath(bookId)}>책 화면</Link>의 “이 책의 세트 만들기”로 새로 만든다.
                  </p>
                )}
                <p>
                  세트 노트(<code>type: set</code>) Frontmatter에 <code>books: [{bookId}]</code>를 적고 “새로 보기”를 누르면 여기에 보인다. <Link to={setPath()}>세트 전체 목록</Link>
                </p>
              </div>
            )
          }
        </Loadable>
      </Reads>
    </div>
  )
}

// 책 id → 이름 (모르면 id 그대로)
function useBookTitle() {
  const { state } = useBooks()
  return (id: string) => (state.status === 'ready' && state.data.books.find((b) => b.id === id)?.title) || id
}

// /set: 목록 파일(~/.gliam/sets.json)의 세트들, 어느 책의 것이든
function SetIndex() {
  const { state, reload } = useSets()
  return (
    <div className="page set-page">
      <header className="page__head">
        <h2>세트</h2>
        <div className="page__actions">
          <button type="button" onClick={reload}>
            새로 보기
          </button>
        </div>
      </header>
      <p className="set-rule muted">{RULE}</p>
      <Loadable state={state}>{(data) => (data.sets.length ? <SetCards sets={data.sets} label="세트 목록" hrefOf={(name) => setPath(undefined, name)} /> : <Empty broken={data.from === 'broken'} />)}</Loadable>
    </div>
  )
}

function Empty({ broken }: { broken: boolean }) {
  return (
    <div className="set-empty">
      <p>{broken ? '세트 목록 파일을 읽지 못했다 (JSON 배열이 아님).' : '아직 세트가 없다.'} 세트 하나 = 작품 하나의 인물 · 장소 · 장면 · 사실 묶음.</p>
      <ol>
        <li>원고 폴더 밖에 세트 볼트 폴더를 하나 정한다 (Obsidian에서 볼트로 열 수 있음). 원고 폴더 안이나 원고 폴더를 품은 폴더는 막힌다</li>
        <li>
          내 자료 폴더(기본 <code>{`~/${USER_FOLDER}`}</code>)의 목록 파일 <code>sets.json</code>에 한 줄을 더한다: <code>{'[{ "name": "이름", "path": "~/…/세트 폴더" }]'}</code>
        </li>
        <li>
          노트를 채우면 여기 무대 · 표 · 인물 시트로 보인다
          {!PUBLIC && (
            <>
              {' '}
              (시험용 가짜 세트: 저장소 맨 위에서 <code>node scripts/mock-set.mjs</code>)
            </>
          )}
        </li>
        <li>
          어느 책의 세트인지는 세트 노트(<code>type: set</code>) Frontmatter의 <code>books: [책 id, …]</code>로 적는다. 여러 책이 한 세트를 쓸 수 있고, 적지 않아도 된다
        </li>
      </ol>
    </div>
  )
}

// refresh = 화면을 지우지 않고 세트를 다시 읽는다 (걸음 3 — 저장 뒤 · 겹침 뒤 "다시 읽기". 고치던 폼의 값은 그대로 남는다)
// reload = "새로 보기" (처음부터 다시 그림)
function SetScreen({ name, view, bookId }: { name: string; view: string; bookId?: string }) {
  const { state, reload } = useFetch(() => getSet(name), [name])
  const list = useBooks()
  const books = list.state
  const [fresh, setFresh] = useState<SetDetail | null>(null)
  const refresh = useCallback(async () => setFresh(await getSet(name)), [name])
  const full = () => {
    setFresh(null)
    if (bookId !== undefined) list.reload()
    reload()
  }
  return (
    <div className="page set-page">
      <Reads states={bookId === undefined ? [state] : [books, state]}>
        {bookId !== undefined && <ReadFailed state={books} what="책 목록을" />}
        <Loadable state={state} what="세트를">
          {(data) => {
            const detail = fresh ?? data
            if (bookId !== undefined && !detail.set.books.includes(bookId)) return <NotBound name={detail.name} title={detail.set.title} />
            return <SetBody detail={detail} view={view} bookId={bookId} reload={full} refresh={refresh} />
          }}
        </Loadable>
      </Reads>
    </div>
  )
}

// 책 안의 주소로 열었는데 그 책을 쓴다고 적지 않은 세트
function NotBound({ name, title }: { name: string; title: string }) {
  return (
    <>
      <header className="page__head">
        <h2>
          세트
          <span className="page__sub">{title}</span>
        </h2>
      </header>
      <p>
        이 책에 묶이지 않은 세트다. <Link to={setPath(undefined, name)}>책 밖에서 열기</Link>
      </p>
    </>
  )
}

// 세트 머리의 한 줄: 여러 책이 쓸 때 다른 책의 이름 · 책 목록에 없는 id. 책 목록을 못 읽었으면 적지 않는다
function UsedIn({ books, bookId }: { books: string[]; bookId?: string }) {
  const { state } = useBooks()
  const titleOf = useBookTitle()
  if (state.status !== 'ready') return null
  const unknown = unknownBooks(books, state.data.books.map((b) => b.id))
  const known = books.filter((id) => !unknown.includes(id))
  const others = known.length > 1 ? known.filter((id) => id !== bookId).map(titleOf) : []
  const text = [others.length && `${others.join(' · ')}에서${bookId === undefined ? '' : '도'} 씀`, unknown.length && `모르는 책: ${unknown.join(' · ')}`].filter(Boolean)
  return text.length ? <p className="set-rule muted">{text.join(' — ')}</p> : null
}

function SetBody({ detail, view, bookId, reload, refresh }: { detail: SetDetail; view: string; bookId?: string; reload: () => void; refresh: () => Promise<void> }) {
  const { warnings } = detail
  // 방금 저장한 인터뷰: 다시 불러오지 않아도(새로 보기 전에도) 지난 인터뷰에 보이게 — 다시 읽은 것과 노트 경로로 겹침을 거른다
  const [saved, setSaved] = useState<Interview[]>([])
  const set = saved.length ? { ...detail.set, interviews: mergeInterviews(detail.set.interviews, saved) } : detail.set
  const [params, setParams] = useSearchParams()
  useShowSet(detail.name, detail.set.scenes) // 옆 패널의 장면 줄

  // 고른 장면 · 인물: 주소의 값이 세트에 있으면 그것, 아니면 첫 장면 · 그 장면 무대 위 첫 인물 (없으면 첫 인물)
  const scene = sceneAt(set.scenes, params.get('scene'))
  const whoParam = params.get('who') ?? ''
  const who = set.characters.some((c) => c.id === whoParam) ? whoParam : (scene?.present[0] ?? set.characters[0]?.id ?? '')
  const by = params.get('by') // 카드의 묶기. 장면을 골라도 남는다
  const select = (order: number, id: string) => setParams({ ...(by && { by }), scene: String(order), who: id }, { replace: true, flushSync: view === 'cards' })
  // 카드는 고른 장면이 있을 때만 곁 칸을 연다 → 주소에 적힌 것만 고른 것으로 친다
  const chosen = set.scenes.find((s) => String(s.order) === params.get('scene'))
  const query = scene ? `?scene=${scene.order}&who=${encodeURIComponent(who)}` : ''

  const pickScene = (order: number) => {
    const next = set.scenes.find((s) => s.order === order)
    select(order, next && !next.present.includes(who) ? (next.present[0] ?? who) : who)
  }

  const ready = set.scenes.length > 0 && set.characters.length > 0
  const edit = { name: detail.name, files: detail.files ?? [], write: detail.write, refresh }
  return (
    <>
      <header className="page__head">
        <h2>
          세트
          <span className="page__sub">
            {set.title} · 인물 {set.characters.length} · 장소 {set.places.length} · 장면 {set.scenes.length} · 사실 {set.facts.length}
          </span>
        </h2>
        <div className="page__actions">
          {/* 고른 보기는 주소가 아니라 view로 — 세트가 하나뿐인 책의 /books/<책>/set도 무대다 */}
          <ViewLinks label="세트 보기" views={VIEWS.map((v) => ({ label: v.label, on: v.key === view, link: { to: `${setPath(bookId, detail.name, v.key)}${v.key === 'cards' && !chosen ? '' : query}` } }))} />
          <button type="button" onClick={reload}>
            새로 보기
          </button>
        </div>
      </header>
      <UsedIn books={set.books} bookId={bookId} />
      <p className="set-rule muted">{RULE}</p>
      {warnings.length > 0 && (
        <details className="set-warnings">
          <summary>읽다 건너뛴 것 {warnings.length}</summary>
          <ul>
            {warnings.map((w, i) => (
              <li key={`${w.path}-${i}`}>
                <code>{w.path}</code> — {w.reason}
              </li>
            ))}
          </ul>
        </details>
      )}
      {view === 'cards' && set.scenes.length > 0 && <CardsView set={set} name={detail.name} bookId={bookId} scene={chosen} onScene={pickScene} />}
      {!ready && !(view === 'cards' && set.scenes.length > 0) && <p className="muted">장면이나 인물 노트가 아직 없다 — 볼트에 type: scene · character 노트를 더하면 보인다 (노트 {detail.notes}개 읽음)</p>}
      {ready && scene && view === '' && <StageView set={set} scene={scene} who={who} onScene={pickScene} onWho={(id) => select(scene.order, id)} edit={edit} />}
      {ready && scene && view === 'matrix' && <MatrixView set={set} who={who} order={scene.order} onCell={(id, order) => select(order, id)} />}
      {ready && scene && view === 'sheet' && <SheetView set={set} who={who} onWho={(id) => select(scene.order, id)} edit={edit} />}
      {ready && scene && view === 'hotseat' && (
        <HotseatView
          set={set}
          name={detail.name}
          write={detail.write}
          scene={scene}
          who={who}
          onScene={(order) => select(order, who)} // 핫시팅은 무대 밖 인물도 그 시점으로 묻는다 — 장면을 바꿔도 인물을 그대로
          onWho={(id) => select(scene.order, id)}
          onSaved={(iv) => setSaved((xs) => [iv, ...xs])}
        />
      )}
      {ready && scene && view === 'relations' && <RelationsView set={set} scene={scene} onScene={pickScene} />}
    </>
  )
}
