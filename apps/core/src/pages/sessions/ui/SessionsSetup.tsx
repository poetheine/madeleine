import { USER_FOLDER } from '@madeleine/db/user-folder'
import { Icon } from '@madeleine/icons'
import { NoticeCommand } from '@madeleine/shell'
import type { ReactNode } from 'react'
import type { SessionListAnswer } from '@/entities/session'

// 받은 사람의 판에서 목록 대신 서는 안내: 꺼져 있음(설정에 sessions 칸이 없거나 틀림) · 기록 폴더가 없음.
// 경로는 보이지 않는다 — 적을 자리의 꼴만. 무엇을 읽고 무엇을 하지 않는지 · 켜는 법 · 위험 한 줄.
// 모양은 안내 쪽의 한 모양(아이콘 원 · 제목 · 명령 칸과 복사), 글은 세션 목록의 기획안(docs/plan/plan-public-session-list.md)이 정한다 (docs/plan/plan-notice-pages.md 정할 것 10)
const EXAMPLE = '{ "sessions": { "folders": { "blog": "~/work/blog" } } }'
const ALL = '"folders": "all"'
const MOVED = '"claudeDir": "~/…/.claude"'

function Frame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="notice notice--body sessions__setup" aria-labelledby="sessions-setup-title" data-notice="sessions-off">
      <div className="notice__box">
        <span className="notice__icon" aria-hidden="true">
          <Icon name="comments" />
        </span>
        <h3 id="sessions-setup-title" className="notice__title">
          {title}
        </h3>
        {children}
      </div>
    </section>
  )
}

export function SessionsSetup({ setup }: { setup: Omit<SessionListAnswer, 'roots'> }) {
  // 화면의 글만 — 자료 폴더를 옮긴 사람도 있어 '기본'을 붙인다
  const config = (
    <>
      자료 폴더(기본 <code>{`~/${USER_FOLDER}`}</code>)의 <code>config.json</code>
    </>
  )
  if (setup.noClaude)
    return (
      <Frame title="Claude Code의 기록 폴더를 찾지 못했다">
        <p className="notice__why">
          기본 자리는 홈 폴더의 <code>.claude/projects</code>다. Claude Code를 이 컴퓨터에서 쓴 적이 없거나 다른 자리에 두었다. 지금은 Claude Code의 기록만 읽는다.
        </p>
        <NoticeCommand
          text={MOVED}
          label={
            <>
              다른 자리에 두었으면 {config}의 <code>sessions</code> 칸에 <code>{MOVED}</code>를 더하고 앱을 다시 켠다.
            </>
          }
        />
      </Frame>
    )
  return (
    <Frame title="세션 기록은 꺼져 있다">
      {setup.bad && (
        <p className="sessions__note sessions__note--warn" role="status">
          설정의 <code>sessions</code> 칸을 읽지 못해 꺼 두었다: {setup.bad}
        </p>
      )}
      <p className="notice__why">이 컴퓨터의 Claude Code 대화 기록을 보여 주는 화면이다. 기록은 읽기만 한다 — 고치거나 지우거나 어디로 보내지 않고, 앱이 사본을 만들지 않는다.</p>
      <NoticeCommand text={EXAMPLE} label={<>켜려면 {config}에 이 칸을 더하고 앱을 다시 켠다. 적은 폴더에서 연 세션만 읽는다:</>} />
      <p className="notice__why">
        모든 프로젝트의 세션을 읽으려면 폴더 목록 대신 <code>{ALL}</code>를 적는다.
      </p>
      <p className="notice__more sessions__setup-risk">켜면 같은 컴퓨터의 다른 프로그램도 앱을 거쳐 이 기록을 읽을 수 있다. 자세한 것은 문서 · 도움말의 「세션 기록」.</p>
    </Frame>
  )
}
