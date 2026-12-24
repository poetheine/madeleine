import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { clipDoc, DOC_WHY, documentPath, DocText, editedText, isDocName, useCheckedDocument, type CheckNote, type DocChecks, type LoadCheckbox } from '@/entities/document'
import { SITE } from '@/shared/config'
import { HIDDEN_TEXT, useMock } from '@madeleine/foundry/lib'
import { usePersona } from '@madeleine/foundry/persona'
import { checkLines } from '@madeleine/foundry/ui/rich-text'
import { useNow } from '../model/useNow'
import { CardFace } from './CardFace'
import type { HomeCardProps } from './pieces'
import './document-card.css'
import { keyBlocked } from '@madeleine/foundry/api'

// 문서 카드 (docs/spec/spec-document-card.md 4절): 자료 폴더의 마크다운 하나를 처음(또는 끝)에서부터 들어가는 만큼 보인다. 카드에서 바꿀 수 있는 것은 할 일 상자뿐이고(docs/spec/spec-document-checkbox.md), 글은 전용 페이지에서 고친다.
// 갈무리 보기 · 개발 사이트 · 예시에서는 묻지 않는다. 갈무리 보기는 기본 카드를 가려 주지 않으므로 카드가 스스로 가린다 — 글도 고친 때도, 파일이 있는지도
const SAMPLE = '가을 장터 준비. 상자 크기를 정하면 나머지가 풀린다.\n\n돌아오면 먼저 할 것\n\n- [ ] 상자 두 가지를 주문한다\n- [ ] 신청서의 빈칸을 채운다'

export function DocumentCard({ c, h, screenName, still, sample = false, head, checkbox }: HomeCardProps & { checkbox?: LoadCheckbox }) {
  const { on } = useMock()
  const { base } = usePersona()
  const now = useNow()
  const name = isDocName(c.source.doc) ? c.source.doc : null
  const closed = SITE.id !== 'author'
  const quiet = on || closed || sample || !name
  const { got, note, press, reload } = useCheckedDocument(quiet ? null : name)

  const to = name ? documentPath(base, name) : ''
  const ready = !quiet && got.state === 'ready' ? got : null
  const blank = !quiet && (got.state === 'none' || (ready !== null && ready.text.trim() === ''))
  let body: ReactNode
  if (on) body = <p className="home-card__note" data-doc-state="hidden">{HIDDEN_TEXT}</p>
  else if (sample) body = <DocBody text={SAMPLE} checkbox={checkbox} />
  else if (closed) body = <p className="home-card__note" data-doc-state="off">이 사이트는 문서를 읽지 않는다. 쓰는 사이트에서 연다</p>
  else if (blank)
    body = (
      <div className="doc-blank" data-doc-state="none">
        <p>지금 무엇을 왜 하고 있나?</p>
        <p>돌아오면 먼저 할 것은?</p>
      </div>
    )
  else if (ready) body = <DocBody text={ready.text} from={c.source.from} onPress={still ? undefined : press} checkbox={checkbox} />
  else if (got.state === 'unreadable') body = <p className="home-card__error" role="status" data-doc-state="unreadable">읽을 수 없다 — {DOC_WHY[got.why] ?? DOC_WHY.failed}</p>
  else if (got.state === 'failed')
    body = keyBlocked() ? null : (
      <p className="home-card__error" role="alert" data-doc-state="failed">
        읽지 못했다 — {got.why}{' '}
        <button type="button" className="link" aria-label={`${c.title} 다시 읽기`} onClick={reload}>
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
            {!quiet && note && <Note key={note.at} note={note} />}
            {body}
          </div>
        ),
      }}
    />
  )
}

// 누른 것이 적히지 않은 까닭. 글이 새로 그려졌으면 초점을 여기로 옮긴다 — 그대로 두면 다음 Space가 다른 할 일을 누를 수 있다. 카드 밖에서 무엇을 하던 중이면 빼앗지 않는다
function Note({ note }: { note: CheckNote }) {
  const el = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    const at = document.activeElement
    if (note.kind === 'changed' && (!at || at === document.body || el.current?.parentElement?.contains(at))) el.current?.focus()
  }, [note])
  return (
    <p ref={el} className="doc-note" role="alert" tabIndex={-1} data-doc-note={note.kind}>
      {note.kind === 'failed' ? `적지 못했다 — ${note.why}` : note.kind === 'draft' ? '저장하지 않은 글이 있다. 문서를 열어 먼저 저장하거나 버린다' : '그사이 문서가 바뀌어 새로 읽었다. 아직 바꾸지 않았다'}
    </p>
  )
}

