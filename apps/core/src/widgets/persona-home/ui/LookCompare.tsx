import { layersOf, pictureOf, type CardLook, type Dress } from '@schemas/card-look'
import { shapeOf, type HomeCard } from '@schemas/home-cards'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { isPlain, wear } from '../model/look'
import { tryDraw, useDots, type Drawn } from '../model/picture'
import { CardFace, type ScreenName } from './CardFace'
import { LookFace } from './LookFace'
import './look-compare.css'

// 확인 창: 꾸밈의 앞 모습과 새 모습을 카드 그림으로 나란히, 밝은 화면과 어두운 화면 둘 다 (docs/security/security-card-style.md CS10).
// 기다리는 그림이 보이는 곳은 여기뿐이다 — 홈의 카드는 받아들인 뒤에야 바뀐다

const picturesIn = (d: Dress | undefined) => (d?.look ? layersOf(d.look).flatMap((l) => pictureOf(l) ?? []) : [])
export type Shown = Drawn | 'drawing' | 'plain'
// 받아들이기 전에 제 크기로 한 번 그려 본다. 1초 안에 못 그리는 그림은 창에도 그리지 않는다. ?plain으로 열었으면 그려 보지도 않는다 — 무거운 그림에서 빠져나오는 길이다
// wait = 그려 보기 전에 기다릴 ms (꾸밈 창: 코드를 치는 동안)
export function useDrawn(next: Dress | undefined, size: readonly [number, number], wait = 0): Shown {
  const plain = isPlain()
  const pictures = picturesIn(next)
  const key = pictures.length && !plain ? JSON.stringify(pictures) : ''
  const [got, setGot] = useState<{ key: string; is: Drawn } | null>(null)
  useEffect(() => {
    if (!key) return setGot(null) // 창을 다시 열면 다시 그려 본다
    let alive = true
    const draw = () => void tryDraw(pictures, size, { alive: () => alive }).then((is) => alive && setGot({ key, is }))
    const timer = wait ? window.setTimeout(draw, wait) : void draw()
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [key])
  if (plain && next) return 'plain'
  return !key ? 'ok' : got?.key === key ? got.is : 'drawing'
}

const WHY: Record<Exclude<Shown, 'ok'>, string> = {
  plain: '꾸밈을 끄고 연 화면(?plain)이라 새 꾸밈을 그려 보이지 않고, 받아들일 수도 없다. 받아들이려면 주소에서 ?plain을 빼고 연다.',
  drawing: '새 그림을 그려 보는 중이다…',
  slow: '새 그림을 1초 안에 그리지 못했다. 홈이 멈출 수 있어 받아들일 수 없다. 꾸밈을 되돌리거나 그대로 둘 수 있다. 창을 다시 열면 한 번 더 그려 본다.',
  bad: '새 그림을 이 브라우저가 그리지 못해 받아들일 수 없다. 꾸밈을 되돌리거나 그대로 둘 수 있다.',
}

type Props = { card?: HomeCard; title: string; before?: CardLook; next?: CardLook; drawn: Shown; size: readonly [number, number]; screenName: ScreenName }
export function LookCompare({ card, title, before, next, drawn, size, screenName }: Props) {
  if (drawn !== 'ok')
    return (
      <p role="status" data-drawn={drawn}>
        {WHY[drawn]}
      </p>
    )
  // 자료까지 기다리면 새 모습에는 새 카드의 이름과 갈 곳을
  const now: HomeCard = card ?? { id: 'hidden', title, weight: 'normal', empty: '', source: { kind: 'file', ref: '' } }
  const then: HomeCard = now.pending ? { ...now.pending, mine: true, go: now.pendingGo as HomeCard['go'] } : now
  const picture = picturesIn({ look: next }).length > 0
  return (
    <div className="home-looks" data-looks>
      {[false, true].map((dark) =>
        ([['앞 모습', now, before], ['새 모습', then, next]] as const).map(([name, c, look]) => (
          <figure key={`${name}${dark}`} data-dark={dark || undefined}>
            <figcaption>
              {name} · {dark ? '어두운' : '밝은'} 화면
            </figcaption>
            <Shot c={c} look={look} sure={look === next} dark={dark} size={size} screenName={screenName} />
          </figure>
        )),
      )}
      {picture && <p data-drawn-note>그림 속의 글이나 단추는 그린 것이다. 앱이 보이는 글이나 누르는 단추가 아니다.</p>}
    </div>
  )
}

// 홈에 선 크기 그대로 그려 칸의 폭에 맞춰 줄인다 → 그림이 놓이는 자리와 결의 크기가 홈과 같다. 자료의 줄 대신 본보기 글
function Shot({ c, look, sure, dark, size: [w, h], screenName }: { c: HomeCard; look?: CardLook; sure: boolean; dark: boolean; size: readonly [number, number]; screenName: ScreenName }) {
  const box = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState(0)
  const { dotsOf } = useDots(sure ? { limit: Infinity, fresh: true } : {})
  useLayoutEffect(() => {
    const el = box.current!
    const read = () => setRoom(el.clientWidth)
    read()
    const watch = new ResizeObserver(read)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  const { check: _check, lookProblems: _why, problems: _problems, ...bare } = c
  const shape = shapeOf(bare)
  const icon = shape === 'shortcut' && w < 120
  const worn = wear(look, dark, dotsOf)
  const own = shape === 'shortcut' || shape === 'heading' ? undefined : { count: null, from: <small className="home-card__source">곁글</small>, body: <Sample /> }
  return (
    <div className="home-looks__room" aria-hidden="true" style={{ colorScheme: dark ? 'dark' : 'light' }}>
      <div ref={box} />
      <div className="home-box home-card" data-shape={shape} data-icon-only={icon || undefined} {...worn?.attrs} style={{ width: w, height: h, zoom: room ? Math.min(1, room / w) : 1, ...worn?.style } as CSSProperties}>
        {worn && <LookFace photo={worn.photo} />}
        <CardFace c={bare} h={2} icon={icon} screenName={screenName} still own={own} head={(inside) => <div className="home-card__head">{inside}</div>} />
      </div>
    </div>
  )
}
const Sample = () => (
  <ul className="home-card__rows">
    {['본문의 글은 이렇게 보인다', '둘째 줄의 글'].map((t) => (
      <li key={t}>
        <span className="home-card__text">
          <span>{t}</span>
        </span>
        <small className="home-card__meta">곁글</small>
      </li>
    ))}
  </ul>
)
