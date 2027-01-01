// 열쇠 판에 서는 로그인 폼과 첫 브라우저의 한 쪽 (이슈 #18, docs/plan/plan-login.md A3 · A5, docs/security/security-login.md LG14 · LG16).
// 리액트 없이 DOM으로 그린다 — 판(key-boot.ts)과 같은 까닭. 짜임은 안내 쪽(notice.css)이고 칸의 모양만 key-boot.css에 있다.
// 비밀번호는 입력 칸에만 있다: 보낼 때 꺼내고 답을 받으면 비운다. 저장소 · 주소 · 기록에 적지 않는다. 칸에 name을 두지 않고 method는 post다 — 스크립트가 멎은 채 눌려도 주소에 붙지 않게
import type { LoginAnswer } from '@madeleine/foundry/api'
import { watchCapture } from '@madeleine/foundry/lib'
import type { NoticeLang } from '@madeleine/shell'
import { OPEN_COMMAND, START_COMMAND } from '@/shared/config/notice'

type Words = {
  title: string
  password: string
  show: string
  hide: string
  keep: string
  keepNote: string
  enter: string
  entering: string
  forgot: string
  care: string
  empty: string
  said: { wrong: string; busy: string; away: string; none: string }
  rest: (left: string) => string
  restDone: string
  seconds: (n: number) => string
  ask: { why: string; stay: string; reload: string }
  first: { title: string; why: string; field: string; again: string; blank: string; differ: string; door: string; set: string; setting: string; later: string; failed: string }
}
export const FORM_WORDS: Record<NoticeLang, Words> = {
  ko: {
    title: '로그인',
    password: '비밀번호',
    show: '보기',
    hide: '가리기',
    keep: '이 브라우저에서 계속 로그인',
    keepNote: '30일 넘게 쓰지 않으면 다시 묻습니다. 끄면 브라우저를 닫을 때, 늦어도 12시간 뒤에 끝납니다. 빌린 컴퓨터에서는 끄고, 다 쓴 뒤 톱니 메뉴에서 로그아웃합니다.',
    enter: '로그인',
    entering: '확인하는 중',
    forgot: '비밀번호를 잊었나요?',
    care: '들어와 있던 브라우저에 갑자기 이 화면이 뜨면, 비밀번호를 치기 전에 앱이 켜져 있는지 봅니다.',
    empty: '비밀번호를 칩니다.',
    said: {
      wrong: '비밀번호가 맞지 않습니다.',
      busy: '다른 로그인을 확인하는 중입니다. 잠시 뒤에 다시 누릅니다.',
      away: `앱 서버에 닿지 못합니다. ${START_COMMAND}로 앱을 켠 뒤 다시 누릅니다.`,
      none: '비밀번호가 정해져 있지 않습니다. 아래 명령의 주소로 들어옵니다.',
    },
    rest: (left) => `여러 번 틀렸습니다. 잠시 쉬었다가 다시 할 수 있습니다. ${left} 남았습니다. ${OPEN_COMMAND}의 주소는 지금도 됩니다.`,
    restDone: '이제 다시 할 수 있습니다.',
    seconds: (n) => (n >= 60 ? `${Math.floor(n / 60)}분 ${n % 60}초` : `${n}초`),
    ask: { why: '로그인했습니다. 이 탭에 저장하지 않은 글이 있어 화면을 새로 읽지 않았습니다.', stay: '하던 화면으로', reload: '새로 읽기' },
    first: {
      title: '비밀번호를 정해 둘까요?',
      why: '다른 브라우저에서 터미널 없이 로그인할 수 있습니다. 나중에 톱니 메뉴의 로그인 설정에서도 정합니다.',
      field: '새 비밀번호 (10자 이상)',
      again: '새 비밀번호 한 번 더',
      blank: '새 비밀번호를 한 번 더 칩니다.',
      differ: '두 비밀번호가 다릅니다. 다시 칩니다.',
      door: '비밀번호는 앱을 여는 문입니다. 자료 파일은 잠그지 않습니다. 이 컴퓨터의 내 계정으로 도는 프로그램은 파일을 바로 읽을 수 있습니다. 다른 곳에서 쓰는 비밀번호는 쓰지 마세요.',
      set: '정하기',
      setting: '정하는 중',
      later: '나중에',
      failed: '정하지 못했습니다. 다시 누릅니다.',
    },
  },
  en: {
    title: 'Sign in',
    password: 'Password',
    show: 'Show',
    hide: 'Hide',
    keep: 'Stay signed in on this browser',
    keepNote: 'You are asked again after 30 days without use. When off, it ends when you close the browser, or after 12 hours at the latest. On a borrowed computer, turn this off, and sign out with 로그아웃 in the gear menu when you are done.',
    enter: 'Sign in',
    entering: 'Checking',
    forgot: 'Forgot your password?',
    care: 'If this screen suddenly appears in a browser that was already signed in, check that the app is running before you type your password.',
    empty: 'Type your password.',
    said: {
      wrong: 'That password is not right.',
      busy: 'Another sign-in is being checked. Try again in a moment.',
      away: `The app server cannot be reached. Start the app with ${START_COMMAND}, then try again.`,
      none: 'No password is set. Come in with the address from the command below.',
    },
    rest: (left) => `Too many wrong passwords. You can try again in ${left}. The address from ${OPEN_COMMAND} still works.`,
    restDone: 'You can try again now.',
    seconds: (n) => (n >= 60 ? `${Math.floor(n / 60)} min ${n % 60} s` : `${n} s`),
    ask: { why: 'You are signed in. This tab has unsaved text, so the page was not reloaded.', stay: 'Back to the page', reload: 'Reload' },
    first: {
      title: 'Set a password?',
      why: 'You can then sign in from another browser without the terminal. You can also set it later from 로그인 설정 in the gear menu.',
      field: 'New password (10 characters or more)',
      again: 'New password again',
      blank: 'Type the new password again.',
      differ: 'The two passwords do not match. Type them again.',
      door: 'The password opens the app. It does not lock your data files. Programs running under your own user account can read the files directly. Do not reuse a password from somewhere else.',
      set: 'Set password',
      setting: 'Setting',
      later: 'Later',
      failed: 'The password was not set. Try again.',
    },
  },
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (text) node.textContent = text
  return node
}
function button(text: string, main: boolean, type: 'submit' | 'button' = 'button') {
  const b = el('button', `notice__action${main ? ' notice__action--main' : ''}`, text)
  b.type = type
  return b
}
const line = (...nodes: Node[]) => {
  const row = el('div', 'notice__actions')
  row.append(...nodes)
  return row
}

