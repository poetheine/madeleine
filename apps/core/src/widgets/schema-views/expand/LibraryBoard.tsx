import { LigandLayout, type FormData, type LigandNode, type RenderFieldMap } from '@madeleine/ligand'
import type { ListMode, PageSchema } from '@schemas/page-schema'
import { use, useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { Link } from 'react-router'
import { filterSummary, LabelChips, labelIdsOf, labelsOfRow, type Label, type LabelFilter } from '@/entities/label'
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
import { booksIn, rowsOf } from './library/rows'
import { SpineLegend, Spines } from './library/Spines'
import { byTitle, CLOSED_LINK, exampleLinksOf, findBooks, metaText, noteLinkOf, stateText, toBook, type Book } from './libraryRows'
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
  const settingsTo = `${useOwnPersona().base}/settings#labels`
  const lf = useLabelFilter(true, null)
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
  const labelsOf = (b: Book) => labelsOfRow(b.labelIds, shownLabels)
  const [q, setQ] = useState('')
  const finding = !!q.trim()
  const found = findBooks(q, all, labelsOf)
  const kept = filtering ? found.filter((b) => lf.keeps(b.labelIds)) : found
  // 책장에서는 선반에 선 차례로 다닌다. 맞지 않는 책은 서 있되 건너뛴다
  const shelves = useMemo(() => (standing ? rowsOf(all, shownLabels) : []), [standing, all, shownLabels])
  const hits = new Set(kept.map((b) => b.id))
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
    onAddress: lf.fromAddress,
    onMessage,
  })
  const { openId, setOpenId, open, active, view, conv, setSaid, round, guard, toFirst } = list
  const openRaw = rows?.find((r) => r.id === openId)
  const setFilter = (f: LabelFilter) => {
    lf.setFilter(f)
    toFirst()
  }
  const addBook = () => {
    // 책장에서는 폼에서 Esc를 누르면 초점이 이 단추로 온다. 다시 누르면 적던 폼으로
    if (standing && openId === 'new') return list.detailProps.asideRef.current?.querySelector<HTMLElement>('.row-editor input:not([type=checkbox])')?.focus()
    guard.ask(() => {
      setSaid('')
      setOpenId('new')
    })
  }
  // 새 책 폼: 레이블이 0개면 빈 고르기 칸을 그리지 않는다
  const newCells = shownLabels.length ? cells : cells.filter((c) => c.key !== 'labelIds')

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
      <RowEditor key={`new-${round}`} page={page} cells={newCells} row={null} defaults={NEW_BOOK} mocked={false} title="새 책" size="sm" foot={EXAMPLE_NOTE} onDone={(m) => void list.added(m)} onDirty={(d) => guard.mark('new', d)} />
    ) : open && openRaw ? (
      <BookDetail key={`${open.id}-${round}`} id={`${base}-detail`} book={open} raw={openRaw} table={table} cells={cells} guard={guard} labels={shownLabels} settingsTo={settingsTo} onChanged={list.changed} />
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
    } else if (e.key === 'Escape' && openId === null) {
      e.preventDefault()
      setQ('')
      toFirst()
    }
  }

  // 책장에서의 Esc: 왼쪽 어디서든 펼친 책이나 새 책의 폼을 접는다. 오른쪽 칸에서는 목록처럼 먼저 책으로 돌아온다 (Detail)
  const onBoardKey = (e: KeyboardEvent) => {
    if (!standing || openId === null || e.key !== 'Escape' || e.defaultPrevented || e.nativeEvent.isComposing || (e.target as Element).closest('.kb-detail')) return
    e.preventDefault()
    list.detailProps.onClose()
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
              <Spines base={base} rows={shelves} hits={hits} marked={finding || filtering} openId={typeof openId === 'number' ? openId : null} stop={active} onPick={list.clickRow} onMove={(id, then) => list.moveTo(id, undefined, then)} />
              <p id={`${base}-keys`} className="bs-hint">
                화살표로 책을 옮기고 Enter로 책 정보를 여닫는다. 레이블이 여럿인 책은 그 가운데 책이 가장 많은 선반에 선다.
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
  settingsTo: string
  onChanged: (m: string) => Promise<void>
}

function BookDetail({ id, book, raw, table, cells: given, guard, labels, settingsTo, onChanged }: DetailProps) {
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
  const pickLabels = editing && labels.length > 0
  // 레이블 칸: 보기는 같은 자리에 칩으로 (높이는 고치기의 선택지 줄과 같게), 만든 레이블이 없으면 고치기에 설정으로 가는 한 줄
  const labelView: RenderFieldMap = {
    labelIds: () => (
      <div className="lig-field">
        <div className="lig-field-size lig-field-size--options" aria-hidden="true">
          {labels.map((l) => (
            <span key={l.id} className="lig-field-size__option" data-text={l.name} />
          ))}
        </div>
        <div className="lig-field-view">{editing ? <Link to={settingsTo}>설정에서 레이블을 만든다 ↗</Link> : book.labelIds.length ? <LabelChips labels={labelsOfRow(book.labelIds, labels)} max={99} named /> : '-'}</div>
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
  const renderField = { ...(!pickLabels && labelView), ...(!editing && exampleView) }
  const note = noteLinkOf(book.noteUrl)
  const state = stateText(book)
  const by = [book.author, book.reading && (state === '읽는 중' ? state : `읽는 중 ${state}`)].filter(Boolean).join(' · ') // 책장의 책 아래에는 표시만 있다
  return (
    <div className="kb-exp" id={id} ref={root}>
      <div className="kb-exp__head">
        <Head size="sm" actions={<EditBar edit={edit} root={root} onTrash={() => guard.ask(() => void edit.trash(), '버리고 지우기')} />}>
          <p className="kb-exp__title">
            <strong>{book.title}</strong>
          </p>
          {by && <p className="kb-sec__note">{by}</p>}
        </Head>
        <EditError edit={edit} />
        <Cells cells={edit.adapter}>
          <LigandLayout nodes={nodes} value={editing ? edit.value : toForm(raw, cells)} mode={editing ? 'edit' : 'view'} renderField={renderField} onChange={edit.change} />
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