const FADE = 20 // document-card.css --doc-fade와 짝
const UNDER = 4 // 상자의 눌리는 넓이(24)가 줄(20) 아래로 나온 만큼
function DocBody({ text, from, onPress, checkbox }: { text: string; from?: 'end'; onPress?: (line: number) => void; checkbox?: LoadCheckbox }) {
  const box = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState(false)
  const { shown, skipped } = useMemo(() => clipDoc(text, from), [text, from])
  // 상자인지는 자르기 전의 글로 정하고, 보이는 줄이 문서의 그 줄과 글자까지 같을 때만 눌린다 (docs/security/security-documents.md DC27)
  const checks = useMemo((): DocChecks => {
    const [boxes, lines, seen] = [checkLines(text), text.split('\n'), shown.split('\n')]
    return (at) => {
      const line = at + skipped
      if (!boxes.has(line) || !lines[line].startsWith(seen[at])) return null
      return onPress && lines[line] === seen[at] ? { press: () => onPress(line) } : {}
    }
  }, [text, shown, skipped, onPress])
  const cut = shown.length < text.length

  // 다 보이는 자리의 위와 아래
  const clear = (outer: HTMLElement, over: boolean) => {
    const area = outer.getBoundingClientRect()
    return [area.top + (over && from === 'end' ? FADE : 0), area.bottom - (over && from !== 'end' ? FADE : 0)]
  }
  // 할 일의 글도 눌리므로 같은 금을 긋는다: 상자가 가려졌거나 누른 자리가 흐려진 곳이면 바꾸지 않는다. 글 자체는 inert로 두지 않는다 — 읽고 긁을 수 있게
  // 두 줄 고리는 한 줄만 흐려져도 통째로 inert라, 보이는 줄을 누르면 고리가 아니라 둘러싼 글이 눌린 것으로 온다 → 그 자리도 바꾸지 않는다
  const guard = (e: MouseEvent<HTMLDivElement>) => {
    const at = e.target as Element
    const label = at.closest('label')
    if (!label || at.closest('a')) return
    const [top, bottom] = clear(e.currentTarget, more)
    const onShutLink = () => [...label.querySelectorAll('a')].some((a) => a.inert && [...a.getClientRects()].some((r) => e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom))
    if (label.control?.inert || (e.detail > 0 && (e.clientY < top || e.clientY > bottom || onShutLink()))) e.preventDefault()
  }

  // 넘치는 글은 흐리게. 흐려지거나 가려진 곳의 고리와 상자는 눌리지도 초점이 가지도 않는다
  useLayoutEffect(() => {
    const [outer, el] = [box.current, inner.current]
    if (!outer || !el) return
    const read = () => {
      const over = cut || el.offsetHeight > outer.clientHeight + 1
      setMore(over)
      const [top, bottom] = clear(outer, over)
      for (const a of el.querySelectorAll<HTMLElement>('a, input')) {
        const r = a.getBoundingClientRect()
        const hidden = r.top < top - 1 || r.bottom - (a.tagName === 'INPUT' ? UNDER : 0) > bottom + 1
        // 알림이 자리를 차지해 방금 누른 상자가 가려지면 초점을 알림으로
        if (hidden && a === document.activeElement) outer.parentElement?.querySelector<HTMLElement>('[data-doc-note]')?.focus()
        a.inert = hidden
      }
      for (const wrap of el.querySelectorAll<HTMLElement>('[tabindex]:not(input)')) wrap.tabIndex = -1 // 카드 안에서는 밀지 않는다
    }
    read()
    const watch = new ResizeObserver(read)
    watch.observe(outer)
    watch.observe(el)
    const swapped = new MutationObserver(read) // 상자 부품이 늦게 와서 바뀌면 크기는 그대로라 위의 것이 모른다
    swapped.observe(el, { childList: true, subtree: true })
    return () => (watch.disconnect(), swapped.disconnect())
  }, [shown, from, cut, checks])

  return (
    <div ref={box} className="doc-body" data-doc-state="ready" data-from={from} data-more={more || undefined} onClickCapture={guard}>
      <div ref={inner} className="doc-body__text">
        <DocText text={shown} checks={checks} checkbox={checkbox} />
      </div>
    </div>
  )
}
