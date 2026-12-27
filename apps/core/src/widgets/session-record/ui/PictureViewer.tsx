import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { formatKst } from '@madeleine/foundry/lib'
import { sizeText } from '@/entities/session'
import { keyOf } from '../lib/pictures'
import { useBoard, useShot, type View } from '../lib/usePictures'
import { changedAfter, Trouble } from './ThreadPictures'

// 크게 보기: 브라우저의 dialog(초점 가두기 · Esc · 닫으면 초점이 눌렀던 그림으로). 화면에 맞춤이 처음이고 누르면 원래 크기.
// 메시지 안이 아니라 세션 화면에 둔다 — 화면 밖 메시지는 그리기를 미루므로(content-visibility) 그 안의 창은 사라질 수 있다
export function PictureViewer({ view }: { view: View }) {
  const { store, setView } = useBoard()
  const { place, picture, ts } = view.items[view.at]
  const key = keyOf(place)
  const shot = useShot(place, picture)
  const [full, setFull] = useState(false)
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = box.current
    if (d && !d.open) d.showModal()
  }, [])
  useEffect(() => {
    store.front(key)
    return () => store.front(null)
  }, [store, key])

  const many = view.items.length > 1
  const go = (by: number) => setView({ ...view, at: (view.at + by + view.items.length) % view.items.length })
  const onKey = (e: KeyboardEvent) => {
    if (!many || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
    e.preventDefault()
    go(e.key === 'ArrowLeft' ? -1 : 1)
  }
  const { w, h, size, at } = shot.facts ?? {}
  return (
    <dialog ref={box} className="picture-viewer" aria-label={`그림: ${picture.name}`} onClose={() => setView(null)} onKeyDown={onKey}>
      <header className="picture-viewer__head">
        <p>
          <strong>{picture.name}</strong>
          <span className="muted">
            {[w && h && `${w}×${h}`, size !== undefined && sizeText(size), at !== undefined && `고친 때 ${formatKst(new Date(at).toISOString())}`, changedAfter(at, ts) && '이 글 뒤에 바뀐 파일'].filter(Boolean).join(' · ')}
          </span>
        </p>
        <div className="picture-viewer__acts">
          {many && (
            <>
              <button type="button" aria-label="앞 그림" onClick={() => go(-1)}>
                ←
              </button>
              <span className="muted">
                {view.at + 1} / {view.items.length}
              </span>
              <button type="button" aria-label="다음 그림" onClick={() => go(1)}>
                →
              </button>
            </>
          )}
          <button type="button" onClick={() => box.current?.close()}>
            닫기
          </button>
        </div>
      </header>
      <div className="picture-viewer__stage" data-full={full || undefined}>
        {shot.url ? (
          <button type="button" className="picture-viewer__image" aria-label={full ? '화면에 맞추기' : '원래 크기로 보기'} onClick={() => setFull((v) => !v)}>
            <img src={shot.url} alt="" onError={() => store.unreadable(key, shot.url!)} />
          </button>
        ) : (
          <p>{shot.phase === 'empty' ? <span className="pictures__late">불러오는 중</span> : <Trouble phase={shot.phase} facts={shot.facts} onAsk={() => store.ask(key)} />}</p>
        )}
      </div>
    </dialog>
  )
}
