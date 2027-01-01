import { LigandLayout, type FormData, type LigandNode, type RenderFieldMap } from '@madeleine/ligand'
import type { ListMode, PageSchema } from '@schemas/page-schema'
import { use, useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { byPosition, filterSummary, LabelChips, labelIdsOf, type Label, type LabelFilter } from '@/entities/label'
import { getRows, patchRow, type Row } from '@/entities/page-data'
import { failedRead, stamp, useReachAgain, type FailedRead } from '@madeleine/foundry/api'
import { useOwnPersona } from '@madeleine/foundry/persona'
import { Button, Cells, Head, ReadFailed, Reads, ScrollArea, type LeaveGuard } from '@madeleine/foundry/ui'
import { toForm, type ResolvedCell } from '../lib'
import { Pager } from '../Pager'
import { bandText } from '../paging'
import { RowEditor } from '../RowEditor'
import { EditBar, EditError, useRowEdit } from '../sameSpot'
import { BookPieceContext } from './bookPiece'
import { Detail } from './DetailBar'
import { FindBox } from './FindBox'
import { useLabelFilter } from './labelFilter'
import { LabelFilterRow } from './LabelFilterRow'
import { BookLabels } from './library/BookLabels'
import { booksIn, labelsInOrder, rowsOf, type Row as Shelf } from './library/rows'
import { colorCells } from './library/BookColors'
import { Cover } from './library/Faces'
import { pairColors } from './library/look'
import { SpineLegend, Spines } from './library/Spines'
import { byTitle, CLOSED_LINK, colorsIn, exampleLinksOf, findBooks, metaText, noteLinkOf, stateText, toBook, type Book } from './libraryRows'
import { useRowList } from './useRowList'
import './expand.css'

// 책장 (이슈 #211). 보기 둘이 찾는 말 · 거르기 · 펼친 책을 함께 쓴다 (이슈 #254, docs/plan/plan-view-switch.md 5절):
//   목록(list, docs/spec/spec-bookshelf.md 5절) = 왼쪽 목록 · 오른쪽 상세. 틀과 움직임은 링크 화면과 같다 (useRowList)
//   책장(spines) = 왼쪽에 레이블마다 선반 하나, 책등으로 (library/). 오른쪽 상세는 목록과 같은 것 (docs/plan/plan-book-info.md 16-9절)
// 이 화면이 바깥에 요청하는 것은 없다 (책 정보의 일은 끼운 조각이 한다 — bookPiece.ts) — 노트의 주소는 누를 때만 사용자의 브라우저가 연다. 제목 · 아이콘 · 미리보기를 받아 오지 않는다.
// 갈무리 보기의 가짜 글이 없다: 이 화면은 그때 그려지지 않고 덮개가 선다 (선언에 captureReady가 없다 — docs/security/security-bookshelf.md BS5).
// 책의 칸은 주소 · 탭 이름 · 브라우저의 저장소에 남기지 않는다. 주소에는 책과 레이블의 번호만

type Props = { page: PageSchema; cells: ResolvedCell[]; mode?: ListMode; onMessage: (m: string) => void }

const NEW_BOOK = { status: 'read' }

export function LibraryBoard({ page, cells, mode, onMessage }: Props) {
  const standing = mode === 'spines'
  const base = useId().replace(/:/g, '')
  const table = page.source.table
  const settingsTo = `${useOwnPersona().base}/settings#book-labels`
  const lf = useLabelFilter(true, null, 'books')
  const { shownLabels, filter, filtering, filterKey, fetchLabels, receive } = lf
  const [rows, setRows] = useState<Row[] | null>(null)
  const [loadError, setLoadError] = useState<FailedRead | null>(null)
  const turn = useRef(0) // 겹쳐 읽으면 마지막 것만 보인다
  const load = useCallback(async () => {
    const asked = stamp()
    const mine = ++turn.current
    try {
      const [now, labels] = await Promise.all([getRows(table, { order: page.source.order }), fetchLabels()])
      if (mine === turn.current) setRows(now)
      receive(labels)
      setLoadError(null)
      return now
    } catch (e) {
      setLoadError(failedRead(e, asked))
      return null
    }
  }, [table, fetchLabels]) // eslint-disable-line react-hooks/exhaustive-deps -- order는 표와 함께 정해져 있다 · receive는 늘 같다
  useEffect(() => {
    void load()
  }, [load])
  useReachAgain(!!loadError?.unreachable && !rows, load)

  const all = useMemo(() => byTitle((rows ?? []).map((r) => toBook(r, labelIdsOf(r.labelIds)))), [rows])
  const labelsOf = (b: Book) => labelsInOrder(b.labelIds, shownLabels)
  const [q, setQ] = useState('')
  const finding = !!q.trim()
  const found = findBooks(q, all, labelsOf)
  const kept = filtering ? found.filter((b) => lf.keeps(b.labelIds)) : found
  // 책장에서 누른 북엔드 (docs/plan/plan-bookshelf.md 16절): 그 레이블이 붙은 책이 어느 선반에 있든 밝다. 찾기 · 거르기와 함께면 모두 맞는 책만.
  // 주소와 거르기 줄에는 남기지 않는다 — 위의 줄이 늘면 책장이 밀린다. 목록으로 바꾸거나 주소가 바뀌면 풀린다
  const [pressed, setPressed] = useState<number | null>() // null = 아직 자리 없음
  const lit = standing && (pressed === null || shownLabels.some((l) => l.id === pressed)) ? pressed : undefined
  const wears = (b: Book) => (lit === null ? !labelsOf(b).length : b.labelIds.includes(lit!))
  // 책장에서는 선반에 선 차례로 다닌다. 맞지 않는 책은 서 있되 건너뛴다
  const shelves = useMemo(() => (standing ? rowsOf(all, shownLabels) : []), [standing, all, shownLabels])
  const hits = new Set((lit === undefined ? kept : kept.filter(wears)).map((b) => b.id))
  const visible = standing ? booksIn(shelves).filter((b) => hits.has(b.id)) : kept

  const list = useRowList({
    base,
    table,
    rows,
    all,
    visible,
    idOf: (b) => b.id,
    nameOf: (b) => b.title,
    q,
    filterKey,
    standing,
    mocked: false,
    load,
    clearFind: () => setQ(''),
    onAddress: (search) => {
      lf.fromAddress(search)
      setPressed(undefined)
    },
    onMessage,
  })
  const { openId, setOpenId, open, active, view, conv, setSaid, round, guard, toFirst } = list
  const openRaw = rows?.find((r) => r.id === openId)
  const setFilter = (f: LabelFilter) => {
    lf.setFilter(f)
    toFirst()
  }
  useEffect(() => {
    if (!standing) setPressed(undefined)
  }, [standing])
  // 누른 뒤의 Tab은 그 선반의 밝은 첫 책에 선다
  const light = ({ label, books }: Shelf) => {
    const id = label?.id ?? null
    setPressed(id === lit ? undefined : id)
    toFirst(books.find((b) => kept.includes(b))?.id)
  }
  const litName = lit === null ? '레이블이 없는 책' : `「${shownLabels.find((l) => l.id === lit)?.name}」 레이블이 붙은 책`
  const addBook = () => {
    // 책장에서는 폼에서 Esc를 누르면 초점이 이 단추로 온다. 다시 누르면 적던 폼으로
    if (standing && openId === 'new') return list.detailProps.asideRef.current?.querySelector<HTMLElement>('.row-editor input:not([type=checkbox])')?.focus()
    guard.ask(() => {
      setSaid('')
      setOpenId('new')
    })
  }
  // 색은 선 책에서 고른다: 저절로의 색이 제목에서 나온다
  const newCells = useMemo(() => cells.filter((c) => c.key !== 'coverColor' && c.key !== 'inkColor'), [cells])
  // 고치기 안에서 만들거나 되살린 책 레이블
  const addLabel = (l: Label) => receive(byPosition([...lf.labels.filter((x) => x.id !== l.id), l]))
  const pickLabels: RenderFieldMap = { labelIds: ({ value, onChange }) => <BookLabels value={value as string[]} labels={shownLabels} onChange={onChange} onAdded={addLabel} /> }

  if (loadError && !rows)
    return (
      <Reads states={[loadError]}>
        <ReadFailed state={loadError} what="목록을" />
      </Reads>
    )
  if (!rows) return <p className="muted">읽는 중…</p>

  // 고른 책의 몸 · 새 책의 폼: 두 보기의 오른쪽 칸이 같은 것을 쓴다
  const detail =
    openId === 'new' ? (
      <RowEditor key={`new-${round}`} page={page} cells={newCells} row={null} defaults={NEW_BOOK} mocked={false} title="새 책" size="sm" foot={EXAMPLE_NOTE} renderField={pickLabels} onDone={(m) => void list.added(m)} onDirty={(d) => guard.mark('new', d)} />
    ) : open && openRaw ? (
      <BookDetail key={`${open.id}-${round}`} id={`${base}-detail`} book={open} raw={openRaw} table={table} cells={cells} guard={guard} labels={shownLabels} pickLabels={pickLabels} onChanged={list.changed} />
    ) : null
  const empty = (
    <div className="kb-empty">
      <p>제목만 적으면 한 권이 선다.</p>
      <Button label="책 더하기" kind="primary" size="sm" onClick={addBook} />
    </div>
  )
  // 책장에서의 찾기 칸: ↓ = 맞는 첫 책으로, Esc = 접기 (onBoardKey), 펼친 것이 없으면 비우기
  const onFindKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!standing) return list.onKey(e, true)
    if (e.nativeEvent.isComposing) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      const [first] = list.ids
      if (first !== undefined) list.moveTo(first, undefined, () => list.focusList(first))
    } else if (e.key === 'Escape' && openId === null && q) {
      e.preventDefault()
      setQ('')
      toFirst()
    }
  }

  // 책장에서의 Esc: 왼쪽 어디서든 펼친 책이나 새 책의 폼을 접고, 접을 것이 없으면 눌린 북엔드를 푼다. 북엔드 위에서는 북엔드를 먼저.
  // 오른쪽 칸에서는 목록처럼 먼저 책으로 돌아온다 (Detail)
  const onBoardKey = (e: KeyboardEvent) => {
    if (!standing || e.key !== 'Escape' || e.defaultPrevented || e.nativeEvent.isComposing || (e.target as Element).closest('.kb-detail')) return
    const release = lit !== undefined && (openId === null || !!(e.target as Element).closest('.bs-end'))
    if (!release && openId === null) return
    e.preventDefault()
    if (!release) return list.detailProps.onClose()
    setPressed(undefined)
    toFirst(active)
  }

  return (
    <div className="kb-board" onKeyDown={onBoardKey}>
      <FindBox
        id={`${base}-q`}
        label={`${page.title} — 찾기`}
        placeholder="제목 · 지은이 · 번역가 · 출판사 · 레이블"
        value={q}
        onChange={(v) => {
          setQ(v)
          toFirst()
        }}
        onKeyDown={onFindKey}
        listId={standing ? undefined : `${base}-list`}
        expanded={view.items.length > 0}
        activeId={active === undefined ? undefined : `${base}-row-${active}`}
        filter={<LabelFilterRow labels={shownLabels} filter={filter} onChange={setFilter} manageTo={settingsTo} />}
        summary={
          filtering
            ? `${finding ? `「${q.trim()}」 맞는 줄 가운데 ` : ''}${filterSummary(filter, shownLabels, visible.length, found.length)}`
            : finding
              ? `「${q.trim()}」 — ${found.length} / ${all.length} · 제목 · 지은이 · 번역가 · 출판사 · 레이블에서`
              : standing
                ? `${all.length}권 · 레이블마다 선반 하나`
                : `${all.length}권 · 제목 차례 · ↓ ↑ 고르기 · Enter 펼치기 · Esc 접기${view.pages > 1 ? ' · PageDown PageUp 쪽' : ''}`
        }
        end={<Button id={`${base}-add`} label="+ 새로" size="sm" onClick={addBook} />}
        pick={list.pick}
      />
      {/* 책장은 칸에 가두지 않는다: 문서가 스크롤하고 오른쪽 상세가 붙어 따라온다 (expand.css의 .kb-detail) */}
      <div className="kb-body" {...(standing ? undefined : list.bodyProps)}>
        <div className="kb-main">
          {all.length === 0 ? (
            empty
          ) : standing ? (
            <>
              <SpineLegend books={all} />
              <Spines base={base} rows={shelves} hits={hits} marked={finding || filtering || lit !== undefined} openId={typeof openId === 'number' ? openId : null} stop={active} lit={lit} onPick={list.clickRow} onLight={light} onMove={(id, then) => list.moveTo(id, undefined, then)} />
              <p className="bs-hint bs-lit" role="status">
                {lit !== undefined && `${litName} ${all.filter(wears).length}권${finding || filtering ? ` 가운데 찾은 것 ${hits.size}권` : ''}`}
              </p>
              <p id={`${base}-keys`} className="bs-hint">
                화살표로 책을 옮기고 Enter로 책 정보를 여닫는다. 레이블이 여럿인 책은 첫 레이블의 선반에 선다. 북엔드를 누르면 그 레이블이 붙은 책이 모두 밝아지고, 다시 누르거나 Esc로 푼다.
              </p>
            </>
          ) : (
            <ScrollArea ref={list.boxRef} className="kb-box">
              <ul
                ref={list.listRef}
                id={`${base}-list`}
                className="kb-rows kb-rows--conveyor lb-rows"
                role="listbox"
                aria-label={`${page.title} ${view.page}쪽`}
                tabIndex={0}
                aria-activedescendant={active === undefined ? undefined : `${base}-row-${active}`}
                onKeyDown={(e) => list.onKey(e, false)}
              >
                {/* 보이는 차례 = 읽는 차례: [맨 위 줄 … 쪽 끝] · 띠 · [쪽 처음 … 맨 위 줄 앞] */}
                {[...conv.ahead, ...conv.passed].flatMap(({ item: b, inPage }, i) => {
                  const n = view.from + inPage // 걸러진 전체에서 몇째 (1부터)
                  const first = inPage === 0
                  const isOpen = openId === b.id
                  return [
                    i === conv.ahead.length && (
                      <li key="band" className="kb-band" aria-hidden="true">
                        {bandText(view, conv.passed.length)}
                      </li>
                    ),
                    <li
                      key={b.id}
                      id={`${base}-row-${b.id}`}
                      role="option"
                      aria-selected={active === b.id}
                      aria-posinset={n}
                      aria-setsize={visible.length}
                      className={`kb-row${isOpen ? ' kb-row--open' : ''}${active === b.id ? ' kb-row--active' : ''}${first ? ' kb-row--first' : ''}`}
                    >
                      <button type="button" tabIndex={-1} className="kb-row__head lb-row" aria-expanded={isOpen} aria-controls={isOpen ? `${base}-detail` : undefined} onClick={() => list.clickRow(b.id)}>
                        <span className="kb-row__n" aria-hidden="true">
                          {n}
                        </span>
                        <span className="lb-row__name">
                          <span className="kb-row__caret" aria-hidden="true">
                            {isOpen ? '▸ ' : ''}
                          </span>
                          <span className="kb-row__term">{b.title}</span>
                          {first && <span className="kb-tag kb-tag--first">쪽의 처음</span>}
                        </span>
                        <span className="lb-row__kw">{b.author}</span>
                        <span className="lb-row__path">
                          <LabelChips labels={labelsOf(b)} />
                          {metaText(b)}
                        </span>
                      </button>
                    </li>,
                  ]
                })}
                {view.items.length > 0 && conv.passed.length === 0 && (
                  <li key="band" className="kb-band" aria-hidden="true">
                    {bandText(view, 0)}
                  </li>
                )}
                {visible.length === 0 && <li className="kb-sec__note kb-rows__none">맞는 책이 없다 — {finding ? '찾는 말을 바꾸거나 거르기를 푼다' : '거르기를 풀거나 레이블을 바꾼다'}</li>}
              </ul>
            </ScrollArea>
          )}
          {all.length > 0 && !standing && <Pager {...list.pagerProps} label={page.title} />}
        </div>

        <Detail floating label="책" outside={standing ? '찾은 것 밖' : undefined} {...list.detailProps}>
          {detail ?? <p className="kb-sec__note">{standing ? '책을 고르면 (화살표 다음 Enter, 또는 누르기) 여기에 펼쳐진다' : '줄을 고르면 (↓ ↑ 다음 Enter, 또는 누르기) 여기에 책이 펼쳐진다'}</p>}
        </Detail>
      </div>
    </div>
  )
}

