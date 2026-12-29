import { useDeferredValue, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useParams } from 'react-router'
import { DOC_WHY, DOCS_BACKUPS, DOCS_FOLDER, DocText, editedText, isDocName, type DocView, type LoadCheckbox } from '@/entities/document'
import { situationFrom, useSituations, veiled } from '@/entities/situation'
import { SITE } from '@/shared/config'
import { WHY } from '@/shared/draft'
import { TextField, type TextFieldHandle } from '@/widgets/input-module'
import { useMock } from '@madeleine/foundry/lib'
import { Button, useLeaveGuard, type Asked } from '@madeleine/foundry/ui'
import { looksLikeSituation } from '@schemas/situation-schema'
import { useDocument } from '../model/useDocument'
import './document-page.css'

// 문서 하나의 화면 `/<앱>/<Lens>/document/<이름>` (docs/spec/spec-document-card.md 5절): 왼쪽에 글 칸, 오른쪽에 미리 보기. 고치는 곳은 여기뿐이다.
// 갈무리 보기에서는 덮개가 서고 이 화면은 그리지 않는다 (app/capture-ready.ts). 글이나 문서의 이름을 탭 제목에 넣지 않는다
export function DocumentPage({ checkbox }: { checkbox?: LoadCheckbox }) {
  const { name = '' } = useParams()
  if (!isDocName(name)) return <Plain text="그런 이름의 문서는 없다. 이름은 영문 소문자 · 숫자 · - 만, 64자까지다" />
  if (SITE.id !== 'author') return <Plain text="이 사이트는 문서를 열지 않는다. 쓰는 사이트에서 연다" />
  return <Document key={name} name={name} checkbox={checkbox} />
}

const Plain = ({ text }: { text: string }) => (
  <div className="page">
    <div className="page__head">
      <h2>문서</h2>
    </div>
    <p className="muted" role="status">
      {text}
    </p>
  </div>
)

const SIDE_BY_SIDE = 900 // 이보다 좁게 받으면 둘을 오간다
const whenText = (iso: string) => new Date(iso).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })

// 제목에 설 이름. 상황의 문서는 파일 이름이 상황의 id라 상황의 이름으로 — 읽는 중이거나 없는 상황이면 빈 글 (id를 보이지 않는다)
function useShownName(name: string): string {
  const all = useSituations()
  const { on } = useMock()
  if (!looksLikeSituation(name)) return name
  const at = situationFrom(all, name)
  return 'situation' in at ? veiled(at.situation, on).label : ''
}

