import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { ApiError } from '@madeleine/foundry/api'
import { errorReason, useMock } from '@madeleine/foundry/lib'
import { Button, CaptureHidden } from '@madeleine/foundry/ui'
import { dropEdit, lookWrite, writeBook, type Wrote, type WriteCell, type WritePreview } from '../../../entities/book'
import { CHECK_LABELS } from '../../../entities/manifest'
import { CLOSED_ID } from './Closed'
import './book-files.css'

// 화면에서 고친 것을 파일에 적기: 단추 → 칸마다 지금 값과 적을 값 → 확인. 버리기는 칸 하나씩이고 한 번 더 묻는다.
// 적는 것은 본 것 전부다 — 서버가 본 것의 지문을 다시 셈해, 그사이 바뀌었으면 적지 않고 새로 보인다 (docs/security/security-first-book.md 10절)
// 단추는 책의 안내 안에 서고(entities/book BookNotices) 보인 것은 그 아래에 선다. home = 안내가 사라져 돌아갈 단추가 없을 때 초점이 갈 곳
// onWrote = 적고 들이기까지 끝났다. hush = 앞서 한 일의 말을 지운다 (파일에서 다시 들일 때)
export function useWriteBack(bookId: string, closed: string | undefined, onDone: () => void, home: RefObject<HTMLElement | null>, onWrote?: () => void) {
  const { on } = useMock()
  const [seen, show] = useState<WritePreview | null>(null)
  const [round, setRound] = useState(0) // 새 미리 보기마다 줄을 새로 세운다 — 열려 있던 버리기 확인이 바뀐 값에 남지 않게
  const setSeen = (next: WritePreview | null) => (show(next), setRound((n) => n + 1))
  const [wrote, setWrote] = useState<Wrote | null>(null)
  const [said, setSaid] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const opener = useRef<HTMLElement>(null)
  const panel = useRef<HTMLElement>(null)
  const note = useRef<HTMLParagraphElement>(null)
  const open = !!seen || !!wrote
  useEffect(() => {
    if (open) panel.current?.focus()
  }, [open, !!wrote])

  const run = async (go: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    setSaid(null)
    try {
      await go()
    } catch (e) {
      setSaid({ tone: 'error', text: e instanceof Error ? e.message : '' })
      const body = e instanceof ApiError ? (e.body as { preview?: WritePreview; wrote?: Omit<Wrote, 'filed'> } | undefined) : undefined
      if (body?.preview) setSeen(body.preview) // 본 것과 달라졌다 → 새로 보인다
      if (body?.wrote) {
        // 파일에는 적혔다 → 어디에 적었고 직전 파일이 어디 있는지까지
        setWrote({ ...body.wrote, filed: 0 })
        setSeen(null)
        onDone()
      }
      panel.current?.focus()
    } finally {
      setBusy(false)
    }
  }
  const look = () => run(async () => (setWrote(null), setSeen(await lookWrite(bookId))))
  const write = (seal: string) =>
    run(async () => {
      setWrote(await writeBook(bookId, seal))
      setSeen(null)
      onWrote?.()
      onDone()
    })
  const drop = (cell: WriteCell) =>
    run(async () => {
      const { preview } = await dropEdit(bookId, cell.seal, cell.ids)
      setSeen(preview.cells.length ? preview : null)
      setSaid({ tone: 'ok', text: preview.cells.length ? '고침 하나를 버렸다. 화면의 값은 파일의 값으로 돌아갔다' : '고침을 버렸다. 파일에 적을 고침이 남아 있지 않다' })
      setTimeout(() => (preview.cells.length ? panel : note).current?.focus()) // 마지막 것을 버리면 안내가 단추와 함께 사라진다
      onDone()
    })
  const close = () => {
    setSeen(null)
    setWrote(null)
    setSaid(null)
    ;(opener.current ?? home.current)?.focus()
  }

  const count = (...states: WriteCell['state'][]) => seen?.cells.filter((c) => states.includes(c.state)).length ?? 0
  const [changes, choose] = [count('write'), count('clash', 'gone')]
  const message = said && (
    <p ref={note} tabIndex={-1} className={said.tone === 'error' ? 'error' : undefined} role={said.tone === 'error' ? 'alert' : 'status'}>
      {said.tone === 'ok' ? said.text : errorReason(said.text, on) || '하지 못했다'}
    </p>
  )
  const button = (label: string) => <Button ref={opener} label={label} pressed={!!seen} disabled={!!closed || busy} describedBy={closed ? CLOSED_ID : undefined} onClick={() => (seen ? close() : void look())} />
  const shown = (open || said) && (
    <div className="book-files">
      {!open && message}
      {seen && (
        <section ref={panel} tabIndex={-1} className="book-files book-files--done" aria-label="파일에 적을 것">
          {on ? (
            <CaptureHidden what="파일에 적을 고침" />
          ) : (
            <>
              <p>
                <strong>{choose ? `먼저 고를 칸 ${choose}` : !changes ? '파일에서 바뀔 것이 없다' : seen.stop ? `화면에서 고친 ${changes}칸이 파일에 없다` : `파일에서 ${changes}칸이 바뀐다`}</strong>
                {!seen.stop && seen.cells.length > changes && ` · 바뀌지 않는 칸 ${seen.cells.length - changes}`}: <code>{seen.file}</code>
              </p>
              {seen.stop && (
                <p className="error" role="alert">
                  적지 못한다: {seen.stop}
                </p>
              )}
              {seen.others?.changed && <OtherPlaces others={seen.others} then={seen.stop ? '' : changes ? '적은 뒤 함께 들인다. ' : '함께 들인다. '} />}
              {message}
              <ul className="write-back">
                {seen.cells.map((c) => (
                  <CellRow key={`${round}|${c.target}|${c.field}`} cell={c} busy={busy} onDrop={() => void drop(c)} />
                ))}
              </ul>
              {seen.candidate && <p className="stale-note">옛 후보 파일(desk/collect/manifest.candidate.json)이 있다. 나중에 <code>manifest:apply</code>를 돌리면 지금 적은 것이 되돌아간다</p>}
              {seen.leftovers && (
                <p className="stale-note">
                  앞서 쓰다가 끊겨 남은 임시 파일이 같은 폴더에 있다. 앱은 지우지 않는다: <code>{seen.leftovers.join(' · ')}</code>
                </p>
              )}
              {seen.seal && changes > 0 && <p>편집기에 이 파일이 열려 있으면 먼저 저장하고 닫는다. 빼고 싶은 칸은 먼저 버린다.</p>}
            </>
          )}
          <div className="book-files__form">
            {seen.seal && !on && <Button label={busy ? '적는 중…' : changes ? `${changes}칸을 파일에 적기` : '고침 닫기'} kind="primary" disabled={busy} onClick={() => void write(seen.seal!)} />}
            <Button label="그만두기" disabled={busy} onClick={close} />
          </div>
        </section>
      )}
      {wrote && (
        <section ref={panel} tabIndex={-1} className="book-files book-files--done" role="status" aria-label="파일에 적은 결과">
          {message}
          {on ? <CaptureHidden what="적은 파일의 자리" /> : <Done wrote={wrote} />}
          <Button label="닫기" size="sm" onClick={close} />
        </section>
      )}
    </div>
  )
  return { button, panel: shown, hush: () => setSaid(null) }
}

