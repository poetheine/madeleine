// 갈무리 보기를 켜 둔 동안 문서를 통째로 덮는다 (docs/security/security-docs-on-site.md DS11). 우리 문서에는 작가 말이 많다.
// 미리 그린 HTML에는 글이 이미 들어 있어, 화면의 코드가 돌기 전에 쪽 머리에서 먼저 덮어야 한다 → 지을 때 이 함수를 글자로 옮겨 따로 된 파일 하나로 내고(../.vitepress-react/config.ts),
// 쪽 머리의 맨 앞에서 보통 스크립트로 부른다(늦추지 않음). 개발 서버는 테마가 부른다.
// 글자로 옮겨지므로 이 함수는 밖의 이름을 하나도 쓰지 않는다 — 값은 모두 인자로
export const COVER_ATTR = 'data-docs-cover'
export const COVER_EVENT = 'docs-cover'
export const COVER_TEXT = '갈무리 보기를 켜 둔 동안 문서는 가린다. 끄려면 중심 화면의 머리에 있는 카메라 단추나 톱니 메뉴의 "갈무리 보기"를 누른다.'

// key가 null이면(덮개를 끈 판) ⌘ 글자 고르기만 한다
export function installCover(key: string | null, attr: string, event: string, text: string, title: string) {
  const root = document.documentElement
  if (root.hasAttribute(`${attr}-ready`)) return
  root.setAttribute(`${attr}-ready`, '')
  root.classList.toggle('mac', /Mac|iPhone|iPod|iPad/i.test(navigator.platform)) // 프로그램의 인라인 스크립트가 하던 일 (검색 단추의 ⌘ 글자) — 정책이 인라인을 막아 여기로 옮겼다
  if (key === null) return

  const style = document.createElement('style')
  style.textContent = `html[${attr}] body > * { display: none !important; } html[${attr}] body::before { content: ${JSON.stringify(text)}; display: block; max-width: 32rem; margin: 20vh auto 0; padding: 0 1.5rem; font: 1rem/1.7 system-ui, sans-serif; }`
  document.head.append(style)

  // 창 제목: 문서의 제목은 머리의 첫 <title>이다 → 덮는 동안 고정한 제목을 맨 앞에 둔다. 쪽을 옮길 때 화면이 적는 제목(document.title)은 받아 두기만 하고, 덮개를 걷을 때 적는다.
  // 적힌 뒤에 되돌리면 그 사이에 글의 제목이 탭으로 한 번 나간다 (docs/security/security-book-reading.md BK7)
  let mine: HTMLTitleElement | null = null
  let wanted: string | null = null
  const put = (on: boolean) => {
    if (on === root.hasAttribute(attr)) return
    root.toggleAttribute(attr, on)
    if (on) {
      mine = document.createElement('title')
      mine.textContent = title
      document.head.prepend(mine)
      Object.defineProperty(document, 'title', { configurable: true, get: () => title, set: (v) => void (wanted = String(v)) })
    } else {
      delete (document as { title?: string }).title // 가린 것을 걷으면 브라우저의 것이 다시 선다
      mine?.remove()
      mine = null
      if (wanted !== null) document.title = wanted
      wanted = null
    }
    window.dispatchEvent(new Event(event))
  }
  const look = () => {
    let on = true // 저장소를 못 읽으면 덮는다
    try {
      on = window.localStorage.getItem(key) !== null
    } catch {
      // 덮은 채로
    }
    put(on)
  }
  look()
  window.addEventListener('storage', look) // 다른 탭에서 켜고 끔
  window.addEventListener('pageshow', look) // 뒤로 가기로 되살아남
  window.addEventListener('focus', look)
  document.addEventListener('visibilitychange', look)
}
