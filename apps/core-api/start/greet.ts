// 다 켜진 뒤 맨 끝에 한 번 나오는 글. 처음 켠 때(와 --guide)는 안내까지, 다음부터는 짧게.
// 문서는 받은 폴더에서 본 자리다 (release 시험이 있는 파일인지 본다). 한글은 터미널에서 두 칸이라 맞춘 빈칸이 글자 수와 다르다
export type Greeting = { name: string; address: string; data: string; writing?: string; guide: boolean; bold: boolean }

export const AGAIN = 'pnpm start --guide'

export function greeting({ name, address, data, writing, guide, bold }: Greeting): string {
  const strong = (text: string) => (bold ? `\x1b[1m${text}\x1b[22m` : text)
  if (!guide)
    return `
  ${strong(name)}   ${strong(address)}
  자료 ${data} · ${writing ? `원고 ${writing} · ` : ''}끄기 Ctrl+C · 안내 ${AGAIN}
`
  return `
  ${strong(name)}
  자료를 옮겨 오지 않고, 있는 자리를 가리켜 다시 찾는 작업 공간

  열기     ${strong(address)}
  자료     ${data}   (이 컴퓨터에만 있습니다)${writing ? `\n  원고     ${writing}` : ''}
  끄기     Ctrl+C

  처음이라면
    시작하기              docs/ko/get-started.md
    에이전트로 시작하기   docs/ko/start-with-an-agent.md
    막혔을 때             docs/ko/faq.md

  English: docs/get-started.md

  다음부터는 짧게 나옵니다. 이 안내를 다시 보려면 ${AGAIN}
`
}
