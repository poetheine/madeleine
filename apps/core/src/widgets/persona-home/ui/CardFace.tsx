import { shapeOf, type HomeCard, type HomeCheck, type HomeGo, type HomePendingGo } from '@schemas/home-cards'
import type { HomeSourceKind } from '@schemas/page-schema'
import { Icon } from '@madeleine/icons'
import { normalize } from '@/entities/keyword'
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { Link } from 'react-router'
import { errorReason, useMock, useTerms } from '@madeleine/foundry/lib'
import { isTall, LINK_ROW_PX } from '../model/grid'
import type { HomeRow, HomeRowsState } from '../model/rows'
import { ShortcutIcon } from './ShortcutIcon'
import { keyBlocked } from '@madeleine/foundry/api'

// 카드의 겉 — 격자의 카드와 모달의 미리 보기가 같은 것을 그린다 (docs/plan/plan-persona-home-next.md 새 9-2 · 새 9-9 · 새 9-10).
// 발이 없다: 머리 전체가 누르는 자리다. 머리를 무엇으로 감쌀지(고리 · 손잡이)는 부르는 쪽이 정한다 (head)

// 출처 글 — 머리 오른쪽, 색 없이 글로 (plan-persona-home.md 3-2절 표)
export const SOURCE_LABEL: Record<HomeSourceKind, string> = {
  table: '이 PC의 표',
  file: '이 PC의 파일',
  spec: '명세에만 — 표 없음', // 기획안의 "목업 — 표 없음"은 시안 글. 본 화면은 목업을 그리지 않아서 (정할 것 7 (가))
  external: '바깥 — 누를 때만',
  shortcut: '바로가기',
  heading: '구분 제목',
  document: '이 PC의 문서',
}

// ── 확인 사본과 견준 표시 ── 어느 꼴이든 카드 맨 아래의 띠에, 글과 바탕색 함께. 누가 고쳤는지는 모르므로 말하지 않는다 (security-home-cards.md HC25)
export type Mark = { text: string; short: string; wait?: true } // short = 한 칸 아이콘에서
export function markOf(check: HomeCheck | undefined): Mark | null {
  if (!check) return null
  if (check.state === 'waiting') return { text: '기다림', short: '기다림', wait: true }
  if (check.state === 'new') return { text: '확인 안 함', short: '확인 안 함' }
  if (check.goChanged) return { text: '갈 곳이 바뀌었다', short: '갈 곳 바뀜' }
  if (check.state === 'changed') return { text: '화면 밖에서 바뀜', short: '바뀜' }
  return check.baseChanged ? { text: '기본이 바뀌었다', short: '기본 바뀜' } : null
}

// ── 갈 곳 ── 누르기 전에 반드시 보인다 (HC29 · HC40)
export type ScreenName = (to: string) => string
export const placeOf = (go: HomeGo | HomePendingGo | undefined, screenName: ScreenName): string =>
  !go ? '' : go.kind === 'none' ? go.why : go.kind === 'screen' ? `이 앱 · ${screenName(go.to)}` : go.kind === 'app' ? `앱 · ${go.place}` : go.place
export const isReceived = (go: HomeGo | HomePendingGo | undefined) => !!go && 'received' in go
// 이름 · 갈 곳 · 표시를 한 줄로 (접근 이름)
export const spoken = (c: HomeCard, screenName: ScreenName) => [c.title, placeOf(c.go, screenName), isReceived(c.go) && '받은 링크', markOf(c.check)?.text].filter(Boolean).join(', ')

const atText = (at: Date) => `${at.toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })}에 읽음`

type Props = {
  c: HomeCard
  h: number
  icon?: boolean // 폭 1의 바로가기: 아이콘만. 이름과 갈 곳은 말풍선이 보인다 (HomeBoard)
  state?: HomeRowsState // 없으면 줄을 읽지 않는 카드
  lens?: string // "작가에게 보이는 것만" — 화면(/links)보다 적을 수 있다 (새 9-15)
  screenName: ScreenName
  goes?: boolean // 머리를 누르면 어디로 간다 → 작은 화살표. 한 칸 아이콘에는 자리가 없다
  sample?: boolean // 예시의 카드: 출처 자리에 딱지 (pages/schema-page model/sample.ts)
  still?: boolean // 홈을 고치는 중: 줄을 눌러도 열리지 않는다 (HC41)
  head: (inside: ReactNode) => ReactNode
  own?: { count: number | null; from: ReactNode; body: ReactNode } // 제 자료를 스스로 읽는 카드 (TurnCard): 머리의 수 · 출처 자리 · 몸
}

