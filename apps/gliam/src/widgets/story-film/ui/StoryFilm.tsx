import { Button } from '@madeleine/foundry/ui'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { lookAt } from '../model/at'
import { clock, firstFrameAt, secondsOf } from '../model/frame'
import type { Build, Moment, StoryFilmProps, Take } from '../model/types'
import { Script } from './Script'
import { Transport } from './Transport'
import { useFilm } from './useFilm'
import { useKeys } from './useKeys'
import './story-film.css'

// 모듈 (docs/plan/plan-gliam-works.md 6 · 7절): 위에 순간의 줄, 왼쪽에 고른 순간의 글, 오른쪽에 그 순간을 만든 판. 받은 것만 그리고 아무것도 읽어 오지 않는다
export function StoryFilm(props: StoryFilmProps) {
  const { moments, takes, at, onAt, onAgain } = props
  const [kind, setKind] = useState<string>() // 고른 글의 이름. 순간을 옮겨도 같은 이름을 편다
  const { moment, build, take } = lookAt(moments, takes, at)
  // 고른 판이 옮겨 간 순간에도 있으면 그대로 이어 본다
  const pick = (id: string) => onAt({ moment: id, ...(take && moments.find((m) => m.id === id)?.builds.some((b) => b.take === take.id) && { take: take.id }) })
  const story = moment.stories.length > 0
  const shut = moment.builds.flatMap((b) => takes.find((t) => t.id === b.take) ?? []).map((t) => `${t.title}: ${t.shut}`)
  return (
    <div className="sf" data-has={take ? (story ? 'both' : 'film') : story ? 'story' : 'none'}>
      {moments.length > 1 && <Axis moments={moments} now={moment.id} pick={pick} />}
      {take && build ? (
        <Look key={take.id} {...props} {...{ moment, take, build, kind, setKind, pick }} />
      ) : (
        <>
          {story && <Read {...{ moment, kind, setKind, onAgain }} seconds={null} why="" time={0} onSeek={() => {}} />}
          <div className="sf-empty">
            <p>{shut.length ? `이 순간에 열 수 있는 파일이 없다. ${shut.join(' · ')}` : story ? '이 순간은 아직 영상이 없다.' : '이 순간에는 아직 글도 영상도 없다.'}</p>
            {shut.length > 0 && <Button label="다시 읽기" size="sm" onClick={onAgain} />}
          </div>
        </>
      )}
    </div>
  )
}

// 순간의 줄: 세트의 장면 연표(pages/set의 Timeline)와 같은 글쇠. 하나만 Tab에 걸리고 ← → · Home · End로 옮긴다
function Axis({ moments, now, pick }: { moments: Moment[]; now: string; pick: (id: string) => void }) {
  const bar = useRef<HTMLDivElement>(null)
  const at = moments.findIndex((m) => m.id === now)
  useEffect(() => {
    const [b, el] = [bar.current, bar.current?.children[at] as HTMLElement | undefined]
    if (b && el) b.scrollLeft = el.offsetLeft - b.offsetLeft - (b.clientWidth - el.offsetWidth) / 2 // 줄 안에서만 민다
  }, [at])
  const move = (e: KeyboardEvent) => {
    const last = moments.length - 1
    const to = { ArrowRight: Math.min(last, at + 1), ArrowLeft: Math.max(0, at - 1), Home: 0, End: last }[e.key]
    if (to === undefined) return
    e.preventDefault()
    pick(moments[to].id)
    ;(bar.current?.children[to] as HTMLElement | undefined)?.focus()
  }
  return (
    <div className="sf-axis" ref={bar} role="toolbar" aria-label="순간 (← → 로 옮김, Home · End로 처음 · 끝)" onKeyDown={move}>
      {moments.map((m, i) => (
        <button key={m.id} type="button" aria-pressed={m.id === now} tabIndex={m.id === now ? 0 : -1} onClick={() => pick(m.id)}>
          <span>{i + 1}. {m.title}</span>
          <small>{m.when && `${m.when} · `}{m.builds.length ? `판 ${m.builds.length}` : '아직 없음'}</small>
        </button>
      ))}
    </div>
  )
}

type Reading = { moment: Moment; kind?: string; setKind: (k: string) => void; onAgain: () => void }
type ReadProps = Reading & { seconds: number | null; why: string; time: number; onSeek: (t: number) => void }
function Read({ moment, kind, setKind, onAgain, ...script }: ReadProps) {
  const { stories } = moment
  const story = stories.find((s) => s.title === kind) ?? stories[0]
  const same = (title: string, i: number) => stories.findIndex((s) => s.title === title) === i // 이름이 같은 글이 둘이면 차례를 붙인다
  const [own, setOwn] = useState<string>()
  const shown = stories.find((s) => s.id === own) ?? story
  return (
    <section className="sf-story" aria-label="이야기">
      <div className="sf-row">
        {stories.length > 1 ? (
          <select
            aria-label="읽을 글"
            value={shown.id}
            onChange={(e) => {
              setOwn(e.currentTarget.value)
              setKind(stories.find((s) => s.id === e.currentTarget.value)!.title)
            }}
          >
            {stories.map((s, i) => <option key={s.id} value={s.id}>{same(s.title, i) ? s.title : `${s.title} (${i + 1})`}</option>)}
          </select>
        ) : (
          <strong>{shown.title}</strong>
        )}
      </div>
      {shown.bad ? <Failed what="이 글을" button="다시 읽기" onAgain={onAgain} /> : shown.text === null ? <p className="muted">불러오는 중…</p> : <Script key={moment.id + shown.id} text={shown.text} {...script} />}
    </section>
  )
}

