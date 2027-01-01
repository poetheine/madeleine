import { memo, type CSSProperties, type ReactNode } from 'react'
import type { Book } from '../libraryRows'
import { colorsOf, inkOn, lookOf, type ColorBook, type Look } from './look'
import type { SpineLook } from './spineLook'
import './library.css'

// 책등. 그림은 모두 SVG로 그린다 (그림 파일 0 · 바깥 요청 0). 글은 그 위의 보통 글자다 — 넘치면 줄임표가 붙는다

function lookStyle(book: ColorBook, look: Look): CSSProperties {
  const { cloth, ink, a, b } = colorsOf(book)
  return { '--h': look.h, '--t': look.t, '--cloth': cloth, '--ink': ink, '--a': a, '--b': b, '--ink-a': inkOn(a) } as CSSProperties
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i)
const A = 'var(--a)'
const B = 'var(--b)'

// 무늬 (0 0 100 150). 제목이 서는 위쪽은 비우고 아래 3분의 1에 그린다. 0 ~ 3은 색 면이라 책등의 발에 지은이나 출판사가 선다
const FLAT = 4
export const ART: ReactNode[] = [
  null,
  <rect key="1" y="104" width="100" height="46" fill={A} />,
  <g key="2"><rect width="100" height="7" fill={A} /><rect y="104" width="100" height="2.5" fill={A} /></g>,
  <g key="3"><rect y="104" width="100" height="46" fill={A} /><rect y="98" width="100" height="6" fill={B} /></g>,
  <g key="4"><path d="M0 150V116Q18 98 40 118T100 108V150Z" fill={A} /><path d="M0 150V134Q30 116 60 134T100 128V150Z" fill={B} /><circle cx="76" cy="90" r="9" fill={B} /></g>,
  <g key="5">{range(4).map((y) => range(9).map((x) => ((x + y) % 2 ? null : <rect key={`${x}${y}`} x={x * 11.2} y={105 + y * 11.2} width="11.2" height="11.2" fill={x % 3 ? A : B} />)))}</g>,
  <g key="6">{range(6).map((i) => <rect key={i} y={104 + i * 8} width="100" height="4" fill={i % 2 ? B : A} />)}</g>,
  <g key="7">{range(5).map((y) => range(10).map((x) => <circle key={`${x}${y}`} cx={5 + x * 10 + (y % 2) * 5} cy={108 + y * 9} r="2.8" fill={(x + y) % 3 ? A : B} />))}</g>,
  <g key="8">{range(8).map((i) => <g key={i} transform={`translate(${6 + i * 12.5} ${i % 2 ? 132 : 122})`}><path d="M0 28V-8" stroke={A} strokeWidth="1.6" /><ellipse cx="-3.4" cy="0" rx="4.6" ry="2.1" fill={A} transform="rotate(35)" /><ellipse cx="3.4" cy="6" rx="4.6" ry="2.1" fill={A} transform="rotate(-35)" /><circle cy="-11" r="3.8" fill={B} /></g>)}</g>,
  <g key="9" fill="none" strokeWidth="4">{range(5).map((i) => <circle key={i} cx="8" cy="150" r={8 + i * 9} stroke={i % 2 ? B : A} />)}</g>,
  <g key="10"><rect y="102" width="100" height="48" fill={B} /><path d="M0 150 14 112 28 150 42 108 58 150 74 116 100 150Z" fill={A} /></g>,
]

export type SpineBook = ColorBook & Pick<Book, 'publisher' | 'pages'>

// 단색(무늬 없음)이면 글이 책등 전체를 나눠 쓴다. 폭과 높이는 무엇을 적든 같다 — 바꿔도 책의 자리가 그대로다. 빈 지은이 · 출판사는 자리를 차지하지 않는다
export const Spine = memo(function Spine({ book, look: { text, art } }: { book: SpineBook; look: SpineLook }) {
  const look = lookOf(book)
  const foot = text !== 'title' && (!art || look.art < FLAT) ? book[text] : ''
  return (
    <span className="bs-spine" data-art={art ? look.art : undefined} data-solid={!art || undefined} data-lines={foot ? 2 : 1} data-font={look.font} data-wide={look.t >= 38 || undefined} data-long={book.title.length > 8 || undefined} style={lookStyle(book, look)}>
      {art && (
        <svg viewBox={`0 0 ${(look.t / look.h) * 150} 150`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
          {ART[look.art]}
        </svg>
      )}
      <span className="bs-spine__title">{book.title}</span>
      {foot && <span className="bs-spine__author">{foot}</span>}
    </span>
  )
})

// 고른 책의 머리에 서는 작은 표지. 책등과 같은 두 색 위에 제목 · 지은이 · 출판사만. 같은 글이 옆에 있어 화면 읽기에는 숨긴다
export function Cover({ book }: { book: ColorBook & Pick<Book, 'publisher'> }) {
  const { cloth, ink } = colorsOf(book)
  return (
    <span className="bs-cover" aria-hidden="true" style={{ '--cloth': cloth, '--ink': ink } as CSSProperties}>
      <strong>{book.title}</strong>
      {book.author && <span>{book.author}</span>}
      {book.publisher && <small>{book.publisher}</small>}
    </span>
  )
}