// 노트의 주소는 한 줄 칸이지만 길어서 보기 · 고치기 모두 전체가 보이게 여러 줄로. 줄바꿈은 주소가 아니므로 걷는다
const oneLine = (f: FormData): FormData => ({ ...f, noteUrl: String(f.noteUrl ?? '').replace(/[\r\n]+/g, '') })
const longAddress = (cells: ResolvedCell[]) => cells.map((c) => (c.key === 'noteUrl' ? ({ ...c, type: 'textarea', rows: 2 } as ResolvedCell) : c))
const nodesOf = (cells: ResolvedCell[]): LigandNode[] => [{ type: 'block', columns: 2, variant: 'table', labelWidth: '5.5em', fields: cells.map((c) => ({ ...c, span: 2 })) }]

// 저장한 주소는 지워도 고친 기록과 백업에 남는다 (docs/security/security-bookshelf.md BS19)
const EXAMPLE_NOTE = <p className="kb-sec__note">예제 파일은 한 줄에 주소 하나, 다섯까지. 로그인이 든 주소나 기한이 있는 내려받기 주소는 적지 않는다.</p>

// 웹은 새 탭, 앱은 새 탭 없이. 누를 때만 연다
// of = 같은 단추가 여럿일 때 화면 읽기가 덧붙여 읽을 이름
function OpenLink({ href, app, label, of }: { href: string; app: string | null; label: string; of?: string }) {
  const tab = app === null ? { target: '_blank' } : { 'data-app-link': app }
  return (
    <a className="btn" data-size="sm" href={href} rel="noopener noreferrer" aria-label={of && `${label} — ${of}`} {...tab}>
      {label}
    </a>
  )
}

