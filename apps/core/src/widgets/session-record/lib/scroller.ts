import { viewTop } from '@madeleine/foundry/lib'

// 기록을 스크롤하는 것: 문서이거나, 건네받은 상자. 자리는 모두 화면 기준 px (getBoundingClientRect와 같은 자)
export function scrollerOf(box?: HTMLElement) {
  const el = box ?? document.documentElement
  const edge = () => (box ? box.getBoundingClientRect().top + box.clientTop : 0)
  const height = () => (box ? box.clientHeight : window.innerHeight)
  const y = () => (box ? box.scrollTop : window.scrollY)
  return {
    el, // overflow-anchor를 끌 곳
    heard: box ?? window, // scroll을 듣는 곳
    y,
    height,
    origin: () => edge() - y(), // 내용이 시작하는 자리
    top: () => (box ? edge() + (Number.parseFloat(getComputedStyle(box).scrollPaddingTop) || 0) : viewTop()), // 읽을 수 있는 곳의 위 끝
    bottom: () => edge() + height(),
    full: () => el.scrollHeight,
    gap: () => el.scrollHeight - height() - y(),
    by: (top: number) => (box ?? window).scrollBy({ top, behavior: 'instant' }),
    toBottom: () => (box ?? window).scrollTo({ top: el.scrollHeight, behavior: 'instant' }),
  }
}
