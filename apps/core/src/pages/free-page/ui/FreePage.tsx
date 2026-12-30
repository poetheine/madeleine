import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { cardsAt, changeFreePage, freePageAt, getFreePage, landed, landPage, madeNow, useFollowPages, useFreePages, type MyPage } from '@/entities/free-page'
import { HomeScreen } from '@/pages/schema-page'
import { ApiError, useFetch } from '@madeleine/foundry/api'
import { errorReason, useMock } from '@madeleine/foundry/lib'
import { usePersona } from '@madeleine/foundry/persona'
import { Button, Loadable } from '@madeleine/foundry/ui'
import { NoticeView } from '@madeleine/shell'

// 자유 페이지 한 장 /<앱>/<Lens>/b/<id> (docs/plan/plan-free-pages.md 4 · 5 · 6절).
// 카드를 읽고 그리는 페르소나는 늘 주인이다. 페이지 id는 판의 이름일 뿐, 페르소나를 받는 자리에 넘기지 않는다 (docs/security/security-free-pages.md FP6 · FP9)
export function FreePage() {
  const { pageId = '' } = useParams()
  const persona = usePersona()
  const { status, list, why, reload } = useFreePages()
  const { on } = useMock()
  useFollowPages(reload)
  if (status === 'loading' || status === 'off') return <p className="muted" role="status">읽는 중…</p>
  if (status === 'error')
    return <NoticeView notice={{ id: 'free-pages-failed', place: 'body', icon: 'info-circle', title: '페이지의 목록을 읽지 못했다', why: errorReason(why, on) || undefined, steps: [{ kind: 'button', label: '다시 읽기', press: reload }, { kind: 'link', to: persona.home, label: '홈으로' }], lang: 'ko' }} />
  return <One key={`${persona.id} ${pageId}`} page={freePageAt(list, pageId, persona.id)} />
}

// 보던 페이지가 목록에서 빠지면 치운 것이다. 고치는 중이면 판을 걷지 않는다 — 쓰던 배치를 잃지 않게 (FP16)
function One({ page }: { page: MyPage | undefined }) {
  const [last, setLast] = useState(page)
  const [held, setHeld] = useState(false)
  if (page && page !== last) setLast(page)
  // 없는 것 · 다른 페르소나의 것은 같은 말이다. 카드를 묻지 않는다
  if (!last || (!page && !held)) return <Missing away={!!last} />
  return <Board page={page ?? last} gone={!page} onHold={setHeld} />
}

function Missing({ away = false }: { away?: boolean }) {
  const { home, base } = usePersona()
  return (
    <NoticeView
      notice={{
        id: 'free-page-missing',
        place: 'body',
        icon: 'map',
        title: away ? '치운 페이지다' : '없는 페이지다',
        why: away ? '다른 곳에서 치웠다. 「모든 페이지」에서 되돌리면 카드까지 그대로 돌아온다.' : '치웠거나, 주소를 잘못 쳤다.',
        steps: [{ kind: 'link', to: `${base}/b`, label: '모든 페이지' }, { kind: 'link', to: home, label: '홈으로' }],
        lang: 'ko',
      }}
    />
  )
}

function Board({ page, gone, onHold }: { page: MyPage; gone: boolean; onHold: (hold: boolean) => void }) {
  const { on } = useMock()
  const [start] = useState(() => madeNow(page.id))
  useEffect(landed, [])
  const read = async () => {
    try {
      return await getFreePage(page.id, page.owner)
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null // 목록을 읽은 뒤에 치웠다
      throw e
    }
  }
  const { state, reload } = useFetch(read, [page.id, page.owner])
  return (
    <Loadable state={state} retry={reload}>
      {(got) =>
        got ? (
          <HomeScreen
            page={got.home}
            pages={got.pages}
            borrowed={got.borrowed}
            free={{ title: gone && on ? '페이지' : page.label, at: cardsAt(page.id), read: async () => (await read())?.home ?? null, actions: <PageActions page={page} />, start, gone, onHold }}
          />
        ) : (
          <Missing />
        )
      }
    </Loadable>
  )
}

// 이름은 창에서 바꾸고, 치우기는 묻지 않는다 — `모든 페이지`에서 바로 되돌릴 수 있다
function PageActions({ page }: { page: MyPage }) {
  const { edit, reload, ask } = useFreePages()
  const { base } = usePersona()
  const { on } = useMock()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  const putAway = async () => {
    if (busy) return
    setBusy(true)
    setWhy('')
    try {
      const { seen, deleted = new Date().toISOString() } = await changeFreePage(page, 'delete', {})
      landPage({ away: { ...page, seen, deleted } })
      navigate(`${base}/b`)
      edit((all) => all.filter((p) => p.id !== page.id))
    } catch (e) {
      setWhy(errorReason(e instanceof Error ? e.message : String(e), on) || '치우지 못했다')
      reload()
      setBusy(false)
    }
  }
  return (
    <>
      {why && <small className="error" role="alert">{why}</small>}
      <Button label="이름 바꾸기" data-rename disabled={busy || on} onClick={() => ask(page.id)} />
      <Button label="치우기" data-put-away disabled={busy || on} onClick={() => void putAway()} />
    </>
  )
}