function Document({ name, checkbox }: { name: string; checkbox?: LoadCheckbox }) {
  const { doc, failed, reload, changed, dirty, unkept, note, busy, onText, save, keep, openFile, dropAside, discard, discardAll } = useDocument(name)
  const shown = useShownName(name)
  const field = useRef<TextFieldHandle>(null)
  const { mark, asked } = useLeaveGuard(() => {}) // 나가도 글은 이 브라우저에 남는다
  useEffect(() => mark(name, dirty), [mark, name, dirty])
  useEffect(() => () => mark(name, false), [mark, name])
  const stuck = doc?.file.state === 'unreadable' && !dirty && !doc.conflict
  const canSave = !!doc && !busy && changed && !stuck && doc.conflict?.state !== 'unreadable' && (doc.text.trim() !== '' || (doc.conflict ?? doc.file).state === 'ready')
  const saveNow = (over = false) => field.current?.settled((t) => void save(t, over))

  // ⌘/Ctrl+S — 화면 어디에서나. 조합 중이면 조합이 끝난 글로
  const latest = useRef(() => {})
  latest.current = () => (busy || canSave) && saveNow() // 저장하는 중이면 이어서 저장한다
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.code !== 'KeyS') return
      e.preventDefault()
      if (!e.repeat) latest.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (failed && !doc) return <Closed text={`문서를 열지 못했다 — ${failed}`} onAgain={reload} />
  if (!doc) return <Plain text="읽는 중…" />
  if (stuck && doc.file.state === 'unreadable') return <Closed text={`읽을 수 없다 — ${DOC_WHY[doc.file.why] ?? DOC_WHY.failed}. 건드리지 않았다`} onAgain={reload} />
  const { file, conflict, asides } = doc
  const state = busy ? '저장하는 중…' : note || (changed ? '저장하지 않은 글이 있다' : file.state === 'ready' ? editedText(file.editedAt, Date.now()) : '아직 파일이 없다. 저장할 때 만든다')
  return (
    <div className="document" data-fill>
      <header className="document__head">
        <h2 id="document-title">
          문서{shown && <> <small>{shown}</small></>}
        </h2>
        <span role="status" data-document-state>
          {state}
        </span>
        <Button label="저장" kind="primary" disabled={!canSave} onClick={() => saveNow()} />
      </header>
      {asked && <Leaving asked={asked} canSave={canSave} busy={busy} onSave={() => field.current?.settled((t) => void save(t).then((ok) => (ok && keep() ? asked.go() : asked.stay())))} onKeep={keep} onDiscard={discardAll} />}
      {unkept && (
        <p className="document__note" role="alert" data-document-unkept>
          치던 글이 이 브라우저에 남지 않는다 — {WHY[unkept]}. 새로 고치면 사라지니 저장하거나 복사해 둔다
        </p>
      )}
      {doc.restoredAt && !conflict && changed && (
        <div className="document__note" role="status" data-document-restored>
          <span>저장하지 않은 글이 이 브라우저에 남아 있어 되살렸다 ({whenText(doc.restoredAt)}).</span>
          <Button label="버리기" size="sm" kind="danger" disabled={busy} onClick={discard} />
        </div>
      )}
      {conflict && <Conflict now={conflict} restoredAt={doc.restoredAt} busy={busy} blank={doc.text.trim() === ''} onMine={() => saveNow(true)} onFile={openFile} onDiscard={discard} onAgain={reload} />}
      {asides.map((aside, i) => (
        <details key={i} className="document__aside" open data-document-aside>
          <summary>옆에 둔 내 글{aside.why && ` — 이 브라우저에 남지 않는다 (${WHY[aside.why]}). 복사해 둔다`}</summary>
          <textarea readOnly aria-label="옆에 둔 내 글" value={aside.text} />
          <span className="document__acts">
            <Copy text={aside.text} />
            <Button label="버리기" size="sm" kind="danger" onClick={() => dropAside(aside)} />
          </span>
        </details>
      ))}
      <Sides checkbox={checkbox} text={doc.text} onText={onText} field={field} />
      <details className="document__about">
        <summary>이 글이 있는 곳</summary>
        <p>
          앱의 자료 폴더 안 <code>{DOCS_FOLDER}</code>의 마크다운 파일 하나다. 앱의 길로는 이 화면에만 내준다. 파일을 열 수 있는 프로그램(에이전트 포함)은 막지 못한다.
        </p>
        <p>
          지운 글은 <code>{DOCS_BACKUPS}</code>의 직전 파일에 남는다(저장 열 번까지). DB 백업에는 들지 않는다. 백업하려면 <code>{DOCS_FOLDER}</code> 폴더를 따로 복사한다.
        </p>
      </details>
    </div>
  )
}

const Closed = ({ text, onAgain }: { text: string; onAgain: () => void }) => (
  <div className="page">
    <div className="page__head">
      <h2>문서</h2>
    </div>
    <p role="alert">{text}</p>
    <Button label="다시 읽기" onClick={onAgain} />
  </div>
)

function Sides({ text, onText, checkbox, field }: { text: string; onText: (t: string) => void; checkbox?: LoadCheckbox; field: React.RefObject<TextFieldHandle | null> }) {
  const box = useRef<HTMLDivElement>(null)
  const [wide, setWide] = useState(true)
  const [side, setSide] = useState<'write' | 'look'>('write')
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const read = () => setWide(el.clientWidth >= SIDE_BY_SIDE)
    read()
    const watch = new ResizeObserver(read)
    watch.observe(el)
    const area = el.querySelector('textarea')
    if (area) area.scrollTop = area.scrollHeight // 커서가 선 끝으로
    return () => watch.disconnect()
  }, [])
  const later = useDeferredValue(text) // 긴 글에서 치는 것이 미리 보기를 기다리지 않게
  return (
    <div ref={box} className="document__box">
      {!wide && (
        <div className="document__sides" role="group" aria-label="보이는 쪽">
          <Button label="글" size="sm" pressed={side === 'write'} onClick={() => setSide('write')} />
          <Button label="미리 보기" size="sm" pressed={side === 'look'} onClick={() => setSide('look')} />
        </div>
      )}
      <div className="document__split" data-wide={wide || undefined}>
        <div className="document__write" hidden={!wide && side !== 'write'}>
          <TextField ref={field} id="document-text" name="document-text" labelledBy="document-title" placeholder={'지금 무엇을 왜 하고 있나\n\n돌아오면 먼저 할 것\n- [ ] 할 일 하나'} text={text} onText={onText} />
        </div>
        {(wide || side === 'look') && (
          <div className="document__look" role="region" aria-label="미리 보기" tabIndex={0}>
            <DocText text={later} checkbox={checkbox} />
          </div>
        )}
      </div>
    </div>
  )
}

