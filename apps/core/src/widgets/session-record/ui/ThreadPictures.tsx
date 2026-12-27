import { memo, useEffect, useRef, useState } from 'react'
import { type PictureFacts, type PicturePlace, sizeText, type ThreadPicture } from '@/entities/session'
import { boxable, keyOf, type Phase, type Shot, splitName } from '../lib/pictures'
import { useBoard, useReducedMotion, useShot } from '../lib/usePictures'
import './thread-pictures.css'

// 글 조각 바로 아래의 그림 (#227, docs/plan/plan-thread-media.md 4절). 상자의 크기는 개수로만 정하고 받은 뒤에도 바뀌지 않는다 — 글이 밀리지 않게

const FIRST = 8 // 한 글 조각에 처음 보이는 수

export const ThreadPictures = memo(function ThreadPictures({ list, line, part, mark, ts }: { list: ThreadPicture[]; line: number; part: number; mark: string; ts: string | null }) {
  const { setView } = useBoard()
  const [all, setAll] = useState(false)
  const shown = all ? list : list.slice(0, FIRST)
  const placeOf = (p: ThreadPicture): PicturePlace => ({ line, part, n: p.n, mark })
  const open = (p: ThreadPicture) => {
    const items = shown.filter((one) => one.state === 'ok' || one === p)
    setView({ items: items.map((one) => ({ place: placeOf(one), picture: one, ts })), at: items.indexOf(p) })
  }
  return (
    <div className="pictures" data-one={list.filter(boxable).length === 1 || undefined}>
      {shown.map((p) => (
        <Picture key={`${mark}:${p.n}:${p.state}`} place={placeOf(p)} picture={p} ts={ts} onOpen={() => open(p)} />
      ))}
      {!all && list.length > FIRST && (
        <button type="button" className="pictures__more" aria-expanded={false} onClick={() => setAll(true)}>
          나머지 {list.length - FIRST}개 보기
        </button>
      )}
    </div>
  )
})

// 글보다 파일이 나중이면 이 글이 말한 그림이 아닐 수 있다. 옛 판은 남아 있지 않다
export const changedAfter = (at: number | undefined, ts: string | null) => at !== undefined && ts !== null && at > Date.parse(ts)

const PHASE_OF: Record<ThreadPicture['state'], Phase> = { ok: 'empty', ask: 'empty', none: 'gone', broken: 'broken', big: 'big' }

function Picture({ place, picture, ts, onOpen }: { place: PicturePlace; picture: ThreadPicture; ts: string | null; onOpen: () => void }) {
  const { store, watch } = useBoard()
  const key = keyOf(place)
  const shot = useShot(place, picture)
  // 줄 답에서 볼 수 있다고 한 것과, 눌러서 볼 수 있게 된 것이 상자다. 한 번 상자면 그림을 놓아도 상자다
  const [box, setBox] = useState(picture.state === 'ok')
  if (!box && shot.url) setBox(true)
  const [asked, setAsked] = useState(picture.state === 'ok')
  const el = useRef<HTMLDivElement>(null)
  useEffect(() => (box ? watch(el.current!, key) : undefined), [box, watch, key])
  // 누른 단추가 그림으로 바뀌며 사라졌다: 초점을 그림으로 잇는다
  useEffect(() => {
    if (box && picture.state !== 'ok' && document.activeElement === document.body) el.current!.querySelector('button')?.focus({ preventScroll: true })
  }, [box, picture.state])
  const ask = () => {
    setAsked(true)
    store.ask(key)
  }
  const phase = asked ? shot.phase : PHASE_OF[picture.state]
  const [head, tail] = splitName(picture.name)

  if (!box)
    return (
      <p className="pictures__line">
        {phase === 'gone' ? (
          <>
            볼 수 없는 파일: <code>{picture.name}</code>. 없어졌거나 볼 수 있는 폴더 밖이다
          </>
        ) : (
          <>
            <code>{picture.name}</code> {phase === 'empty' ? asked ? '불러오는 중' : <button type="button" onClick={ask}>그림 보기</button> : <Trouble phase={phase} facts={asked ? shot.facts : picture} onAsk={ask} />}
          </>
        )}
      </p>
    )
  return (
    <div className="pictures__box" ref={el}>
      {phase === 'empty' || phase === 'shown' ? (
        <button type="button" className="pictures__open" aria-label={`그림 크게 보기: ${picture.name}`} onClick={onOpen}>
          {shot.url ? <Drawn shot={shot} onError={() => store.unreadable(key, shot.url!)} /> : shot.busy && <span className="pictures__late">불러오는 중</span>}
        </button>
      ) : (
        <p className="pictures__trouble">{phase === 'gone' ? '파일이 없어졌다' : <Trouble phase={phase} facts={shot.facts} onAsk={ask} />}</p>
      )}
      {phase === 'shown' && changedAfter(shot.facts?.at, ts) && <p className="pictures__note">이 글 뒤에 바뀐 파일</p>}
      <p className="pictures__name" title={picture.name}>
        <span>{head}</span>
        <span>{tail}</span>
      </p>
    </div>
  )
}

export function Trouble({ phase, facts, onAsk }: { phase: Phase; facts?: Partial<PictureFacts>; onAsk: () => void }) {
  const { reload } = useBoard()
  if (phase === 'gone') return '파일이 없어졌다'
  if (phase === 'big') {
    const { size, w, h } = facts ?? {}
    const how = w && h ? `${w}×${h}` : size !== undefined && sizeText(size)
    return `커서 여기서 보이지 않는다${how ? ` (${how})` : ''}`
  }
  return (
    <>
      {phase === 'broken' ? '아직 쓰는 중이거나 깨진 파일이다' : phase === 'moved' ? '대화 기록이 바뀌었다' : '읽지 못했다'}{' '}
      <button type="button" onClick={phase === 'moved' ? reload : onAsk}>
        다시 읽기
      </button>
    </>
  )
}

// 움직임 줄이기를 켰으면 첫 장면만 그린다 (크게 볼 때는 움직인다). 움직일 수 없는 JPEG은 그대로
function Drawn({ shot, onError }: { shot: Shot; onError: () => void }) {
  const still = useReducedMotion() && shot.blob?.type !== 'image/jpeg'
  return still ? <Still blob={shot.blob!} onError={onError} /> : <img src={shot.url} alt="" decoding="async" draggable={false} onError={onError} />
}
function Still({ blob, onError }: { blob: Blob; onError: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const fail = useRef(onError)
  fail.current = onError
  useEffect(() => {
    let gone = false
    createImageBitmap(blob).then(
      (b) => {
        const c = canvas.current
        if (c && !gone) {
          const { width, height } = c.parentElement!.getBoundingClientRect()
          const k = Math.min(1, (width * devicePixelRatio) / b.width, (height * devicePixelRatio) / b.height)
          c.width = Math.max(1, Math.round(b.width * k))
          c.height = Math.max(1, Math.round(b.height * k))
          c.style.width = `${c.width / (k < 1 ? devicePixelRatio : 1)}px`
          c.getContext('2d')?.drawImage(b, 0, 0, c.width, c.height)
        }
        b.close()
      },
      () => !gone && fail.current(),
    )
    return () => {
      gone = true
    }
  }, [blob])
  return <canvas ref={canvas} />
}