type DetailProps = {
  id: string
  book: Book
  raw: Row
  table: string
  cells: ResolvedCell[]
  guard: LeaveGuard
  labels: Label[] // 살아 있는 레이블, 설정의 차례
  pickLabels: RenderFieldMap // 고치기의 책 레이블 칸
  onChanged: (m: string) => Promise<void>
}

function BookDetail({ id, book, raw, table, cells: given, guard, labels, pickLabels, onChanged }: DetailProps) {
  const root = useRef<HTMLDivElement>(null)
  const Piece = use(BookPieceContext)
  const cells = useMemo(() => longAddress(given), [given])
  const edit = useRowEdit({ root, table, row: raw, cells, clean: oneLine, onDone: onChanged })
  const { editing } = edit
  const { mark } = guard
  const dirty = editing && edit.dirty
  useEffect(() => {
    mark('row', dirty)
    return () => mark('row', false)
  }, [dirty, mark])
  const nodes = useMemo(() => nodesOf(cells), [cells])
  // 책 레이블 칸: 보기는 붙인 차례의 칩으로. 둘 이상이면 어느 선반에 서는지 글로도
  const worn = labelsInOrder(book.labelIds, labels)
  const labelView: RenderFieldMap = {
    labelIds: () => (
      <div className="lig-field">
        <div className="lig-field-view">{book.labelIds.length ? <LabelChips labels={worn} max={99} named /> : '-'}
          {worn.length > 1 && <span className="bs-shelf">꽂을 선반: {worn[0].name}</span>}
        </div>
      </div>
    ),
  }
  // 예제 파일 칸: 보기에서는 주소 대신 이름만 (주소에는 컴퓨터의 폴더가 들 수 있다). 여는 단추는 아래 묶음에
  const examples = exampleLinksOf(book.exampleUrls)
  const exampleView: RenderFieldMap = {
    exampleUrls: () => {
      const text = examples.map((x) => x?.name ?? CLOSED_LINK).join('\n')
      return (
        <div className="lig-field lig-field--textarea">
          <div className="lig-field-size" aria-hidden="true" data-text={`${text}\u200b`} style={{ '--lig-rows': 2 } as CSSProperties} />
          <div className="lig-field-view">{text || '-'}</div>
        </div>
      )
    },
  }
  const form = editing ? edit.value : toForm(raw, cells)
  const change = (next: FormData) => edit.change(pairColors(next, form))
  const now = { title: String(form.title ?? ''), author: String(form.author ?? ''), publisher: String(form.publisher ?? ''), ...colorsIn(form) } // 고치는 동안의 표지는 적는 대로 바뀐다
  const renderField = { ...(editing ? pickLabels : { ...labelView, ...exampleView }), ...colorCells(now, editing) }
  const note = noteLinkOf(book.noteUrl)
  const state = stateText(book)
  const by = [book.author, book.reading && (state === '읽는 중' ? state : `읽는 중 ${state}`)].filter(Boolean).join(' · ') // 책장의 책 아래에는 표시만 있다
  return (
    <div className="kb-exp" id={id} ref={root}>
      <div className="kb-exp__head">
        <Head size="sm" actions={<EditBar edit={edit} root={root} onTrash={() => guard.ask(() => void edit.trash(), '버리고 지우기')} />}>
          <div className="bs-head">
            <Cover book={now} />
            <div>
              <p className="kb-exp__title">
                <strong>{book.title}</strong>
              </p>
              {by && <p className="kb-sec__note">{by}</p>}
            </div>
          </div>
        </Head>
        <EditError edit={edit} />
        <Cells cells={edit.adapter}>
          <LigandLayout nodes={nodes} value={form} mode={editing ? 'edit' : 'view'} renderField={renderField} onChange={change} />
        </Cells>
        {editing && EXAMPLE_NOTE}
      </div>

      <section className="kb-sec" aria-labelledby={`${id}-left`}>
        <h4 id={`${id}-left`} className="kb-sec__h">
          이 책에서 남긴 것
        </h4>
        {note.kind === 'none' ? (
          <p className="kb-sec__note">가리키는 노트가 없다</p>
        ) : note.kind === 'blocked' ? (
          <p className="kb-sec__note">열 수 없는 주소 — https나 Obsidian의 주소 복사로 적는다</p>
        ) : (
          <div className="lb-go">
            {note.kind === 'web' ? <OpenLink href={note.href} app={null} label="열기 ↗" /> : <OpenLink href={note.href} app="obsidian" label="Obsidian에서 열기" />}
            {note.place && <span className="lb-twin">{note.place}</span>}
          </div>
        )}
      </section>

      {examples.length > 0 && (
        <section className="kb-sec" aria-labelledby={`${id}-examples`}>
          <h4 id={`${id}-examples`} className="kb-sec__h">
            예제 파일
          </h4>
          <ul className="bs-examples" role="list">
            {examples.map((x, i) => (
              <li key={i} className="lb-go">
                {x ? (
                  <>
                    <OpenLink href={x.href} app={x.app} label={x.app ? `${x.appName}에서 열기` : '열기 ↗'} of={x.name} />
                    <span className="lb-twin">{x.name}</span>
                  </>
                ) : (
                  <span className="kb-sec__note">{CLOSED_LINK}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {Piece && (
        <Piece
          book={{ id: book.id, title: book.title, isbn: book.isbn }}
          off={editing}
          onIsbn={async (isbn, said) => {
            await patchRow(table, book.id, { isbn })
            await onChanged(said)
          }}
        />
      )}
    </div>
  )
}