const Done = ({ wrote }: { wrote: Wrote }) => (
  <>
    {wrote.file ? (
      <p>
        파일에 적었다: <code>{wrote.file}</code>
      </p>
    ) : (
      <p>적을 것이 없어 파일은 그대로다. 파일의 지금 값을 들이고 고침을 닫았다</p>
    )}
    {wrote.file && wrote.place === 'given' && <p>책 저장소에 바뀐 파일이 하나 있다. 커밋은 직접 한다.</p>}
    {wrote.backup && (
      <p className="muted">
        적기 직전의 파일을 남겨 두었다: <code>{wrote.backup}</code>. 되돌리려면 이것을 그 자리에 베낀 뒤 “파일에서 다시 들이기”를 누른다
      </p>
    )}
  </>
)

// 파일의 다른 곳: 값은 보이지 않고 글의 수만 (docs/security/security-book-drift.md BD10). 글이 크게 줄었으면 다른 판의 파일을 열어 둔 것일 수 있다
function OtherPlaces({ others: o, then }: { others: NonNullable<WritePreview['others']>; then: string }) {
  const counts = [['더해진 글', o.added], ['사라진 글', o.gone], ['제목이 바뀐 글', o.retitled]].filter(([, n]) => n)
  return (
    <p>
      파일의 다른 곳도 바뀌었다. {then}글 {o.before}편 → {o.after}편
      {counts.map(([name, n]) => ` · ${name} ${n}`)}
    </p>
  )
}
const CHANGED = { title: '제목이', file: '원고 파일이', no: '글 번호가' } as const