// 폼의 틀: 비밀번호 관리자가 쓸 이름(보이지 않음) · 이름표 · 칸 · 보기 단추 · 알리는 자리. again = 한 번 더 치는 칸의 이름표
function frame(w: Words, label: string, autocomplete: 'current-password' | 'new-password', again?: string) {
  const form = el('form', 'key-form')
  form.method = 'post'
  form.noValidate = true
  const who = el('input', 'key-form__who')
  who.type = 'text'
  who.autocomplete = 'username'
  who.value = 'madeleine'
  who.tabIndex = -1
  who.readOnly = true
  who.setAttribute('aria-hidden', 'true')
  const input = (id: string, text: string) => {
    const name = el('label', 'key-form__label', text)
    name.htmlFor = id
    const field = el('input', 'key-form__field')
    field.id = id
    field.type = 'password'
    field.autocomplete = autocomplete
    field.spellcheck = false
    field.setAttribute('autocapitalize', 'off')
    field.setAttribute('aria-describedby', 'key-said')
    return { name, field }
  }
  const { name, field } = input('key-password', label)
  const more = again ? input('key-again', again) : null
  const fields = more ? [field, more.field] : [field]
  const eye = button(w.show, false)
  const show = (on: boolean) => {
    for (const one of fields) one.type = on ? 'text' : 'password'
    eye.textContent = on ? w.hide : w.show
  }
  // 갈무리 보기를 켜면 보이던 비밀번호를 가린다 (LG31). 판이 내려갔으면 그만 본다
  const stop = watchCapture(() => {
    show(false)
    if (!form.isConnected) stop()
  })
  eye.setAttribute('aria-controls', fields.map((one) => one.id).join(' '))
  eye.addEventListener('click', () => show(field.type === 'password'))
  const row = el('div', 'key-form__row')
  row.append(field, eye)
  // 읽어 주는 자리는 먼저 서 있어야 새 글을 읽는다. 세는 숫자는 글마다 읽히지 않게 따로 둔다
  const said = el('p', 'key-form__said')
  said.id = 'key-said'
  said.setAttribute('role', 'alert')
  const say = (text: string, at = field) => {
    said.textContent = text
    for (const one of fields) one.setAttribute('aria-invalid', String(Boolean(text) && one === at))
  }
  form.append(who, name, row, ...(more ? [more.name, more.field] : []), said)
  // 보낼 글을 꺼내고 가린다
  const take = () => {
    show(false)
    return field.value
  }
  return { form, field, again: more?.field, said, say, take }
}

