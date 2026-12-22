import { Component, type ReactNode } from 'react'
import { useMock } from '@madeleine/foundry/lib'
import { NoticeView, type Notice, type NoticePlace } from '@madeleine/shell'
import { EDITION } from './edition'

// 화면이 그리다 던졌을 때 받는 자리 (docs/plan/plan-notice-pages.md 정할 것 5): 화면(라우트)마다 받는다 — 셸 안의 화면이면 셸은 남고 본문만 안내.
// 오류 글은 만드는 사람의 말을 보이는 판(EDITION.terms)에서 펼친 채, 받은 사람의 판은 접힌 채. 갈무리 보기를 켜 둔 동안은 싣지 않는다 (경로 · 이름이 섞일 수 있다).
// 바깥으로 알리는 단추는 두지 않는다 (콘솔에는 React가 남긴다). 주소가 바뀌면(at) 다시 그려 본다

export const crashNotice = (place: NoticePlace, detail: string | null, open: boolean): Notice => ({
  id: 'crash',
  place,
  icon: 'refresh',
  title: '이 화면을 그리다 멈췄습니다',
  why: '자료는 그대로입니다. 다시 읽으면 대개 돌아옵니다.',
  steps: [
    { kind: 'button', label: '다시 읽기', press: () => window.location.reload() },
    { kind: 'link', to: '/', label: '홈으로' },
  ],
  ...(detail ? { detail: { text: detail, open } } : {}),
  lang: 'ko',
})

const textOf = (error: unknown) => (error instanceof Error ? `${error.name}: ${error.message}` : String(error))

function Crash({ error, place }: { error: unknown; place: NoticePlace }) {
  const hidden = useMock().on
  return <NoticeView notice={crashNotice(place, hidden ? null : textOf(error), EDITION.terms)} />
}

type Props = { at: string; place: NoticePlace; children: ReactNode }
type State = { error: unknown; at: string; failed: boolean }
export class ScreenBoundary extends Component<Props, State> {
  state: State = { error: null, at: this.props.at, failed: false }
  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error, failed: true }
  }
  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.at !== state.at ? { error: null, failed: false, at: props.at } : null
  }
  render() {
    return this.state.failed ? <Crash error={this.state.error} place={this.props.place} /> : this.props.children
  }
}
