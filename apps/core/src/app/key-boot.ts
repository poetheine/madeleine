// 화면의 맨 처음 (main.tsx가 다른 무엇보다 먼저 부른다): 한 번 주소를 읽어 지우고, /api 요청에 열쇠 조각을 붙인다 (docs/security/security-local-key.md KEY5 · KEY12 · KEY18).
// 열쇠가 없으면 안내 쪽(열쇠 판) 하나가 화면을 덮는다 — 다른 API를 되풀이해 부르지 않는다 (foundry api/key.ts가 막는다). 리액트가 뜨지 않아도 보이게 DOM으로 바로 그린다.
// 판은 요청을 하나도 더하지 않는다: 글 · 아이콘은 묶음 안의 것, 언어는 브라우저 값(navigator.language), 복사는 클립보드. 모양은 셸의 notice.css(base.css가 읽는다 — main.tsx) (docs/plan/plan-notice-pages.md 5절 · 정할 것 4 · 11)
import { installKey, type KeyMissing } from '@madeleine/foundry/api'
import { drawNotice } from '@madeleine/shell'
import { PRODUCT_NAME } from '@/shared/config'
import { keyLang, keyNotice } from './key-notice'
import { quietPath } from './key-quiet'
import './key-boot.css'

// 뒤의 앱을 막는다: 판 밖의 body 자식은 모두 inert — 나중에 붙는 것(대화상자 · 메뉴의 자리)도
function shut(panel: HTMLElement) {
  const close = (node: Node) => {
    if (node instanceof HTMLElement && node !== panel && node.tagName !== 'SCRIPT') node.setAttribute('inert', '')
  }
  document.body.childNodes.forEach(close)
  const watch = new MutationObserver((list) => {
    if (!panel.isConnected) return watch.disconnect() // 판이 내려가면 (쪽을 새로 읽기 전) 더 막지 않는다
    list.forEach((m) => m.addedNodes.forEach(close))
  })
  watch.observe(document.body, { childList: true })
}

function show(why: KeyMissing) {
  const put = () => {
    if (quietPath(window.location.pathname)) return // 떠 있는 앱의 투명한 창 (key-quiet.ts)
    if (document.querySelector('.key-needed')) return
    const lang = keyLang(navigator.languages?.length ? navigator.languages : [navigator.language])
    const notice = keyNotice(why, lang, window.location.pathname + window.location.search)
    const { root, title } = drawNotice(notice)
    root.classList.add('key-needed')
    document.body.append(root)
    shut(root)
    document.title = `${notice.title} · ${PRODUCT_NAME}`
    title.focus({ preventScroll: true })
  }
  if (document.body) put()
  else document.addEventListener('DOMContentLoaded', put, { once: true })
}

installKey(show)
