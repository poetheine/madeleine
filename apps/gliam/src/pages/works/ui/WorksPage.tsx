import { formatKst } from '@madeleine/foundry/lib'
import { Button, DataTable, Loadable, type Column } from '@madeleine/foundry/ui'
import { Link } from 'react-router'
import { sizeText, useWorks, WORK_STATUS, type WorkRow } from '../../../entities/work'
import { workPath } from '../../../shared/lens'

// 작품 목록 (이슈 #117, docs/plan/plan-gliam-works.md 5절). 책 목록과 같은 머리와 표. 영상은 받지 않는다
const no = (text: string) => <span className="muted">{text}</span>
const whole = (w: WorkRow) => (w.broken ? null : w)
const COLUMNS: Column<WorkRow>[] = [
  { key: 'title', header: '제목', render: (w) => (w.broken ? <>{w.id} <span className="stale-badge">목록 파일을 읽지 못함</span></> : w.opens ? <Link to={workPath(w.id)}>{w.title}</Link> : w.title) },
  { key: 'genre', header: '갈래', render: (w) => whole(w)?.genre || no('모름') },
  { key: 'status', header: '상태', render: (w) => (!w.broken && w.status ? WORK_STATUS[w.status] : no('모름')) },
  { key: 'size', header: '크기', render: (w) => (!w.broken && sizeText(w.size)) || no('모름') },
  { key: 'takes', header: '시안', render: (w) => whole(w)?.takes ?? no(w.broken ? '모름' : '목록 없음'), align: 'right' },
  { key: 'moments', header: '영상이 된 순간', render: (w) => (!w.broken && w.moments ? w.moments.join(' / ') : no('모름')), align: 'right' },
  { key: 'asks', header: '작가 차례', render: (w) => (w.broken ? no('모름') : w.asks ? <strong>{w.asks}</strong> : 0), align: 'right' },
]

export const WorksClosed = () => <p className="muted">스튜디오 폴더를 찾지 못했다. 폴더가 제자리에 있으면 앱 서버를 다시 켠 뒤에 보인다.</p>

export function WorksPage() {
  const { state, reload } = useWorks()
  return (
    <div className="page">
      <header className="page__head">
        <h2>작품 목록</h2>
        <div className="page__actions"><Button label="새로 보기" onClick={reload} /></div>
      </header>
      <Loadable state={state} what="작품 목록을">
        {(data) =>
          !data.open ? (
            <WorksClosed />
          ) : (
            <>
              {data.works.length > 0 && <DataTable columns={COLUMNS} rows={data.works} rowKey={(w) => w.id} caption={`작품 ${data.works.length}편`} />}
              {data.works.some((w) => w.broken) && <p>읽지 못한 작품은 스튜디오가 쓰는 중일 수 있다. 새로 보기를 누르면 다시 읽는다.</p>}
              <p className="muted">{formatKst(data.when)}에 읽음. {data.works.length ? '스튜디오 저장소를 읽기만 한다. 매니페스트와 시안 목록 가운데 하나만 있어도 나온다.' : '아직 작품이 없다. 스튜디오의 작품 폴더에 매니페스트나 시안 목록이 있으면 나온다.'}</p>
            </>
          )
        }
      </Loadable>
    </div>
  )
}
