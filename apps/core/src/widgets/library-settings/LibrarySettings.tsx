import { useId, useState } from 'react'
import { setSpineLook, Spine, useSpineLook, type SpineBook, type SpineLook, type SpineText } from '@/widgets/schema-views'
import './library-settings.css'

const TEXTS: [SpineText, string][] = [
  ['title', '제목만'],
  ['author', '제목과 지은이'],
  ['publisher', '제목과 출판사'],
]

// 견본에 세우는 책. 모두 지어낸 것이다 — 같은 이름의 책이나 사람이 있으면 우연이다. 하나는 지은이가, 하나는 출판사가 없다
const SAMPLES: SpineBook[] = [
  { title: '작은 다리들의 역사', author: '고서랍', publisher: '돌담', pages: 704 },
  { title: '바람이 두고 간 의자', author: '임조각', publisher: '빈배', pages: 312 },
  { title: '사다리 고치는 법', author: '', publisher: '돌담', pages: 224 },
  { title: '물의 뒷면', author: '윤이끼', publisher: '', pages: 256 },
  { title: 'The Lamp Mender', author: 'Orrin Vale', publisher: 'Quillfen', pages: 344 },
  { title: '젖은 우산을 위한 변명', author: '배고둥', publisher: '늦여름', pages: 208 },
  { title: '난로 옆의 수학', author: '서단추', publisher: '빈배', pages: 512 },
  { title: '열세 번째 서랍', author: '오자갈', publisher: '돌담', pages: 276 },
]

export function LibrarySettings() {
  const look = useSpineLook()
  const [lost, setLost] = useState(false) // 저장소가 막혀 기억하지 못했다
  const base = useId()
  const pick = (change: Partial<SpineLook>) => setLost(!setSpineLook(change))
  return (
    <section id="library" className="lib-set" aria-labelledby={`${base}-h`}>
      <h3 id={`${base}-h`}>책장</h3>
      <fieldset aria-describedby={`${base}-note`}>
        <legend>우리가 그린 책등에 적을 것</legend>
        {TEXTS.map(([key, label]) => (
          <label key={key}>
            <input type="radio" name={`${base}-text`} value={key} checked={look.text === key} onChange={() => pick({ text: key })} /> {label}
          </label>
        ))}
        <label className="lib-set__apart">
          <input type="checkbox" checked={look.art} onChange={(e) => pick({ art: e.target.checked })} /> 무늬 넣기
        </label>
        <p className="lib-set__lost" role="status">
          {lost && '이 브라우저에 저장하지 못했다. 지금은 바뀌어 보이지만 새로 열면 처음 모습으로 돌아간다.'}
        </p>
        <div className="lib-set__see" aria-hidden="true">
          {SAMPLES.map((b) => (
            <Spine key={b.title} book={b} look={look} />
          ))}
        </div>
        <p id={`${base}-note`} className="muted">
          지은이와 출판사는 적어 둔 책에만 보인다. 무늬를 넣으면 제목만 보이는 책이 있다. 위의 책은 모두 지어낸 견본이고, 고른 것은 이 브라우저에만 남는다.
        </p>
      </fieldset>
      <p>
        선반의 이름과 색은 <a href="#book-labels">책 레이블</a>에서 고친다.
      </p>
    </section>
  )
}
