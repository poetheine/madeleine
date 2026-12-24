import { useWidgetBar, type ShellDrawer } from '@madeleine/shell'
import { draftKey, WIDGET_MEMO_ID } from '@/entities/memo'
import { useMock, useTerms } from '@madeleine/foundry/lib'
import { memoTo, useOwnPersona } from '@madeleine/foundry/persona'
import { CaptureHidden } from '@madeleine/foundry/ui'
import { MemoPad } from '@/widgets/memo-pad'
import { MEMO_TEXT_ID, MEMO_TITLE_ID } from '../model/memo'

// 공통 메모 Drawer의 몸 (docs/spec/spec-top-header.md 6절). 글과 남긴 메모는 위젯 막대의 전용 id로 — 페르소나 메모와 다른 글. 모아 보는 곳은 지금 페르소나의 메모 화면(<앞머리>/memo).
// 틀(머리 · 핀 · 닫기 · hidden · 밀어 넣기 · 바깥 누름 · Esc)은 @madeleine/shell의 WidgetDrawer (docs/plan/plan-shell-package.md 3-6 #36 · 정할 것 3, 이슈 #100 걸음 4)

// 셸 틀에 넘기는 것 (ShellFrame widgets.drawer)
export const MEMO_DRAWER: ShellDrawer = {
  title: '메모',
  titleId: MEMO_TITLE_ID,
  focusId: MEMO_TEXT_ID, // 손으로 열면 칸으로
  // 눌러도 "바깥"이 아닌 것 (틀의 Drawer · 여닫는 단추에 더해): 집중 모드 단추(숨었다가 있던 대로 나와야 한다) · 헤더의 글로벌 검색(메모 위에 뜬다) ·
  // 갈무리 보기 단추(켜도 메모 Drawer는 열린 채 몸만 숨김 한 줄로 — 열림 · 핀의 기억을 건드리지 않게)
  notOutside: '[data-focus-toggle], [data-global-search], [data-capture-toggle], [data-brunch-ask]',
  // Esc를 제가 쓰는 것 (틀의 펼친 메뉴 · [data-takes-esc]에 더해 — 글로벌 검색은 할 일이 있을 때 data-takes-esc): 터미널
  keepsEsc: '.xterm',
  body: <MemoBody />,
}

// 갈무리 보기를 켜면 칸을 그리지 않고 한 줄만 (plan-capture-safe 정한 것 8) — 글 · 목록 · 개수를 읽지도 쓰지도 않는다. 끄면 저장된 글로 다시 연다
function MemoBody() {
  const { on } = useMock()
  const terms = useTerms()
  const { open } = useWidgetBar()
  const { base } = useOwnPersona()
  return (
    <>
      <p title={!terms ? undefined : `localStorage ${draftKey(WIDGET_MEMO_ID)} — 쓰다 만 글은 이 브라우저에만 있다. 남긴 메모는 쓰는 사이트에서 portal.memos로 옮긴다`}>어느 페르소나에서나 같은 글 · 페르소나 메모와 다른 글</p>
      {on ? <CaptureHidden what="메모" /> : <MemoPad persona={WIDGET_MEMO_ID} id={MEMO_TEXT_ID} labelledBy={MEMO_TITLE_ID} autoFocus={false} open={open} all={memoTo(base)} rows={4} />}
    </>
  )
}
