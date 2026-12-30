import { useLayoutEffect, useRef } from 'react'
import { useLocation, type createBrowserRouter } from 'react-router'
import { captureSeedNow, captureUrl, hrefCover, useMock } from '../../../shared/lib'

// 갈무리 보기의 주소창 (plan-capture-safe 정한 것 7 (가)): 켬이면 식별자가 든 주소(책 · 글 · 묶음 · 세트 · 세션)를 촬영용 주소로 바꿔 쓰고, 끄면 되돌린다.
// 라우터의 위치는 그대로 둔다 — 화면은 고른 것(책 · 세션)을 쥔 채 남고, 주소창 글만 바뀐다(history.replaceState, 라우터의 이력 상태는 그대로 옮김).
// 한계: 켬 동안 뒤로 · 앞으로 가기와 새로 고침은 촬영용 주소(목록 화면)로 간다 — 고른 것은 주소에 없다

type Loc = { pathname: string; search: string; hash: string }
const barNow = () => `${window.location.pathname}${window.location.search}${window.location.hash}`
const replaceBar = (shown: string) => {
  if (barNow() !== shown) window.history.replaceState(window.history.state, '', shown)
}

// 앱 안 이동이 이력에 실제 주소를 넣은 바로 그 자리에서 덮는다 — 라우터 구독(App.tsx)이 부른다. React가 다시 그리기를 기다리지 않는다.
// 켜기 전에 쌓인 이력 칸으로 뒤로 · 앞으로 갈 때(popstate)도 라우터가 같은 사건 안에서 구독을 불러 덮는다 (잼: popstate 뒤 남은 수 0).
// 브라우저가 사건 전에 주소창을 먼저 바꾸는 그 짧은 순간은 앱이 막을 수 없다
export function rewriteAddress(loc: Loc) {
  if (captureSeedNow() !== null) replaceBar(captureUrl(loc))
}

// 상황 · 자유 페이지로 가는 고리의 href도 덮는다: 켬이면 그 id가 문서 어디에도 없게 (SI9 · FP10). 누르면 실제 주소로 간다 — 라우터의 고리는 href가 아니라 to로 옮긴다. 새 탭으로 열면 덮은 주소
export function coverHrefs(router: Pick<ReturnType<typeof createBrowserRouter>, 'createHref'>) {
  const real = router.createHref
  router.createHref = (to) => (captureSeedNow() === null ? null : hrefCover(to.pathname)) ?? real(to)
}

// 켜고 끌 때 · 처음 열 때 (그리기 전에)
export function CaptureAddress() {
  const { on } = useMock()
  const loc = useLocation()
  const rewrote = useRef(false)
  useLayoutEffect(() => {
    if (!on && !rewrote.current) return // 켠 적이 없으면 주소창을 건드리지 않는다
    replaceBar(on ? captureUrl(loc) : `${loc.pathname}${loc.search}${loc.hash}`)
    rewrote.current = on
  }, [on, loc])
  return null
}
