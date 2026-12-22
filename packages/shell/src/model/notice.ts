// 안내 쪽의 자료 (docs/plan/plan-notice-pages.md 5 · 6절): 앱 대신 서는 쪽 하나 = 이 자료 하나.
// 리액트 부품(ui/Notice.tsx)과 리액트가 뜨기 전에 그리는 DOM 함수(notice-dom.ts)가 같은 자료를 읽는다. 요청 · 저장소를 모른다
import type { IconName } from '@madeleine/icons'

// 어디에 서나: cover = 화면 전체를 덮는다(셸 없음) · body = 셸의 본문 칸 안 · part = 다른 것이 위에 있는 화면의 한 칸 (홈의 섹션 자리 — 위 여백을 줄인다)
export type NoticePlace = 'cover' | 'body' | 'part'

// 다음 걸음 하나. 한 쪽에 하나에서 셋. 첫 고리 · 단추가 주된 걸음(채운 단추)
export type NoticeStep =
  | { kind: 'command'; text: string; label: string } // 터미널에 칠 명령. 복사 단추가 붙는다 (클립보드 — 요청이 아니다)
  | { kind: 'link'; to: string; label: string; whole?: boolean; newTab?: boolean } // whole = 문서 통째 이동 (다른 주인 · 다른 출처). 아니면 그 앱의 라우터로. newTab = 새 탭 (바깥 대시보드)
  | { kind: 'button'; label: string; press: () => void } // 다시 읽기 · 다시 닿아 보기

export type NoticeLang = 'ko' | 'en'

export type Notice = {
  id: string // 안내의 이름 (key-used · unknown · gone …) — 시험이 고른다
  place: NoticePlace
  icon: IconName // 꾸밈 (읽히지 않는다). 뜻은 제목이 진다
  title: string // 한 줄. 무엇이 안 되나
  why?: string // 한 줄. 왜 (알 때만)
  steps: readonly NoticeStep[]
  more?: { to: string; label: string; whole?: boolean } // 자세히 — 문서 쪽
  detail?: { text: string; open: boolean } // 접힌 자세히 (멈춤의 오류 글)
  lang: NoticeLang
}

export const NOTICE_WORDS = {
  ko: { copy: '복사', copied: '복사함', detail: '오류 글' },
  en: { copy: 'Copy', copied: 'Copied', detail: 'Error text' },
} as const satisfies Record<NoticeLang, { copy: string; copied: string; detail: string }>

// 걸음을 줄로 묶는다: 명령은 제 줄에, 이어진 고리 · 단추는 한 줄에. main = 주된 걸음(명령이 아닌 첫 걸음)인가
export type NoticeRun = { kind: 'command'; step: Extract<NoticeStep, { kind: 'command' }> } | { kind: 'actions'; steps: { step: Exclude<NoticeStep, { kind: 'command' }>; main: boolean }[] }
export function noticeRuns(steps: readonly NoticeStep[]): NoticeRun[] {
  const runs: NoticeRun[] = []
  let mainTaken = false
  for (const step of steps) {
    if (step.kind === 'command') {
      runs.push({ kind: 'command', step })
      continue
    }
    const main = !mainTaken
    mainTaken = true
    const last = runs[runs.length - 1]
    if (last?.kind === 'actions') last.steps.push({ step, main })
    else runs.push({ kind: 'actions', steps: [{ step, main }] })
  }
  return runs
}

// 덮는 쪽의 창 제목
export const noticeTitle = (notice: Pick<Notice, 'title'>, product: string) => `${notice.title} · ${product}`
