// 다 켜진 뒤 맨 끝에 한 번 나오는 글. 처음 켠 때(와 --guide)는 안내까지, 다음부터는 짧게.
// 문서는 받은 폴더에서 본 자리다 (release 시험이 있는 파일인지 본다). 한글은 터미널에서 두 칸이라 맞춘 빈칸이 글자 수와 다르다
// 문서 주소가 길어 이름표를 짧게 둔다 — 한 줄이 80칸을 넘으면 터미널이 주소를 꺾는다
// docs = 지은 문서의 주소(끝 '/'). 있으면 처음 볼 글을 파일 자리 대신 주소로 보인다
// docsLanguage = 자료 폴더 config.json에서 정한 문서의 시작 언어 (#204). 'en'이면 영어 쪽을 앞에, 없거나 'ko'면 한국어 쪽을 앞에 (지금처럼)
// open = 한 번 주소 (주소 + /#k=<값>, docs/security/security-local-key.md KEY10). 터미널에 나오는 것은 이 한 줄뿐 — 주소만 한 줄을 차지해 눌러 열거나 베끼기 쉽게
// login = 비밀번호를 정해 두었다: 한 번 주소를 만들지 않는다 (docs/security/security-login.md LG17)
export type Greeting = { name: string; address: string; open?: string; login?: boolean; docs?: string; docsLanguage?: 'ko' | 'en' | null; data: string; writing?: string; guide: boolean; bold: boolean }

export const AGAIN = 'pnpm start --guide'
export const OPEN_AGAIN = 'pnpm open'

export function greeting({ name, address, open, login, docs, docsLanguage, data, writing, guide, bold }: Greeting): string {
  const strong = (text: string) => (bold ? `\x1b[1m${text}\x1b[22m` : text)
  const at = (page: string) => (docs ? `${docs}${page}` : `docs/madeleine/${page}.md`)
  const en = docsLanguage === 'en'
  const ko = en ? '' : 'ko/'
  const once = open ? `\n  새 브라우저는 아래 주소로 한 번 (10분 안 · 다시 받기 ${OPEN_AGAIN})\n  ${strong(open)}` : login ? `\n  새 브라우저는 비밀번호로 로그인 (잊었으면 ${OPEN_AGAIN})` : ''
  if (!guide)
    return `
  ${strong(name)}   ${strong(address)}
  자료 ${data} · ${writing ? `원고 ${writing} · ` : ''}끄기 Ctrl+C · 안내 ${AGAIN}${docs ? `\n  문서 ${docs}${ko}` : ''}${once}
`
  return `
  ${strong(name)}
  자료를 옮겨 오지 않고, 있는 자리를 가리켜 다시 찾는 작업 공간

  열기     ${strong(open ?? address)}${open ? `\n           한 번 · 10분 안. 연 브라우저는 다음부터 ${address}\n           다른 브라우저는 ${OPEN_AGAIN}으로 새 주소를 받는다` : login ? `\n           새 브라우저는 비밀번호로 로그인 (잊었으면 ${OPEN_AGAIN})` : ''}
  자료     ${data}   (이 컴퓨터에만 있습니다)${writing ? `\n  원고     ${writing}` : ''}
  끄기     Ctrl+C

  처음이라면
    시작하기     ${at(`${ko}get-started`)}
    에이전트로   ${at(`${ko}start-with-an-agent`)}
    막혔을 때    ${at(`${ko}faq`)}

  ${en ? `한국어: ${at('ko/get-started')}` : `English: ${at('get-started')}`}

  다음부터는 짧게 나옵니다. 이 안내를 다시 보려면 ${AGAIN}
`
}
