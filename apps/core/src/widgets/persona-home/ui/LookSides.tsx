import { type CardLook, type Dress, type Picture, type PrintImage, withoutPictures } from '@schemas/card-look'
import { imageFor, paintLook, READS, type Dots } from '@schemas/card-look-paint'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { wear, type Worn } from '../model/look'
import { shownPictures, useDots } from '../model/picture'
import { pictureKey, picturesIn, type DrawnPicture } from '../model/styling'

// 꾸밈 창의 미리 보기: 밝은 화면과 어두운 화면을 함께, 고르는 대로 바로 (docs/plan/plan-card-style.md 6절). 아래에 가장 안 읽히는 곳의 대비.
// 두 화면에 그림까지 그려 보인 뒤에야 onSeen을 부른다 — 저장할 때 서버가 받는 것은 그 그림뿐이다 (docs/security/security-card-style.md CS10)

// px. 미리 보기 하나의 높이는 여기까지 줄인다 → 둘이 함께 보이게. 세로로 긴 카드는 두 화면을 옆으로 세워 더 크게
const [HIGH, HIGH_BESIDE] = [220, 340]
const isTall = ([w, h]: Props['size']) => w < h * 1.5
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((v) => v.toString(16).padStart(2, '0')).join('')
const printOfText = async (text: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
const hasPicture = (w: Worn | null) => !!w?.photo || String((w?.style as Record<string, unknown> | undefined)?.['--look-image'] ?? '').includes('url("data:image/svg+xml,')

export type SideFace = (worn: Worn | null) => ReactNode
type Props = {
  dress: Dress // 그릴 꾸밈. 파일은 지문으로
  names: readonly Picture[] // 같은 차례의 날것의 그림 (파일은 이름으로)
  pictures: boolean // 그림까지 그려도 되나. 아니면 색만
  size: readonly [w: number, h: number]
  face: SideFace
  onSeen: (key: string, drawn: DrawnPicture) => void
}
export function LookSides({ dress, names, pictures, size, face, onSeen }: Props) {
  const { dotsOf } = useDots({ limit: Infinity, fresh: true })
  const look = dress.look && (pictures ? dress.look : withoutPictures(dress.look))
  const sides = [false, true].map((dark) => {
    const image = look && imageFor(look, dark)
    const dots = image && !('gradient' in image) ? dotsOf(image as Picture) : null
    return { dark, image, worn: wear(look, dark, dotsOf), reads: look && readsOf(look, dark, dots) }
  })
  const drawn = picturesIn(dress)
  const shown = pictures ? drawn.map((p) => sides.some((s) => s.image && !('gradient' in s.image) && pictureKey(s.image as Picture) === pictureKey(p) && hasPicture(s.worn))) : []
  const ready = shown.map(Number).join('')
  const key = JSON.stringify(names.map(pictureKey))
  useEffect(() => {
    let alive = true
    names.forEach((name, i) => {
      const p = drawn[i]
      if (!shown[i] || !p) return
      if ('svg' in p) void printOfText(p.svg).then((svg) => alive && onSeen(pictureKey(name), { svg, ...(p.fit && { fit: p.fit }) }))
      else if ('print' in p) {
        const one = shownPictures({ look: { image: p } })[0] as PrintImage | undefined
        if (one) onSeen(pictureKey(name), one)
      }
    })
    return () => {
      alive = false
    }
  }, [key, ready, JSON.stringify(drawn.map(pictureKey))])
  // 좁은 화면에서는 위에 붙는다 → 그 높이만큼 창의 스크롤을 비켜, 초점이 간 칸이 가리지 않게 (look-edit.css)
  const root = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = root.current!
    const body = el.closest<HTMLElement>('.home-dialog__body')
    const watch = new ResizeObserver(() => body?.style.setProperty('--look-sides-h', `${el.offsetHeight}px`))
    watch.observe(el)
    return () => {
      watch.disconnect()
      body?.style.removeProperty('--look-sides-h')
    }
  }, [])
  const low = sides.filter((s) => s.reads && Math.min(s.reads.title, s.reads.text) < READS).map((s) => nameOf(s.dark))
  return (
    <div ref={root} className="look-sides" data-look-sides data-beside={isTall(size) || undefined}>
      {sides.map(({ dark, worn, reads }) => (
        <figure key={nameOf(dark)} data-dark={dark || undefined}>
          <figcaption>{nameOf(dark)}</figcaption>
          <Room dark={dark} size={size}>{face(worn)}</Room>
          <p data-reads>{reads ? `대비: 제목 ${floor(reads.title)} · 본문 ${floor(reads.text)}` : '지금의 색 그대로다'}</p>
        </figure>
      ))}
      <p role="status" className="look-sides__low" data-low={low.length > 0 || undefined}>
        {low.length > 0 && `⚠ ${low.join('과 ')}에서 대비가 ${READS}보다 낮아 읽기 어렵다. 이대로 저장할 수 있다`}
      </p>
    </div>
  )
}
const nameOf = (dark: boolean) => (dark ? '어두운 화면' : '밝은 화면')
const floor = (v: number) => (Math.floor(v * 10) / 10).toFixed(1) // 4.46을 4.5라고 하지 않는다
function readsOf(look: CardLook, dark: boolean, dots: Dots | null) {
  const own = Object.keys(look).some((k) => k !== 'dark' && k !== 'veil') || typeof look.dark === 'object'
  return own ? paintLook(dots ? look : withoutPictures(look), dark, dots ?? undefined).reads : null
}

// 홈에 선 크기 그대로 그려 칸에 맞춰 줄인다 → 그림이 놓이는 자리와 결의 크기가 홈과 같다
function Room({ dark, size: [w, h], children }: { dark: boolean; size: Props['size']; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState(0)
  useLayoutEffect(() => {
    const el = box.current!
    const read = () => setRoom(el.clientWidth)
    read()
    const watch = new ResizeObserver(read)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  return (
    <div className="look-sides__room" aria-hidden="true" inert style={{ colorScheme: dark ? 'dark' : 'light' }}>
      <div ref={box} />
      <div style={{ width: w, zoom: room && w && h ? Math.min(1, room / w, (isTall([w, h]) ? HIGH_BESIDE : HIGH) / h) : 1 }}>{children}</div>
    </div>
  )
}
