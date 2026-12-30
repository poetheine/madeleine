// 화면의 맨 처음 (main.tsx가 다른 무엇보다 먼저 부른다): 한 번 주소를 읽어 지우고, /api 요청에 열쇠 조각을 붙인다 (docs/security/security-local-key.md KEY5 · KEY12 · KEY18).
// 열쇠가 없으면 안내 쪽(열쇠 판) 하나가 화면을 덮는다 — 다른 API를 되풀이해 부르지 않는다 (foundry api/key.ts가 막는다). 리액트가 뜨지 않아도 보이게 DOM으로 바로 그린다.
// 판은 요청을 하나도 더하지 않는다: 글 · 아이콘은 묶음 안의 것, 언어는 브라우저 값(navigator.language), 복사는 클립보드. 모양은 셸의 notice.css(base.css가 읽는다 — main.tsx) (docs/plan/plan-notice-pages.md 5절 · 정할 것 4 · 11)
// 비밀번호를 정한 앱에서는 판에 로그인 폼이 선다 (이슈 #18, key-form.ts). 있던 자리로 로그인하면 새로 읽지 않고 판만 걷는다 — 뒤의 화면과 치던 글은 그대로 있다 (docs/security/security-login.md LG24)
import { installKey, reachAgain, type KeyMissing } from '@madeleine/foundry/api'
import { drawNotice, type Notice, type NoticeLang } from '@madeleine/shell'
import { PRODUCT_NAME, SITE } from '@/shared/config'
import { firstForm, FORM_WORDS, loginForm } from './key-form'
import { KEY_WORDS, keyLang, keyNotice } from './key-notice'
import { quietPath } from './key-quiet'
import './key-boot.css'

// 뒤의 앱을 막는다: 판 밖의 body 자식은 모두 inert — 나중에 붙는 것(대화상자 · 메뉴의 자리)도. 돌려주는 것 = 막은 것만 푼다 (본래 막혀 있던 것은 그대로)
function shut(panel: HTMLElement): () => void {
  const closed = new Set<HTMLElement>()
  const close = (node: Node) => {
    if (!(node instanceof HTMLElement) || node === panel || node.tagName === 'SCRIPT' || node.hasAttribute('inert')) return
    node.setAttribute('inert', '')
    closed.add(node)
  }
  document.body.childNodes.forEach(close)
  const watch = new MutationObserver((list) => {
    if (!panel.isConnected) return watch.disconnect() // 판이 내려가면 (쪽을 새로 읽기 전) 더 막지 않는다
    list.forEach((m) => m.addedNodes.forEach(close))
  })
  watch.observe(document.body, { childList: true })
  return () => {
    watch.disconnect()
    closed.forEach((node) => node.removeAttribute('inert'))
  }
}

let lift: (() => void) | null = null // 서 있는 판을 걷는다

// 판을 세운다. fill = 판에 더 그리고 초점을 받을 것을 준다 (없으면 제목)
function put(notice: Notice, fill: (root: HTMLElement, box: HTMLElement) => HTMLElement | null) {
  lift?.()
  const before = document.activeElement
  const title = document.title
  const drawn = drawNotice(notice)
  const { root } = drawn
  root.classList.add('key-needed')
  const first = fill(root, root.querySelector<HTMLElement>('.notice__box')!) ?? drawn.title
  document.body.append(root)
  const open = shut(root)
  const own = (document.title = `${notice.title} · ${PRODUCT_NAME}`)
  first.focus({ preventScroll: true })
  lift = () => {
    lift = null
    root.remove()
    open()
    if (document.title === own) document.title = title // 뒤의 화면이 그사이 바꿨으면 둔다
    if (before instanceof HTMLElement && before !== document.body && before.isConnected) before.focus({ preventScroll: true })
    else {
      // 본래 초점이 없었다 → 키보드가 화면의 맨 앞에서 시작하게 둔다
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    }
  }
}
const ready = (work: () => void) => (document.body ? work() : document.addEventListener('DOMContentLoaded', work, { once: true }))
const langNow = (): NoticeLang => keyLang(navigator.languages?.length ? navigator.languages : [navigator.language])

function show(why: KeyMissing, login: boolean) {
  ready(() => {
    if (quietPath(window.location.pathname)) return // 떠 있는 앱의 투명한 창 (key-quiet.ts)
    if (document.querySelector('.key-needed:not([data-notice="key-first"])')) return
    const lang = langNow()
    const form = login && why !== 'host'
    const notice = keyNotice(why, lang, window.location.pathname + window.location.search, form)
    put(notice, (_root, box) => {
      if (form) {
        const { nodes, field } = loginForm(lang, { login: key.login, stay: key.stay, reload: () => window.location.reload() })
        box.querySelector('.notice__command')!.before(...nodes)
        return field
      }
      // 정할 수 있는 사이트에서만 알린다 (개발 사이트에는 정하지 않는다)
      if (why !== 'host' && SITE.id === 'author') {
        const hint = document.createElement('p')
        hint.textContent = KEY_WORDS[lang].later
        box.querySelector('.notice__command')!.after(hint)
      }
      return null
    })
  })
}

// 첫 브라우저가 한 번 주소로 들어왔고 비밀번호가 없다 (plan-login.md A5). 새로 읽으면 다시 묻지 않는다 — 톱니 메뉴의 `로그인 설정`에 있다
function first() {
  ready(() => {
    if (quietPath(window.location.pathname) || document.querySelector('.key-needed')) return
    const lang = langNow()
    const w = FORM_WORDS[lang].first
    const close = () => lift?.()
    put({ id: 'key-first', place: 'cover', icon: 'lock', title: w.title, why: w.why, steps: [], lang }, (root, box) => {
      const { nodes, field } = firstForm(lang, {
        close,
        set: async (password) => {
          const r = await fetch('/api/key/login/set', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password, others: false }), cache: 'no-store' }).catch(() => null)
          if (!r?.ok) throw new Error(((await r?.json().catch(() => null)) as { detail?: string } | null | undefined)?.detail ?? '')
        },
      })
      box.append(...nodes)
      root.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && !e.isComposing) close()
      })
      return field
    })
  })
}

// 막힘이 풀렸다: 판을 걷고, 막힌 동안 실패한 읽기만 다시 읽는다. 쓰기는 사람이 다시 누른다
function freed() {
  lift?.()
  reachAgain()
}

const key = installKey({ onMissing: show, onFree: freed, onFirst: first })