export function CardFace({ c, h, icon = false, state, lens, screenName, goes = false, still = false, sample = false, head, own }: Props) {
  const terms = useTerms()
  const shape = shapeOf(c)
  const mark = markOf(c.check)
  const keyword = renamedKeyword(c)
  const count = state?.status === 'ready' && shape === 'rows' && state.count > 0 ? state.count : null
  const arrow = goes && (
    <span className="home-card__arrow" aria-hidden="true">
      <Icon name="chevron-right" />
    </span>
  )
  const inside = icon ? (
    <ShortcutIcon c={c} />
  ) : shape === 'shortcut' ? (
    <>
      <span className="home-card__from">
        <ShortcutIcon c={c} />
        {isReceived(c.go) && <small>받은</small>}
      </span>
      <span className="home-card__to">
        <span className="home-card__name">{c.title}</span>
        {/* 좁으면 앞을 줄인다 — 끝(진짜 도메인)이 남게 */}
        <small className="home-card__place" data-host={c.go?.kind === 'web' || undefined}>
          <bdi>{c.problems ? '그리지 못했다' : placeOf(c.go, screenName)}</bdi>
        </small>
      </span>
      {arrow}
    </>
  ) : (
    <>
      <span className="home-card__name" title={c.title}>
        {c.title}
      </span>
      {own && own.count !== null && <b className="turns-total">{own.count.toLocaleString()}</b>}
      {own?.from}
      {count !== null && <small className="home-card__count">{count.toLocaleString()}</small>}
      {sample && <small className="home-card__sample">예시</small>}
      {!own && !sample && shape !== 'count' && shape !== 'heading' && (
        <small className="home-card__source" title={terms ? c.source.ref : undefined}>
          {SOURCE_LABEL[c.source.kind]}
          {/* 언제 읽은 자료인지 (새 4) — 내 카드에만. 기본 카드는 전과 같게 둔다 */}
          {c.mine && state?.status === 'ready' && (
            <time className="home-card__at" dateTime={state.at.toISOString()}>
              {' · '}
              {atText(state.at)}
            </time>
          )}
        </small>
      )}
      {arrow}
    </>
  )
  return (
    <>
      <div className="home-card__in">
        {head(inside)}
        {keyword && (
          <p className="home-card__of" title={keyword} data-keyword={c.keyword!.id}>
            키워드 <bdi>{keyword}</bdi>
          </p>
        )}
        {own ? own.body : (shape !== 'shortcut' && shape !== 'heading') || c.problems ? <Body c={c} h={h} state={state} still={still} taken={(mark ? 16 : 8) + (keyword ? 16 : 0) + (lens ? 16 : 0)} /> : null}
        {lens && (
          <p className="home-card__lens" data-lens>
            {lens}
          </p>
        )}
      </div>
      {mark && (
        <span className="home-card__mark" data-mark={mark.wait ? 'wait' : 'look'}>
          {icon ? mark.short : mark.text}
        </span>
      )}
    </>
  )
}

// 카드의 이름과 키워드의 지금 이름이 다를 때만 한 줄 — 카드 이름은 적어 둔 글이라, 키워드가 이름을 바꿨거나 번호를 잘못 적었으면 이것이 무엇의 링크인지 말한다
const renamedKeyword = ({ keyword, title }: HomeCard) => (keyword && 'term' in keyword && normalize(keyword.term) !== normalize(title) ? keyword.term : null)