function Conflict({ now, restoredAt, busy, blank, onMine, onFile, onDiscard, onAgain }: { now: DocView; restoredAt: string | null; busy: boolean; blank: boolean; onMine: () => void; onFile: () => void; onDiscard: () => void; onAgain: () => void }) {
  const head = useRef<HTMLHeadingElement>(null)
  useEffect(() => head.current?.focus(), [])
  return (
    <section className="document__conflict" aria-labelledby="document-conflict" data-document-conflict={now.state}>
      <h3 id="document-conflict" ref={head} tabIndex={-1}>
        {now.state === 'ready' ? '그사이 파일이 바뀌었다' : now.state === 'none' ? '그사이 파일이 사라졌다' : '이제 파일을 읽을 수 없다'}
      </h3>
      <p>
        {restoredAt && `이 브라우저에 남아 있던 글(${whenText(restoredAt)})을 되살렸다. `}
        덮지 않았다. 내 글은 아래 칸에 그대로 있다.{now.state === 'unreadable' && ` ${DOC_WHY[now.why] ?? DOC_WHY.failed}.`}
      </p>
      {now.state === 'ready' && <textarea readOnly aria-label="지금 파일의 글" value={now.text} />}
      <span className="document__acts">
        {now.state !== 'unreadable' && <Button label="내 글로 저장" size="sm" disabled={busy || (blank && now.state === 'none')} onClick={onMine} />}
        {now.state === 'ready' && <Button label="파일의 글을 열기" size="sm" disabled={busy} onClick={onFile} />}
        {now.state === 'ready' && <small>내 글로 저장하면 지금 파일의 글은 직전 파일에 남는다</small>}
        {now.state === 'none' && <Button label="내 글 버리기" size="sm" kind="danger" disabled={busy} onClick={onDiscard} />}
        {now.state === 'unreadable' && <Button label="다시 읽기" size="sm" onClick={onAgain} />}
      </span>
    </section>
  )
}

function Leaving({ asked, canSave, busy, onSave, onKeep, onDiscard }: { asked: Asked; canSave: boolean; busy: boolean; onSave: () => void; onKeep: () => boolean; onDiscard: () => void }) {
  const stay = useRef<HTMLElement>(null)
  const [lost, setLost] = useState(false) // 남기지 못했다 → 나가지 않는다
  useEffect(() => {
    const t = window.setTimeout(() => stay.current?.focus())
    return () => window.clearTimeout(t)
  }, [])
  return (
    <div className="document__note" role="alert" data-document-leaving>
      <span>{lost ? '이 브라우저에 남기지 못해 나가지 않았다. 저장하거나 복사해 둔다.' : '저장하지 않은 글이 있다.'}</span>
      <Button ref={stay} label="계속 고치기" size="sm" onClick={asked.stay} />
      <Button label="저장하고 나가기" size="sm" disabled={!canSave} onClick={onSave} />
      <Button label="이 브라우저에 두고 나가기" size="sm" onClick={() => (onKeep() ? asked.go() : setLost(true))} />
      {lost && (
        <Button
          label="버리고 나가기"
          disabled={busy}
          size="sm"
          kind="danger"
          onClick={() => {
            onDiscard()
            asked.go()
          }}
        />
      )}
    </div>
  )
}

function Copy({ text }: { text: string }) {
  const [said, setSaid] = useState('')
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setSaid('복사했다')
    } catch {
      setSaid('복사하지 못했다. 위의 글을 골라 복사한다')
    }
  }
  return (
    <>
      <Button label="복사" size="sm" onClick={() => void copy()} />
      <small role="status">{said}</small>
    </>
  )
}
