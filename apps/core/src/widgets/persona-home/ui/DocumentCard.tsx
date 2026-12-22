import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { clipText, DOC_WHY, documentPath, DocText, editedText, getDocument, isDocName, type DocView } from '@/entities/document'
import { SITE } from '@/shared/config'
import { HIDDEN_TEXT, useMock } from '@madeleine/foundry/lib'
import { usePersona } from '@madeleine/foundry/persona'
import { useNow } from '../model/useNow'
import { CardFace } from './CardFace'
import type { HomeCardProps } from './pieces'
import './document-card.css'
import { keyBlocked } from '@madeleine/foundry/api'

// 문서 카드 (docs/spec/spec-document-card.md 4절): 자료 폴더의 마크다운 하나를 처음(또는 끝)에서부터 들어가는 만큼 보인다. 읽기만 하고, 고치기는 전용 페이지에서.
// 갈무리 보기 · 개발 사이트 · 예시에서는 묻지 않는다. 갈무리 보기는 기본 카드를 가려 주지 않으므로 카드가 스스로 가린다 — 글도 고친 때도, 파일이 있는지도
const SAMPLE = '가을 장터 준비. 상자 크기를 정하면 나머지가 풀린다.\n\n돌아오면 먼저 할 것\n\n- 상자 두 가지를 주문한다\n- 신청서의 빈칸을 채운다'
type State = { state: 'loading' } | { state: 'failed'; why: string } | DocView

export function DocumentCard({ c, h, screenName, still, sample = false, head }: HomeCardProps) {
  const { on } = useMock()
  const { base } = usePersona()
  const now = useNow()
  const name = isDocName(c.source.doc) ? c.source.doc : null
  const closed = SITE.id !== 'author'
  const quiet = on || closed || sample || !name
  const [got, setGot] = useState<State>({ state: 'loading' })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    setGot({ state: 'loading' }) // 받아 둔 글을 버린다
    if (quiet) return
    const stop = new AbortController()
    getDocument(name!, stop.signal).then(
      (doc) => !stop.signal.aborted && setGot(doc),
      (e: unknown) => !stop.signal.aborted && setGot({ state: 'failed', why: e instanceof Error ? e.message : '까닭 모름' }),
    )
    return () => stop.abort()
  }, [name, quiet, tick])

  const to = name ? documentPath(base, name) : ''
  const ready = !quiet && got.state === 'ready' ? got : null
  const blank = !quiet && (got.state === 'none' || (ready !== null && ready.text.trim() === ''))
  let body: ReactNode
  if (on) body = <p className="home-card__note" data-doc-state="hidden">{HIDDEN_TEXT}</p>
  else if (sample) body = <DocBody text={SAMPLE} />
  else if (closed) body = <p className="home-card__note" data-doc-state="off">이 사이트는 문서를 읽지 않는다. 쓰는 사이트에서 연다</p>
  else if (blank)
    body = (
      <div className="doc-blank" data-doc-state="none">
        <p>지금 무엇을 왜 하고 있나?</p>
        <p>돌아오면 먼저 할 것은?</p>
      </div>
    )
  else if (ready) body = <DocBody text={ready.text} from={c.source.from} />
  else if (got.state === 'unreadable') body = <p className="home-card__error" role="status" data-doc-state="unreadable">읽을 수 없다 — {DOC_WHY[got.why] ?? DOC_WHY.failed}</p>
  else if (got.state === 'failed')
    body = keyBlocked() ? null : (
      <p className="home-card__error" role="alert" data-doc-state="failed">
        읽지 못했다 — {got.why}{' '}
        <button type="button" className="link" aria-label={`${c.title} 다시 읽기`} onClick={() => setTick((n) => n + 1)}>
          다시 읽기
        </button>
      </p>
    )
  else body = <p className="home-card__note" role="status">읽는 중…</p>

  return (
    <CardFace
      c={c}
      h={h}
      screenName={screenName}
      head={head}
      own={{
        count: null,
        from: (
          <span className="doc-from">
            {sample && <small className="home-card__sample">예시</small>}
            {ready && !blank && <small className="doc-edited">{editedText(ready.editedAt, now)}</small>}
            {(ready || blank) && !still && (
              <Link className="btn" data-kind={blank ? undefined : 'ghost'} data-size="sm" to={to}>
                {blank ? '쓰기' : '열기'}
              </Link>
            )}
          </span>
        ),
        body: (
          <div className="doc-in" inert={still}>
            {body}
          </div>
        ),
      }}
    />
  )
}

const FADE = 20 // document-card.css --doc-fade와 짝
function DocBody({ text, from }: { text: string; from?: 'end' }) {
  const box = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState(false)
  const shown = clipText(text, from)
  const cut = shown.length < text.length

  // 넘치는 글은 흐리게. 흐려지거나 가려진 곳의 고리는 눌리지도 초점이 가지도 않는다
  useLayoutEffect(() => {
    const [outer, el] = [box.current, inner.current]
    if (!outer || !el) return
    const read = () => {
      const over = cut || el.offsetHeight > outer.clientHeight + 1
      setMore(over)
      const area = outer.getBoundingClientRect()
      const [top, bottom] = [area.top + (over && from === 'end' ? FADE : 0), area.bottom - (over && from !== 'end' ? FADE : 0)]
      for (const a of el.querySelectorAll<HTMLElement>('a')) {
        const r = a.getBoundingClientRect()
        a.inert = r.top < top - 1 || r.bottom > bottom + 1
      }
      for (const wrap of el.querySelectorAll<HTMLElement>('[tabindex]')) wrap.tabIndex = -1 // 카드 안에서는 밀지 않는다
    }
    read()
    const watch = new ResizeObserver(read)
    watch.observe(outer)
    watch.observe(el)
    return () => watch.disconnect()
  }, [shown, from, cut])

  return (
    <div ref={box} className="doc-body" data-doc-state="ready" data-from={from} data-more={more || undefined}>
      <div ref={inner} className="doc-body__text">
        <DocText text={shown} />
      </div>
    </div>
  )
}