const NOTE_PX = 18
const TWO_LINES_PX = 46 // 글이 두 줄인 줄 하나. 이만큼도 안 남으면 글을 한 줄로 줄여 첫 줄이 잘리지 않게 한다
function Body({ c, h, state, still, taken }: { c: HomeCard; h: number; state?: HomeRowsState; still: boolean; taken: number }) {
  const room = h * 68 - 12 - 2 - 44 - taken // 머리 아래에 남는 높이 (px)
  const reason = errorReason(state?.status === 'error' ? state.message.replace(/^Error: /, '') : '', useMock().on) // 갈무리 보기: 까닭 글(서버 detail · 요청 주소)은 싣지 않는다
  if (c.problems)
    return (
      <div className="home-card__error" data-problems tabIndex={0} role="group" aria-label={`${c.title} 까닭`}>
        이 카드를 그리지 못했다 — 내 카드 파일을 고치고 새로 고친다
        <ul>
          {c.problems.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      </div>
    )
  if (state?.status === 'loading')
    return (
      <p className="home-card__note" role="status">
        읽는 중…
      </p>
    )
  if (state?.status === 'error')
    return keyBlocked() ? null : ( // 열쇠가 막혔으면 열쇠 판이 맡는다 (plan-notice-pages 정할 것 9)
      <p className="home-card__error" role="alert">
        읽지 못했다{reason && ` — ${reason}`}{' '}
        <button type="button" className="link" aria-label={`${c.title} 다시 읽기`} onClick={state.retry}>
          다시 읽기
        </button>
      </p>
    )
  if (state && c.source.show === 'count') return <p className="home-card__total">{state.count.toLocaleString()}</p>
  if (!state || state.rows.length === 0)
    return (
      <p className="home-card__note" title={c.empty} style={{ WebkitLineClamp: Math.floor(room / NOTE_PX) }}>
        {c.empty}
      </p>
    )
  // 링크의 줄: 갈 곳이 통째로 보이는 줄만 그린다 → 가려진 채 초점을 받는 고리가 없다. 한 줄도 안 들어가면 아래의 보통 줄(글)로 선다
  const linkRows = Math.floor(room / LINK_ROW_PX)
  if (linkRows > 0 && state.rows.some((r) => r.go))
    return (
      <ul className="home-card__rows" data-links>
        {state.rows.slice(0, linkRows).map((r) => (
          <li key={r.id}>
            <LinkRow r={r} still={still} />
          </li>
        ))}
      </ul>
    )
  return <TextRows rows={state.rows} still={still} tall={isTall(c)} tight={room < TWO_LINES_PX} />
}

// 보통 줄. to가 있으면 줄 전체가 이 앱의 화면으로 가는 고리다
function TextRows({ rows, still, tall, tight }: { rows: HomeRow[]; still: boolean; tall: boolean; tight: boolean }) {
  const box = useRef<HTMLUListElement>(null)
  // 안 들어가 옆 단으로 넘어간 줄(persona-home.css)의 고리는 초점도 받지 않는다. 글이 두 줄로 바뀌는지는 그려 봐야 안다
  const opens = !still && rows.some((r) => r.to)
  useLayoutEffect(() => {
    const el = box.current
    if (!el || !opens) return
    const read = () => {
      const right = el.getBoundingClientRect().right
      for (const a of el.querySelectorAll('a')) a.inert = a.getBoundingClientRect().left >= right
    }
    read()
    const watch = new ResizeObserver(read)
    watch.observe(el)
    return () => watch.disconnect()
  }, [opens, rows])
  return (
    <ul ref={box} className="home-card__rows" data-tall={tall || undefined} data-tight={tight || undefined}>
      {rows.map((r) => {
        const inside = (
          <>
            {r.label !== undefined && <span className="home-card__label">{r.label}</span>}
            <span className="home-card__text">
              <span title={r.text}>{r.text}</span>
            </span>
            {r.meta.length > 0 && (
              <small className="home-card__meta" title={r.meta.join(' · ')}>
                {r.meta.join(' · ')}
              </small>
            )}
          </>
        )
        return (
          <li key={r.id}>
            {r.to && !still ? (
              <Link className="home-card__open" to={r.to} aria-label={[r.label, r.text, ...r.meta].filter(Boolean).join(', ')}>
                {inside}
              </Link>
            ) : (
              inside
            )}
          </li>
        )
      })}
    </ul>
  )
}

// 링크의 줄: 이름과 갈 곳이 따로 된 줄이다. 갈 곳은 앞을 줄여 끝(진짜 도메인)을 남긴다. 주소는 판정이 돌려준 것만 쓰고, 열 수 없는 주소는 글로 선다 (docs/security/security-link-capture.md LC13 ~ LC15)
function LinkRow({ r, still }: { r: HomeRow; still: boolean }) {
  const go = r.go && r.go.kind !== 'screen' ? r.go : undefined
  const open = go && go.kind !== 'none' ? go : undefined
  const place = open ? placeOf(open, String) : '열 수 없는 주소'
  const inside = (
    <>
      <span className="home-card__name" title={r.text}>
        {r.label ? `${r.label} ` : ''}
        {r.text}
      </span>
      <span className="home-card__under">
        <small className="home-card__place" data-host={open?.kind === 'web' || undefined}>
          <bdi>{place}</bdi>
        </small>
        {isReceived(go) && <small>받은</small>}
        {r.meta.length > 0 && <small className="home-card__meta">{r.meta.join(' · ')}</small>}
      </span>
    </>
  )
  if (!open || still) return <div className="home-card__link">{inside}</div>
  const web = open.kind === 'web'
  return (
    <a className="home-card__link" href={open.href} rel="noopener noreferrer" {...(web && { target: '_blank' })} aria-label={[r.text, place, isReceived(open) && '받은 링크', web && '새 탭'].filter(Boolean).join(', ')}>
      {inside}
    </a>
  )
}
