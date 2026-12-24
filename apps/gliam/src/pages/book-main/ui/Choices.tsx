import { PUBLIC } from '@madeleine/db/user-folder'
import { useId, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useCaptureLink } from '@madeleine/foundry/capture-view'
import { useMock } from '@madeleine/foundry/lib'
import { Button } from '@madeleine/foundry/ui'
import { badWords, showUnseen, type Choice, type Part, type PostRef } from '../../../entities/dashboard'
import { Section } from './Progress'

// 작가가 고를 것 (이슈 #212, docs/spec/spec-book-choices.md 4절): 물음마다 카드 하나. 쪽을 고르면 복사될 줄이 보이고, 작가가 그 줄을 책 쪽 대화창에 붙인다.
// 화면은 아무것도 저장하지 않는다 — 고른 것은 카드의 상태에만 있다 (BD21). 파일의 글은 글자로만 그리고 id · name · value · aria-label · title에 쓰지 않는다 (BD20 · BD22)

// 받은 사람의 판에는 편집장도 책 쪽 대화창도 없다
const WORDS = PUBLIC
  ? { how: '고른 줄을 복사해 물은 사람에게 붙여 넣는다. 여기에는 저장되지 않는다', whose: '물은 사람의 의견이다. 맞는 쪽이 없으면 직접 써서 보낸다', pick: '제안', answered: '파일에 적힌 답', hidden: '내용을 숨긴 물음이다' }
  : { how: '고른 줄을 복사해 책 쪽 대화창에 붙인다. 여기에는 저장되지 않는다', whose: '편집장(AI)의 의견이다. 맞는 쪽이 없으면 대화창에 직접 쓴다', pick: '편집장 제안', answered: '책 쪽 기록', hidden: '편집장 기록에서 본다' }

type Asked = Extract<Choice, { hidden: false }>
type Hidden = Extract<Choice, { hidden: true }>
type PostOf = (ref: PostRef) => { title: string; href: string | null }

const SHOWN_POSTS = 12
const waitingFirst = (list: Asked[]) => [...list.filter((c) => c.state === 'waiting'), ...list.filter((c) => c.state === 'held')]

export function Choices({ bookId, part, postOf }: { bookId: string; part: Part<Choice>; postOf: PostOf }) {
  const { on } = useMock()
  if (part.state === 'none') return null
  if (part.state === 'bad')
    return (
      <Section title="작가가 고를 것">
        <p className="stale-note" role="status">
          읽지 못했다: {badWords(part, on)}. 기다리는 물음이 없다는 뜻이 아니다
        </p>
      </Section>
    )
  const asked = part.rows.filter((c): c is Asked => !c.hidden && c.state !== 'settled')
  const hidden = part.rows.filter((c): c is Hidden => c.hidden && c.state !== 'settled')
  const settled = part.rows.filter((c) => c.state === 'settled')
  const open = asked.length + hidden.length
  // 카드의 key는 물음의 id · 이름 · 쪽 전체의 글이다: 하나라도 바뀌면 카드가 새로 서서 옛 고름이 바뀐 쪽에 붙지 않는다 (BD15)
  const cards = (list: Asked[]) => waitingFirst(list).map((c) => <Card key={JSON.stringify([c.id, c.title, c.options])} bookId={bookId} c={c} postOf={postOf} plain={on} />)
  const later = cards(asked.filter((c) => !c.must))
  return (
    <Section title={`작가가 고를 것 (${open})`} more={open > 0 && WORDS.how}>
      <div className="bm-choices">
        {part.rows.length > 0 && <p className="muted">{WORDS.whose}</p>}
        {!open && <p className="muted">기다리는 물음 없음</p>}
        {cards(asked.filter((c) => c.must))}
        {hidden.map((c) => <HiddenRow key={c.id} c={c} postOf={postOf} />)}
        {later.length > 0 && (
          <details className="bm-fold">
            <summary>출간 뒤로 미뤄도 되는 것 ({later.length})</summary>
            <div className="bm-choices">{later}</div>
          </details>
        )}
        {settled.length > 0 && (
          <details className="bm-fold">
            <summary>정한 것 ({settled.length})</summary>
            <div className="bm-choices">{settled.map((c) => (c.hidden ? <HiddenRow key={c.id} c={c} postOf={postOf} /> : <Settled key={c.id} c={c} />))}</div>
          </details>
        )}
        {part.leftover.length > 0 && <p className="muted">숨긴 것에 글이 남아 있다 ({part.leftover.join(' · ')})</p>}
      </div>
    </Section>
  )
}

function Name({ c, id }: { c: Choice; id?: string }) {
  return (
    <h4 id={id}>
      <span className="bm-choice__id">{c.id}</span> {showUnseen(c.title)}
      {!c.hidden && c.state === 'held' && <span className="bm-chip">보류</span>}
    </h4>
  )
}

