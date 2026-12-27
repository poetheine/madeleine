import { asksBrunch } from './ask-switch'
import { isBrunch } from './brunch'

// 바깥 주소를 새 탭으로 연다. 로그인하지 않은 채 브런치 글을 열면 그 글의 조회수가 올라가므로, 브런치면 먼저 묻는다 (이슈 #221).
// <a>는 catchLinks가 문서 전체에서 잡는다 — 링크를 그리는 자리는 아무것도 하지 않아도 된다. window.open은 잡을 수 없으니 이 함수로만 연다 (outside.test.ts가 본다)
let asked: string | null = null // 묻는 중인 주소
const heard = new Set<() => void>()
const put = (href: string | null) => {
  asked = href
  heard.forEach((tell) => tell())
}

export const openNow = (href: string) => void window.open(href, '_blank', 'noopener,noreferrer')
// 누르기가 끝난 뒤에 묻는다 — 부른 쪽이 초점을 제자리에 두고 나서 창이 뜨게 (닫히면 그 자리로 돌아간다)
const ask = (href: string) => void setTimeout(() => put(href))
export const openOutside = (href: string) => (isBrunch(href) && asksBrunch() ? ask(href) : openNow(href))

export const asking = {
  now: () => asked,
  listen: (tell: () => void) => {
    heard.add(tell)
    return () => void heard.delete(tell)
  },
  done: () => put(null),
}

// 문서 전체의 링크 누르기: 보통 누르기 · 보조 글쇠와 함께 · Enter는 click, 가운데 단추는 auxclick으로 온다.
// 맨 먼저(capture) 막아 두어, 뒤의 처리기가 사건을 멈춰도 그냥 열리지 않는다. 화면이 스스로 막은 누름(홈 아이콘의 첫 두드림)은 여는 것이 아니라 묻지 않는다
export function catchLinks(): () => void {
  const onPress = (e: MouseEvent) => {
    if (e.defaultPrevented || (e.type === 'auxclick' && e.button !== 1)) return
    const link = e.composedPath().find((el): el is Element => el instanceof Element && el.matches('a[href], area[href]'))
    const href = link?.getAttribute('href')
    if (!href || !isBrunch(href, document.baseURI) || !asksBrunch()) return
    e.preventDefault()
    let stopped = false
    e.preventDefault = () => void (stopped = true)
    setTimeout(() => !stopped && put(new URL(href, document.baseURI).href))
  }
  window.addEventListener('click', onPress, true)
  window.addEventListener('auxclick', onPress, true)
  return () => {
    window.removeEventListener('click', onPress, true)
    window.removeEventListener('auxclick', onPress, true)
  }
}