export type LoginForm = { nodes: Node[]; field: HTMLInputElement }
type LoginDo = { login: (password: string, keep: boolean) => Promise<LoginAnswer>; stay: () => void; reload: () => void }

export function loginForm(lang: NoticeLang, to: LoginDo): LoginForm {
  const w = FORM_WORDS[lang]
  const { form, field, said, say, take } = frame(w, w.password, 'current-password')
  const keep = el('input', '')
  keep.type = 'checkbox'
  keep.checked = true
  keep.setAttribute('aria-describedby', 'key-keep')
  const check = el('label', 'key-form__check')
  check.append(keep, el('span', '', w.keep))
  const note = el('p', 'key-form__note', w.keepNote)
  note.id = 'key-keep'
  const go = button(w.enter, true, 'submit')
  form.append(check, note, line(go))

  let busy = false
  let resting: ReturnType<typeof setInterval> | undefined
  const rest = (wait: number) => {
    const until = Date.now() + wait * 1000
    say(w.rest(w.seconds(wait)))
    said.setAttribute('aria-live', 'off') // 1초마다 읽지 않게. 처음 글은 role=alert가 이미 읽었다
    go.setAttribute('aria-disabled', 'true')
    clearInterval(resting)
    resting = setInterval(() => {
      const left = Math.ceil((until - Date.now()) / 1000)
      if (left > 0) return void (said.textContent = w.rest(w.seconds(left)))
      clearInterval(resting)
      resting = undefined
      go.removeAttribute('aria-disabled')
      said.removeAttribute('aria-live')
      say(w.restDone)
      field.setAttribute('aria-invalid', 'false')
    }, 1000)
  }
  // 들어왔지만 새 자리이고, 이 탭에 치던 글이 있다 (LG24)
  const ask = () => {
    const back = button(w.ask.stay, true)
    back.addEventListener('click', to.stay)
    const again = button(w.ask.reload, false)
    again.addEventListener('click', to.reload)
    const why = el('p', 'notice__why', w.ask.why)
    why.setAttribute('role', 'status')
    form.replaceChildren(why, line(back, again))
    back.focus()
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    if (busy || resting) return
    const password = take()
    if (!password) {
      say(w.empty)
      return field.focus()
    }
    busy = true
    say('')
    go.textContent = w.entering
    go.setAttribute('aria-disabled', 'true')
    void to.login(password, keep.checked).then((got) => {
      busy = false
      if (got.is !== 'away' && got.is !== 'busy') field.value = '' // 맞았는지 보지 못했으면 다시 치지 않게 둔다
      go.textContent = w.enter
      go.removeAttribute('aria-disabled')
      if (got.is === 'in') return
      if (got.is === 'ask') return ask()
      if (got.is === 'rest') rest(got.wait)
      else say(w.said[got.is])
      field.focus()
    })
  })
  const forgot = el('p', 'key-form__forgot', w.forgot)
  const care = el('p', 'key-form__note', w.care)
  return { nodes: [form, care, forgot], field }
}

// 첫 브라우저에서 한 번: 비밀번호를 정해 둘까요 (plan-login.md A5). set이 던지는 글은 서버의 까닭이다
export function firstForm(lang: NoticeLang, to: { set: (password: string) => Promise<void>; close: () => void }): LoginForm {
  const w = FORM_WORDS[lang]
  const { form, field, again, say, take } = frame(w, w.first.field, 'new-password', w.first.again)
  const door = el('p', 'key-form__note', w.first.door)
  const go = button(w.first.set, true, 'submit')
  const later = button(w.first.later, false)
  later.addEventListener('click', to.close)
  form.append(door, line(go, later))
  let busy = false
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    if (busy) return
    const password = take()
    if (!password) {
      say(w.empty)
      return field.focus()
    }
    // 다르게 쳤으면 보내지 않는다. 친 것은 두어 보기로 견줄 수 있다
    if (again!.value !== password) {
      say(again!.value ? w.first.differ : w.first.blank, again)
      return again!.focus()
    }
    busy = true
    say('')
    go.textContent = w.first.setting
    void to.set(password).then(
      () => {
        field.value = again!.value = ''
        to.close()
      },
      (e: unknown) => {
        busy = false
        go.textContent = w.first.set
        say(e instanceof Error && e.message ? e.message : w.first.failed)
        field.focus()
      },
    )
  })
  return { nodes: [form], field }
}