function LinkedPosts({ posts, postOf }: { posts: PostRef[]; postOf: PostOf }) {
  const link = useCaptureLink()
  if (!posts.length) return null
  const list = (some: PostRef[]) => (
    <ul>
      {some.map((ref, i) => {
        const { title, href } = postOf(ref)
        return <li key={i}>{href ? <Link {...link(href)}>{showUnseen(title)}</Link> : showUnseen(title)}</li>
      })}
    </ul>
  )
  return (
    <div className="bm-choice__posts">
      <span>걸린 글:</span>
      {list(posts.slice(0, SHOWN_POSTS))}
      {posts.length > SHOWN_POSTS && (
        <details className="bm-fold">
          <summary>나머지 {posts.length - SHOWN_POSTS}개</summary>
          {list(posts.slice(SHOWN_POSTS))}
        </details>
      )}
    </div>
  )
}

/** 물음 하나. plain = 갈무리 보기: 라디오 · 복사될 줄 · 단추 없이 쪽을 보통 목록으로 */
function Card({ bookId, c, postOf, plain }: { bookId: string; c: Asked; postOf: PostOf; plain: boolean }) {
  const id = useId()
  const [picked, setPicked] = useState<number | null>(null)
  const [said, setSaid] = useState('')
  const turn = useRef(0) // 다른 쪽을 고른 뒤에 온 앞 복사의 답은 버린다
  // 보이는 줄과 복사되는 줄은 이 변수 하나다. 넣는 것은 넷뿐: 책 id · 물음 id · 쪽의 key · 쪽의 글 (BD14 · BD15)
  const line = picked === null ? null : `${bookId} ${c.id}: (${c.options[picked].key}) ${c.options[picked].label}`
  const pick = (i: number) => {
    turn.current++
    setPicked(i)
    setSaid('')
  }
  const copy = async () => {
    if (line === null) return
    const mine = ++turn.current
    let done = '복사함'
    try {
      await navigator.clipboard.writeText(line)
    } catch {
      done = '복사하지 못했다 — 위의 줄을 직접 골라 복사한다'
    }
    if (mine === turn.current) setSaid(done)
  }
  const words = (i: number) => (
    <>
      <span className="bm-option__label">
        ({c.options[i].key}) {c.options[i].label}
      </span>
      {c.options[i].key === c.pick && <span className="bm-chip">{WORDS.pick}</span>}
    </>
  )
  const reason = (i: number) => c.options[i].key === c.pick && c.pickWhy !== '' && <p className="bm-option__why" id={`${id}-reason`}>{showUnseen(c.pickWhy)}</p>
  return (
    <fieldset className="bm-choice" aria-labelledby={`${id}-name`}>
      <Name c={c} id={`${id}-name`} />
      {c.why && <p>{showUnseen(c.why)}</p>}
      <LinkedPosts posts={c.posts} postOf={postOf} />
      <ul className="bm-options">
        {c.options.map((_, i) => (
          <li key={i}>
            {plain ? (
              <div className="bm-option">{words(i)}</div>
            ) : (
              <label className="bm-option">
                <input type="radio" name={id} value={i} checked={picked === i} onChange={() => pick(i)} aria-describedby={reason(i) ? `${id}-reason` : undefined} />
                {words(i)}
              </label>
            )}
            {reason(i)}
          </li>
        ))}
      </ul>
      {!plain && (
        <>
          {line !== null && (
            <div className="bm-line">
              <span className="muted">복사될 줄</span>
              <p id={`${id}-line`}>{line}</p>
            </div>
          )}
          <div className="bm-choice__do">
            <Button label="답 복사하기" kind="primary" size="sm" disabled={line === null} describedBy={line === null ? `${id}-off` : `${id}-line`} onClick={() => void copy()} />
            {line === null && <span className="muted" id={`${id}-off`}>쪽을 고르면 켜진다</span>}
            <span role="status">{said}</span>
          </div>
        </>
      )}
    </fieldset>
  )
}

// 책 쪽이 받아 적은 답. 편집장의 의견과 갈라 "책 쪽 기록"이라고 적는다 (BD22)
function Settled({ c }: { c: Asked }) {
  const { answer } = c
  return (
    <div className="bm-choice">
      <Name c={c} />
      <p>{answer ? ['정함', `${answer.key === null ? '' : `(${answer.key}) `}${showUnseen(answer.label)}`, answer.date, WORDS.answered].filter(Boolean).join(' · ') : '정함 · 답이 적혀 있지 않다'}</p>
      {c.why && <p>{showUnseen(c.why)}</p>}
    </div>
  )
}

function HiddenRow({ c, postOf }: { c: Hidden; postOf: PostOf }) {
  return (
    <div className="bm-choice" data-hidden>
      <Name c={c} />
      <p>— {c.state === 'settled' && '정함 · '}{WORDS.hidden}</p>
      <LinkedPosts posts={c.posts} postOf={postOf} />
    </div>
  )
}
