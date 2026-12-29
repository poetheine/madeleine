import { useFetch } from '@madeleine/foundry/api'
import { Button, Loadable } from '@madeleine/foundry/ui'
import { useEffect } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { getWork, loadWorks, useWorksOpen, type OpenWork } from '../../../entities/work'
import { lookPath, writerPath } from '../../../shared/lens'
import { lookAt, StoryFilm } from '../../../widgets/story-film'
import { momentsOf, takesOf } from '../model/moments'
import { useShown, useTexts } from '../model/useReads'
import { WorksClosed } from './WorksPage'
import './works.css'

// 작품의 주소는 첫 순간으로 넘긴다. 작품의 첫 화면은 다음 덩이다 (docs/plan/plan-gliam-works.md 11절)
export function WorkPage() {
  const { work = '' } = useParams()
  return <Navigate to={lookPath(work, '1')} replace />
}

// 작품 하나의 이야기와 영상을 나란히
export function LookPage() {
  const { work = '' } = useParams()
  const state = useWorksOpen()
  if (state.status !== 'ready') return <Said title="작품"><Loadable state={state} what="작품을">{() => null}</Loadable></Said> // 열려 있다는 답이 오기 전에는 작품을 묻지 않는다
  if (!state.data.open) return <Said title="작품"><WorksClosed /></Said>
  return <Read key={work} id={work} />
}
const Said = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="page">
    <header className="page__head"><h2>{title}</h2></header>
    {children}
  </div>
)
const ToList = () => <Link to={writerPath('/works')}>작품 목록으로</Link>

function Read({ id }: { id: string }) {
  const { state, reload } = useFetch(() => getWork(id), [id])
  if (state.status !== 'ready') return <Said title={id}><Loadable state={state} what="작품을">{() => null}</Loadable></Said>
  const work = state.data
  if (!work) return <Gone id={id} />
  if (work.broken) return <Said title={work.id}><p>이 작품의 매니페스트나 시안 목록을 읽지 못했다. 스튜디오가 쓰는 중일 수 있다. 그대로면 파일의 쉼표와 따옴표가 맞는지 본다.</p><p><Button label="다시 읽기" onClick={reload} /></p><p><ToList /></p></Said>
  if (!momentsOf(work, {}).length) return <Said title={work.title}><p>아직 나란히 볼 이야기도 영상도 없다.</p><p><ToList /></p></Said>
  return <Look key={state.at} work={work} onAgain={reload} /> // 다시 읽을 때마다 새로 연다 — 못 받은 영상과 글도 다시 묻게
}
// 열어 둔 사이에 지워졌거나 이름이 바뀌었다: 옆 패널과 목록이 옛 이름을 보이지 않게 목록을 한 번 다시 읽는다 (docs/security/security-gliam-works.md GW19)
function Gone({ id }: { id: string }) {
  useEffect(loadWorks, [])
  return <Said title={id}><p>그런 작품이 없다. 지워졌거나 이름이 바뀌었을 수 있다.</p><p><ToList /></p></Said>
}

// onAgain = 작품부터 다시 읽는다. 물음 · 글 · 영상이 함께 새것이 된다
function Look({ work, onAgain }: { work: OpenWork; onAgain: () => void }) {
  const { moment = '1' } = useParams()
  const [query] = useSearchParams()
  const navigate = useNavigate()
  const takes = takesOf(work)
  const at = { moment, take: query.get('take') ?? undefined }
  const blank = momentsOf(work, {})
  const known = blank.some((m) => m.id === moment)
  const now = lookAt(blank, takes, at)
  const texts = useTexts(work.id, known ? now.moment.stories.map((s) => s.id) : [])
  const { shown, at: gotAt, onBad } = useShown(work.id, known ? now.take?.id : undefined)
  if (!known) return <Said title={work.title}><p>그런 순간이 없다. 이 작품의 순간은 {blank.length}개다.</p><p><Link to={lookPath(work.id, '1')}>첫 순간 보기</Link></p></Said>

  const take = work.takes.find((t) => t.id === now.take?.id)
  const ask = take?.ask
  const newer = gotAt !== undefined && gotAt !== take?.file?.at
  const closed = work.stories.filter((s) => !s.key).map((s) => s.title)
  const aside = [
    closed.length > 0 && `이어진 이야기: ${closed.join(', ')} (제목만. 원고는 여기서 열지 않는다)`,
    work.others > 0 && `다른 갈래의 시안 ${work.others}개는 여기서 열지 않는다`,
    work.skipped > 0 && `꼴이 달라 읽지 못한 것 ${work.skipped}개`,
  ].filter((line) => line !== false)
  return (
    <div className="page works-look" data-fill>
      <header className="page__head"><h2>{work.title}<span className="page__sub">이야기와 영상</span></h2></header>
      {aside.length > 0 && <p className="muted">{aside.join(' · ')}</p>}
      {newer && <div className="works-newer" role="status"><p>작품을 읽은 뒤에 이 파일이 새것으로 바뀌었다. 물음과 글은 앞의 것일 수 있다.</p><Button label="다시 읽기" size="sm" onClick={onAgain} /></div>}
      {ask && <p className="works-ask"><strong>{ask}</strong> <span className="muted">스튜디오가 적음</span></p>}
      <StoryFilm moments={momentsOf(work, texts)} takes={takes} at={at} onAt={(to) => navigate(lookPath(work.id, to.moment, to.take), { replace: true })} shown={shown} onBad={onBad} onAgain={onAgain} />
    </div>
  )
}