// 만드는 중인 파일은 반쪽이라 열리지 않는다. 저절로 되풀이하지 않고 누를 때만 다시 읽는다 (docs/security/security-gliam-works.md GW19)
const Failed = ({ what, button, onAgain }: { what: string; button: string; onAgain: () => void }) => (
  <div className="sf-failed" role="status">
    <p>{what} 열지 못했다. 만드는 중일 수 있다.</p>
    <Button label={button} size="sm" onClick={onAgain} />
  </div>
)

type LookProps = StoryFilmProps & Reading & { take: Take; build: Build; pick: (id: string) => void }
function Look({ take, takes, build, moment, moments, kind, setKind, pick, onAt, shown, onBad, onAgain }: LookProps) {
  const film = useFilm(take.fps)
  const isFilm = take.kind === 'film'
  const ready = isFilm && !shown.bad && film.count > 0
  const time = secondsOf(film.frame, take.fps)
  const start = firstFrameAt(build.from ?? 0, take.fps)
  // 이 영상이 지나가는 순간들
  const spans = moments.flatMap((m, i) => {
    const b = m.builds.find((x) => x.take === take.id)
    return b?.from !== undefined && b.to !== undefined ? [{ id: m.id, no: i + 1, from: b.from, to: b.to }] : []
  })
  const passing = spans.find((s) => time >= s.from && time < s.to)?.id

  // 영상이 다음 순간으로 넘어가면 글도 따라간다. 찾아가는 중의 옛 자리는 믿지 않는다 (아래 효과보다 먼저 서야 한다)
  const placed = useRef<string>(undefined)
  const go = useRef(pick)
  go.current = pick
  useEffect(() => {
    if (!placed.current || !film.still || !passing || passing === placed.current) return
    placed.current = passing
    go.current(passing)
  }, [passing, film.still])
  // 순간을 고르면 그 순간이 시작하는 장으로
  const { seek } = film
  useEffect(() => {
    if (!ready || placed.current === moment.id) return
    placed.current = moment.id
    seek(start)
  }, [ready, moment.id, start, seek])

  const toggle = () => {
    if (!ready) return
    if (film.playing) {
      film.pause()
      return film.seek(film.now())
    }
    if (film.now() >= film.count - 1) film.seek(0)
    film.play()
  }
  const step = (by: number) => {
    if (!ready) return
    film.pause()
    film.seek(film.aim() + by)
  }
  useKeys({
    Space: isFilm ? toggle : undefined,
    ArrowLeft: isFilm ? (e) => step(e.shiftKey ? -10 : -1) : undefined,
    ArrowRight: isFilm ? (e) => step(e.shiftKey ? 10 : 1) : undefined,
  })
  const length = film.count / take.fps
  const own = moment.builds.flatMap((b) => takes.find((t) => t.id === b.take) ?? [])
  return (
    <>
      {moment.stories.length > 0 && (
        <Read
          {...{ moment, kind, setKind, time, onAgain }}
          seconds={ready ? length : null}
          why={!isFilm ? '그림이라 따라갈 때가 없다. 글만 읽는다' : shown.bad ? '영상을 열지 못해 글만 읽는다' : '영상을 받는 중이다. 글은 먼저 읽을 수 있다'}
          onSeek={(t) => film.seek(firstFrameAt(t, take.fps))}
        />
      )}
      <section className="sf-film" aria-label="영상">
        <div className="sf-row">
          {own.length > 1 ? (
            <select aria-label="이 순간의 판" value={take.id} onChange={(e) => onAt({ moment: moment.id, take: e.currentTarget.value })}>
              {own.map((t) => <option key={t.id} value={t.id} disabled={!!t.shut}>{[t.title, t.mark, t.shut].filter(Boolean).join(' · ')}</option>)}
            </select>
          ) : (
            <strong>{take.title}</strong>
          )}
          {build.to !== undefined && <span className="muted">{`${build.from ?? 0} ~ ${build.to}초가 이 순간`}</span>}
        </div>
        <div className="sf-ground">
          {shown.bad ? <Failed what="이 파일을" button="다시 받기" onAgain={onAgain} /> : shown.src === null ? <p role="status">받는 중…</p> : isFilm ? <video ref={film.ref} src={shown.src!} preload="auto" playsInline aria-label={take.title} onError={onBad} /> : <img src={shown.src!} alt={take.title} onError={onBad} />}
        </div>
        {ready && spans.length > 0 && (
          <div className="sf-spans" aria-hidden="true">
            {spans.map((s) => <span key={s.id} data-now={s.id === moment.id || undefined} style={{ left: `${(s.from / length) * 100}%`, width: `${((s.to - s.from) / length) * 100}%` }}>{s.no}</span>)}
          </div>
        )}
        {isFilm && <Transport at={film.frame} count={film.count} playing={film.playing} ready={ready} text={`프레임 ${film.frame} · ${clock(time)} / ${clock(length)}`} toggle={toggle} step={step} seek={(f) => (film.pause(), film.seek(f))} />}
      </section>
    </>
  )
}
