// 열쇠 판의 글과 자료 (docs/plan/plan-notice-pages.md 5 · 7절, 정할 것 1 · 4 · 11). 순수 — 그리기 · 걸기는 key-boot.ts
import type { KeyMissing } from '@madeleine/foundry/api'
import type { Notice, NoticeLang } from '@madeleine/shell'
import { FORM_WORDS } from './key-form'
import { DOCS_HOME, docsKo, HOME_ORIGIN, OPEN_COMMAND, PUBLIC_EDITION } from '@/shared/config/notice'

// ended = 비밀번호를 정한 앱에서 revoked의 까닭 (짧은 로그인이 끝난 것도 여기 든다) · later = 정하지 않은 앱의 판에 더하는 한 줄
type Words = { title: string; why: Record<KeyMissing, string>; ended: string; later: string; command: string; host: string; more: { to: string; label: string } | null }

// 판의 글 (정할 것 1 — 안내 쪽은 "합니다"). 자세히는 받은 사람의 판의 자주 묻는 것 — 작업실의 문서에는 그 쪽이 없어 두지 않는다
export const KEY_WORDS: Record<NoticeLang, Words> = {
  ko: {
    title: '열쇠가 필요합니다',
    why: {
      none: '이 브라우저는 아직 들어온 적이 없습니다.',
      used: '이 한 번 주소는 이미 썼거나 10분이 지났습니다.',
      host: `이 앱은 ${HOME_ORIGIN} 로만 엽니다. localhost로 열면 브라우저가 열쇠를 따로 둡니다.`,
      revoked: '이 브라우저의 열쇠가 맞지 않습니다. 열쇠를 새로 만들었거나 30일 넘게 쓰지 않았습니다.',
      out: '로그아웃했습니다.',
    },
    ended: '이 브라우저의 로그인이 끝났습니다. 로그인하면 하던 화면으로 돌아갑니다.',
    later: '비밀번호를 정해 두면 다음부터 여기서 로그인할 수 있습니다.',
    command: '앱을 켠 터미널에서 칩니다. 나온 주소를 이 브라우저에서 엽니다',
    host: '127.0.0.1로 열기',
    more: PUBLIC_EDITION ? { to: docsKo('faq#화면에-열쇠가-필요하다고-나옵니다'), label: '자주 묻는 것: 열쇠' } : null,
  },
  en: {
    title: 'A key is needed',
    why: {
      none: 'This browser has not been let in yet.',
      used: 'This one-time address was already used, or it is older than 10 minutes.',
      host: `Open this app at ${HOME_ORIGIN} only. Under localhost the browser keeps a separate key.`,
      revoked: "This browser's key no longer works. The key was reset, or it was not used for 30 days.",
      out: 'You are signed out.',
    },
    ended: 'This browser is no longer signed in. Sign in to go back to where you were.',
    later: 'Once you set a password, you can sign in here.',
    command: 'Run it in the terminal where the app is running. Open the new address in this browser',
    host: 'Open at 127.0.0.1',
    more: PUBLIC_EDITION ? { to: `${DOCS_HOME}faq#the-screen-says-a-key-is-needed`, label: 'FAQ: keys' } : null,
  },
}

// 브라우저 언어가 한국어면 한국어, 아니면 영어
export const keyLang = (languages: readonly string[]): NoticeLang => (languages.find(Boolean)?.toLowerCase().startsWith('ko') ? 'ko' : 'en')

// login = 비밀번호를 정한 앱이다: 폼의 제목과 까닭 (폼은 key-boot.ts가 끼운다)
// here = 지금 주소의 길 + 물음 (127.0.0.1로 열기가 같은 화면으로 가게)
export function keyNotice(why: KeyMissing, lang: NoticeLang, here: string, login = false): Notice {
  const w = KEY_WORDS[lang]
  const open = { kind: 'command', text: OPEN_COMMAND, label: w.command } as const
  return {
    id: `key-${why}`,
    place: 'cover',
    icon: 'lock',
    title: login ? FORM_WORDS[lang].title : w.title,
    why: login && why === 'revoked' ? w.ended : w.why[why],
    steps: why === 'host' ? [{ kind: 'link', to: `${HOME_ORIGIN}${here}`, label: w.host, whole: true }, open] : [open],
    ...(w.more ? { more: { ...w.more, whole: true } } : {}),
    lang,
  }
}