const FIELDS: Record<string, string> = { description: '메모', 'checks.facts': '사실 점검', 'checks.metaphor': '은유 점검', include: '책에 넣음' }

function CellRow({ cell, busy, onDrop }: { cell: WriteCell; busy: boolean; onDrop: () => void }) {
  const [asking, setAsking] = useState(false)
  const stay = useRef<HTMLElement>(null)
  const opener = useRef<HTMLElement>(null)
  useEffect(() => {
    if (asking) stay.current?.focus()
  }, [asking])
  const id = cell.target.slice(cell.target.indexOf(':') + 1)
  const name = `${cell.title ?? id} — ${FIELDS[cell.field] ?? cell.field}`
  const mark = cell.state === 'clash' ? '파일에서도 바뀜' : cell.state === 'gone' ? `파일에 없는 ${cell.target.startsWith('group:') ? '묶음' : '글'}` : ''
  const times = cell.ids.length > 1 ? ` · 고친 것 ${cell.ids.length}번` : ''
  return (
    <li aria-label={mark ? `${name}, ${mark}` : name}>
      <p>
        <strong>{cell.title ?? '(제목 없음)'}</strong> <span className="muted">{id}</span> · {FIELDS[cell.field] ?? cell.field}
        <span className="muted">{times}</span>
        {mark && <span className="write-back__mark">{mark}</span>}
      </p>
      {cell.state === 'file' ? (
        <p>{cell.back ? '여러 번 고쳤지만 처음 값으로 돌아왔다' : '파일에 없는 글이고 화면의 값도 비어 있다'}. 다시 들이면 파일을 따른다</p>
      ) : cell.state === 'same' ? (
        <p>{cell.back ? '여러 번 고쳤지만 처음 값으로 돌아왔다. 파일은 바뀌지 않는다' : '이미 파일에 같은 값이 있다. 파일은 바뀌지 않는다'}</p>
      ) : (
        <dl>
          <dt>{cell.state === 'gone' ? '고치기 앞의 값 (파일에는 없다)' : '지금 파일'}</dt>
          <dd>
            <Value field={cell.field} value={cell.now} />
          </dd>
          <dt>적을 값</dt>
          <dd>
            <Value field={cell.field} value={cell.next} />
          </dd>
        </dl>
      )}
      {cell.changed?.map((c) => (
        <p key={c.what} className="write-back__changed">
          파일에서 {CHANGED[c.what]} 바뀌었다: {c.was ?? '없음'} → {c.now ?? '없음'}. 같은 글인지 본다
        </p>
      ))}
      {cell.state === 'gone' && cell.field === 'description' && <p>메모가 필요하면 베껴 둔 뒤 버린다</p>}
      {cell.adds && <p className="muted">이 글에는 점검표가 없다. {FIELDS[cell.adds] ?? cell.adds} 칸도 빈 값(null)으로 함께 생긴다</p>}
      {cell.state !== 'same' && cell.state !== 'file' &&
        (asking ? (
          <div className="book-files__form" role="group" aria-label={`${name} 버리기 확인`}>
            <span>화면에서 고친 이 값을 버린다. 화면의 값은 위의 “{cell.state === 'gone' ? '고치기 앞의 값' : '지금 파일'}”로 돌아간다.</span>
            <Button ref={stay} label="그대로 두기" size="sm" onClick={() => (setAsking(false), setTimeout(() => opener.current?.focus()))} />
            <Button label="버리기" kind="danger" size="sm" disabled={busy} onClick={onDrop} />
          </div>
        ) : (
          <Button ref={opener} label={`${name}: 이 고침 버리기`} size="sm" disabled={busy} onClick={() => setAsking(true)}>
            이 고침 버리기
          </Button>
        ))}
    </li>
  )
}

function Value({ field, value }: { field: string; value: unknown }): ReactNode {
  if (value === null || value === undefined || value === '') return <span className="muted">없음</span>
  if (field === 'include') return value ? '넣음' : '안 넣음'
  if (field.startsWith('checks.')) return CHECK_LABELS[String(value)] ?? String(value)
  return typeof value === 'string' ? (
    // 긴 메모: 줄바꿈을 지키고, 길면 이 안에서 밀린다
    <div className="write-back__text" tabIndex={value.length > 200 ? 0 : undefined}>
      {value}
    </div>
  ) : (
    <code>{JSON.stringify(value)}</code>
  )
}
