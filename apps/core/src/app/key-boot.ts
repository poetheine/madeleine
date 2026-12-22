// 화면의 맨 처음 (main.tsx가 다른 무엇보다 먼저 부른다): 한 번 주소를 읽어 지우고, /api 요청에 열쇠 조각을 붙인다 (docs/security/security-local-key.md KEY5 · KEY12 · KEY18).
// 열쇠가 없으면 판 하나에 한 줄만 보인다 — 다른 API를 되풀이해 부르지 않는다 (foundry api/key.ts가 막는다). 리액트가 뜨지 않아도 보이게 DOM으로 바로 그린다
import { installKey, type KeyMissing } from '@madeleine/foundry/api'
import { PUBLIC } from '@madeleine/db/user-folder'
import { SITE } from '@/shared/config'
import { quietPath } from './key-quiet'
import './key-boot.css'

// 새 한 번 주소를 찍는 명령: 받은 사람의 판은 pnpm open, 이 저장소는 사이트마다 (package.json)
const OPEN_COMMAND = PUBLIC ? 'pnpm open' : SITE.id === 'author' ? 'pnpm site:open' : 'pnpm api:open'
const HOME = `http://127.0.0.1:${SITE.web}`

const WHY: Record<KeyMissing, string | null> = {
  none: null,
  used: '이 한 번 주소는 이미 썼거나 10분이 지났다.',
  host: `주소는 ${HOME} 하나다 — 다른 이름(localhost 등)으로 열면 열쇠가 따로 논다.`,
  revoked: '열쇠가 맞지 않는다 — 무르거나 30일 넘게 쓰지 않았다.',
}

function show(why: KeyMissing) {
  const put = () => {
    if (quietPath(window.location.pathname)) return // 떠 있는 앱의 투명한 창 (key-quiet.ts)
    if (document.querySelector('.key-needed')) return
    const box = document.createElement('div')
    box.className = 'key-needed'
    box.setAttribute('role', 'alert')
    const title = document.createElement('strong')
    title.textContent = '열쇠가 필요하다'
    const text = document.createElement('p')
    text.textContent = `앱을 켠 터미널에 나온 「새 브라우저」 주소를 이 브라우저에서 연다. 지났으면 터미널에서 ${OPEN_COMMAND}을 쳐 새 주소를 받는다.`
    box.append(title, text)
    const more = WHY[why]
    if (more) {
      const p = document.createElement('p')
      p.textContent = more
      box.append(p)
    }
    document.body.append(box)
  }
  if (document.body) put()
  else document.addEventListener('DOMContentLoaded', put, { once: true })
}

installKey(show)
