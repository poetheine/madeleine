import { Icon } from '@madeleine/icons'
import type { ListView } from '@/entities/session'

// 이은 폴더만 보는 페르소나(app/edition.ts sessionsOpen 밖)에서 목록 대신 서는 안내: 이은 폴더가 없음 · 폴더를 읽지 못함 (entities/session listView의 shut).
// 모양은 안내 쪽의 한 모양(아이콘 원 · 제목 · 까닭 · 단추 줄 — notice.css), 글은 세션 목록 기획안의 16-6절. 폴더 이름 · 세션 수는 싣지 않는다
export function SessionsShut({ shut, open, onManage, onReload }: { shut: NonNullable<ListView['shut']>; open: string | null; onManage: () => void; onReload: () => void }) {
  const where = open ? `${open}의 세션 기록` : '세션 기록'
  return (
    <section className="notice notice--body sessions__setup" aria-labelledby="sessions-shut-title" data-notice={`sessions-${shut}`}>
      <div className="notice__box">
        <span className="notice__icon" aria-hidden="true">
          <Icon name={shut === 'down' ? 'database' : 'folder'} />
        </span>
        <h3 id="sessions-shut-title" className="notice__title">
          {shut === 'down' ? '폴더를 읽지 못했습니다' : '이 페르소나에 이은 폴더가 없습니다'}
        </h3>
        <p className="notice__why">{shut === 'down' ? '이 페르소나에서는 이은 폴더의 세션만 보입니다. 폴더를 읽지 못해 지금은 보일 수 없습니다.' : `${where} → 관리에서 폴더를 만들어 이으면 여기 보입니다.`}</p>
        <div className="notice__actions">
          {shut === 'down' ? (
            <button type="button" className="notice__action notice__action--main" onClick={onReload}>
              다시 읽기
            </button>
          ) : (
            <button type="button" className="notice__action notice__action--main" onClick={onManage}>
              관리에서 폴더 만들기
            </button>
          )}
        </div>
      </div>
    </section>
  )
}
