import { useMock } from '@madeleine/foundry/lib'
import { CaptureHidden } from '@madeleine/foundry/ui'
import { SideGroup, SideLink } from '@madeleine/shell'
import { useId } from 'react'
import { matchPath } from 'react-router'
import { useWorks, WORK_STATUS } from '../../../entities/work'
import { lookPath, workPath, writerPath } from '../../../shared/lens'
import './writer-side.css'

// 작업 공간 Works의 옆 패널 (이슈 #117): 작품 밖이면 목록, 안이면 그 작품의 차례(책 안의 BookSide와 같은 짜임). 갈무리 보기에서는 작품의 이름도 가린다
export function WorksBody({ pathname }: { pathname: string }) {
  const { on } = useMock()
  if (on) return <CaptureHidden what="작품 목록" />
  const work = matchPath(writerPath('/works/:work/*'), pathname)?.params.work
  return work === undefined ? <List /> : <Inside id={work} />
}
function List() {
  const { state } = useWorks()
  return (
    <SideGroup label="작품">
      <SideLink to={writerPath('/works')} active>전체 목록</SideLink>
      {state.status === 'loading' && <p className="side-panel__title">읽는 중…</p>}
      {state.status === 'error' && <p className="side-panel__title error">목록을 읽지 못함</p>}
      {state.status === 'ready' && state.data.open &&
        state.data.works.map((w) =>
          !w.broken && w.opens ? <SideLink key={w.id} to={workPath(w.id)} active={false}>{w.title}</SideLink> : <p key={w.id} className="side-panel__title muted">{w.broken ? `${w.id} — 읽지 못함` : w.title}</p>,
        )}
    </SideGroup>
  )
}
function Inside({ id }: { id: string }) {
  const { state } = useWorks()
  const title = useId()
  const found = state.status === 'ready' && state.data.open ? state.data.works.find((w) => w.id === id) : undefined
  const work = found && !found.broken ? found : undefined
  return (
    <>
      <div className="side-group">
        <ul aria-label="작품 밖으로">
          <SideLink to={writerPath('/works')} active={false}><span aria-hidden>← </span>작품 목록</SideLink>
        </ul>
      </div>
      <div className="side-group">
        <div className="side-book">
          <span className="side-book__title" id={title}>{work?.title ?? id}</span>
          {work && <span className="side-book__status">{[work.genre, work.status && WORK_STATUS[work.status]].filter(Boolean).join(' · ') || '매니페스트 없음'}</span>}
        </div>
        <ul aria-labelledby={title}>
          <SideLink to={lookPath(id, '1')} active>이야기와 영상</SideLink>
        </ul>
      </div>
    </>
  )
}
