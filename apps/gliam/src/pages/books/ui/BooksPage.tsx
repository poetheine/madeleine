import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { PLACE_LABELS, STATUS_LABELS, useBooks, type Book, type BookList } from '../../../entities/book'
import { useCaptureLink } from '@madeleine/foundry/capture-view'
import { MockToggle } from '@madeleine/foundry/mock-toggle'
import { formatKst, useMock } from '@madeleine/foundry/lib'
import { useSets } from '../../../entities/character-set'
import { bookPath } from '../../../shared/lens'
import { Button, DataTable, Loadable, Reads, type Column } from '@madeleine/foundry/ui'
import { Closed, CLOSED_ID, ExampleButton, FileGuide, GivenHow, NewBook, useBringIn } from '../../../widgets/book-files'
import { UnboundSets } from './UnboundSets'

// 책 고리: 갈무리 보기에서는 href에 책 id가 없게 (features/capture-view)
function BookLink({ book }: { book: Book }) {
  return <Link {...useCaptureLink()(bookPath(book.id))}>{book.title}</Link>
}

// 첫 화면: 책 목록 (writing/books/books.json). 제목을 누르면 그 책의 메인으로
const COLUMNS: Column<Book>[] = [
  { key: 'title', header: '제목', render: (b) => <BookLink book={b} /> },
  { key: 'status', header: '상태', render: (b) => <span className={`status-chip status-chip--${b.status}`}>{STATUS_LABELS[b.status] ?? b.status}</span> },
  { key: 'version', header: '판', render: (b) => b.version, align: 'right' },
  {
    key: 'manifest',
    header: '매니페스트 (DB 사본)',
    render: (b) =>
      b.hasManifest ? (
        <span title={`들여온 시각 ${formatKst(b.importedAt)}`}>
          {b.manifest} {b.fresh === false && <span className="stale-badge">파일보다 오래됨</span>}
        </span>
      ) : (
        <span className="muted">{b.manifest ? '아직 안 들여옴' : '없음'}</span>
      ),
  },
  {
    key: 'place',
    header: '자리',
    render: (b) => (
      <>
        {b.place && PLACE_LABELS[b.place]}
        {b.clash && <span className="stale-badge">{PLACE_LABELS.shelf}의 같은 id가 가려짐</span>}
      </>
    ),
  },
  { key: 'path', header: '경로', render: (b) => <code>{b.path}</code> },
]

const GIVEN_FROM = { env: '환경 변수에서', config: '설정에서', beside: '저장소 옆' } as const

// 책이 아직 없을 때: 오류가 아니라 더하는 법
const FIRST_BOOK = '[{ "id": "my-book", "title": "나의 첫 책", "status": "seed", "version": "0.1.0", "path": "books/my-book" }]'
function NoBooks({ list }: { list: BookList }) {
  const shelf = list.places?.find((p) => p.name === 'shelf')?.root ?? list.root
  return (
    <section className="book-files" aria-label="책을 더하는 법">
      <p>아직 책이 없다. 원고 본문은 이 앱이 만들지 않는다. 여기에는 책의 이름과 글 목록, 인물과 장면을 적은 세트가 온다.</p>
      <p>“예시 책 만들기”를 누르면 지어낸 책 한 권의 파일이 {PLACE_LABELS.shelf}에 생긴다. 그 파일을 고치며 쓰는 법을 본다. 바로 내 책을 시작하려면 “책 더하기”를 누른다.</p>
      <ExampleButton closed={list.closed} kind="primary" />
      <p>손으로 만들 수도 있다.</p>
      <ol>
        <li>
          책 목록 파일 <code>{shelf}/books/books.json</code>을 만들고 한 권을 적는다: <code>{FIRST_BOOK}</code>
        </li>
        <li>“새로 보기”를 누르면 여기에 보인다</li>
        <li>
          <GivenHow settings={list.settings} />
        </li>
      </ol>
    </section>
  )
}

// 읽지 못한 자리: 다른 자리의 책은 그대로 보이고, 만들기와 들이기는 눌러도 멈춘다
const Unread = ({ places }: Pick<BookList, 'places'>) => (
  <>
    {places
      ?.filter((p) => p.state === 'bad')
      .map((p) => (
        <p className="stale-note" role="status" key={p.name}>
          {PLACE_LABELS[p.name]}의 책 목록을 읽지 못했다: <code>{p.root}/books/books.json</code>. 폴더가 그 자리에 있는지, 쉼표와 따옴표가 맞는지 본다. 읽을 때까지 책을 만들거나 들이지 않는다
        </p>
      ))}
  </>
)

export function BooksPage() {
  const { state, reload } = useBooks()
  const { on } = useMock()
  const sets = useSets(on)
  const again = () => (reload(), sets.reload()) // "새로 보기"는 아래의 세트도 다시 읽는다
  const [adding, setAdding] = useState(false)
  // 다시 읽는 동안에도 단추와 결과가 그대로 서 있게 마지막 목록을 쓴다
  const last = useRef<BookList | null>(null)
  if (state.status === 'ready') last.current = state.data
  const { closed, books = [] } = last.current ?? {}
  const adder = useRef<HTMLElement>(null)
  const bring = useBringIn(books, reload, closed)
  return (
    <div className="page">
      <header className="page__head book-head">
        <h2>책 목록</h2>
        <div className="page__actions">
          <MockToggle />
          {last.current && <Button ref={adder} label="책 더하기" pressed={adding} disabled={!!closed} describedBy={closed ? CLOSED_ID : undefined} onClick={() => setAdding(!adding)} />}
          {books.length > 0 && bring.button}
          <button type="button" onClick={again}>
            새로 보기
          </button>
        </div>
      </header>
      <Closed why={closed} />
      {adding && <NewBook onClose={() => (setAdding(false), adder.current?.focus())} />}
      {bring.result}
      <Reads states={on ? [state] : [state, sets.state]}>
        <Loadable state={state} what="책 목록을">
          {(data) => (
            <>
              <Unread places={data.places} />
              {data.books.length ? (
                <>
                  <DataTable columns={COLUMNS} rows={data.books} rowKey={(b) => b.id} caption={`책 ${data.books.length}권`} />
                  <p className="muted">
                    {data.places?.map((p) => (
                      <span key={p.name}>
                        {PLACE_LABELS[p.name]}: <code>{p.root}</code>
                        {p.name === 'given' && ` (${data.from ? `${GIVEN_FROM[data.from]} · ` : ''}새 파일을 만들지 않는다)`} ·{' '}
                      </span>
                    ))}
                    매니페스트: DB <code>{data.source}</code>의 사본
                  </p>
                  <ExampleButton closed={data.closed} there={data.example} />
                  <FileGuide list={data} />
                </>
              ) : data.places?.some((p) => p.state === 'bad') ? null : (
                <NoBooks list={data} />
              )}
            </>
          )}
        </Loadable>
        <UnboundSets state={sets.state} />
      </Reads>
    </div>
  )
}
