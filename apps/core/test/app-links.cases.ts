// 링크 판정 시험 사례 (docs/security/security-app-links.md 7절 표 52줄 + 켜고 끔. 파일의 자리만 다른 것으로 지어냄). 서버 · 고치기 칸 · 그리기 세 곳의 시험이 이 한 파일을 함께 읽는다.
// 경로 · 볼트는 지어낸 것이다 (/opt/example/…, mock-vault, a · b). 한 줄에 넣을 주소가 여럿이면(51 · 52) 그 줄의 주소마다 같은 기대
// expect: 'app' · 'web' = 통과 (href = 다시 짠 주소), 'blocked' = 거절

export type LinkCase = { no: number; inputs: string[]; expect: 'app' | 'web' | 'blocked'; href?: string; why: string }

const NL = String.fromCharCode(0x0a)
const ZWSP = String.fromCharCode(0x200b) // 폭 없는 빈칸 (파일 안에 보이지 않는 글자를 두지 않게 숫자로)

export const LINK_CASES: LinkCase[] = [
  { no: 1, inputs: ['obsidian://open?vault=mock-vault&file=Projects%2FAlpha'], expect: 'app', href: 'obsidian://open?vault=mock-vault&file=Projects%2FAlpha', why: '그대로' },
  { no: 2, inputs: ['obsidian://open?vault=mock-vault&file=Projects/Alpha'], expect: 'app', href: 'obsidian://open?vault=mock-vault&file=Projects%2FAlpha', why: '/를 %2F로' },
  { no: 3, inputs: ['obsidian://open?file=Home&vault=mock-vault'], expect: 'app', href: 'obsidian://open?vault=mock-vault&file=Home', why: '차례를 vault → file로' },
  {
    no: 4,
    inputs: ['obsidian://open?vault=테스트&file=폴더/한글 노트'],
    expect: 'app',
    href: 'obsidian://open?vault=%ED%85%8C%EC%8A%A4%ED%8A%B8&file=%ED%8F%B4%EB%8D%94%2F%ED%95%9C%EA%B8%80%20%EB%85%B8%ED%8A%B8',
    why: '한글 · 빈칸을 %ED… · %20으로',
  },
  { no: 5, inputs: ['obsidian://open?vault=mock-vault&file=Home%23Heading'], expect: 'app', href: 'obsidian://open?vault=mock-vault&file=Home%23Heading', why: '머리말' },
  { no: 6, inputs: ['obsidian://search?vault=mock-vault&query=lorem%20ipsum'], expect: 'app', href: 'obsidian://search?vault=mock-vault&query=lorem%20ipsum', why: '그대로' },
  { no: 7, inputs: ['obsidian://search?vault=mock-vault'], expect: 'app', href: 'obsidian://search?vault=mock-vault', why: '질의 없는 찾기' },
  { no: 8, inputs: ['  obsidian://open?vault=a&file=b  '], expect: 'app', href: 'obsidian://open?vault=a&file=b', why: '앞뒤만 지움' },
  { no: 9, inputs: ['OBSIDIAN://open?vault=a&file=b'], expect: 'app', href: 'obsidian://open?vault=a&file=b', why: 'scheme만 소문자로' },
  { no: 10, inputs: ['vscode://file/opt/example/repo/README.md'], expect: 'app', href: 'vscode://file/opt/example/repo/README.md', why: '그대로' },
  { no: 11, inputs: ['vscode://file/opt/example/repo/a.ts:12:3'], expect: 'app', href: 'vscode://file/opt/example/repo/a.ts:12:3', why: '줄 · 열' },
  { no: 12, inputs: ['vscode://file/opt/example/한글 메모.md'], expect: 'app', href: 'vscode://file/opt/example/%ED%95%9C%EA%B8%80%20%EB%A9%94%EB%AA%A8.md', why: '조각마다 인코딩' },
  { no: 13, inputs: ['https://example.com/a'], expect: 'web', href: 'https://example.com/a', why: '지금 규칙' },
  { no: 14, inputs: ['obsidian://OPEN?vault=a&file=b'], expect: 'blocked', why: '동작은 소문자만' },
  { no: 15, inputs: ['obsidian:open?vault=a&file=b'], expect: 'blocked', why: '// 없음' },
  { no: 16, inputs: ['obsidian:///open?vault=a&file=b'], expect: 'blocked', why: '호스트 없음' },
  { no: 17, inputs: ['obsidian://open/../new?vault=a&name=x'], expect: 'blocked', why: '경로 있음(해석은 /new)' },
  { no: 18, inputs: ['obsidian://open/%2e%2e/new?vault=a'], expect: 'blocked', why: '같음' },
  { no: 19, inputs: ['obsidian://open/?vault=a&file=b'], expect: 'blocked', why: '경로 /' },
  { no: 20, inputs: ['obsidian://new@open?vault=a&file=b'], expect: 'blocked', why: '사용자 정보' },
  { no: 21, inputs: ['obsidian://open:80?vault=a&file=b'], expect: 'blocked', why: '포트' },
  { no: 22, inputs: ['obsidian://%6Fpen?vault=a&file=b'], expect: 'blocked', why: '인코딩한 동작' },
  { no: 23, inputs: ['obsidian://new?vault=a&name=x&content=y'], expect: 'blocked', why: '목록 밖 동작' },
  { no: 24, inputs: ['obsidian://open?vault=a&file=b&overwrite=true'], expect: 'blocked', why: '쓰기 매개변수' },
  { no: 25, inputs: ['obsidian://open?vault=a&file=b&content=x'], expect: 'blocked', why: '쓰기 매개변수' },
  { no: 26, inputs: ['obsidian://open?vault=a&file=b&x-success=https://example.com'], expect: 'blocked', why: '콜백' },
  { no: 27, inputs: ['obsidian://open?vault=a&file=b&vault=c'], expect: 'blocked', why: '두 번' },
  { no: 28, inputs: ['obsidian://open?vault=a&file=b&File=c'], expect: 'blocked', why: '목록 밖 이름(대소문자 그대로)' },
  { no: 29, inputs: ['obsidian://open?vault=a&file=b&'], expect: 'blocked', why: '빈 조각' },
  { no: 30, inputs: ['obsidian://open?vault=a&file'], expect: 'blocked', why: '= 없음 · file 없음' },
  { no: 31, inputs: ['obsidian://open?vault=a+b&file=c'], expect: 'blocked', why: '날 +' },
  { no: 32, inputs: ['obsidian://open?vault=a&file=%E0%A4'], expect: 'blocked', why: '풀기 실패' },
  { no: 33, inputs: ['obsidian://open?vault=a&file=%252e%252e%252fsecret'], expect: 'blocked', why: '이중 인코딩' },
  { no: 34, inputs: ['obsidian://open?vault=a&file=..%2Fother'], expect: 'blocked', why: '볼트 밖 조각' },
  { no: 35, inputs: ['obsidian://open?vault=a&file=%2Fopt%2Fexample%2Fx'], expect: 'blocked', why: '/로 시작' },
  { no: 36, inputs: ['obsidian://open?path=%2Fopt%2Fexample%2Fx.md'], expect: 'blocked', why: 'path (5-1 정한 것 3)' },
  { no: 37, inputs: ['obsidian://open?vault=a&file=b#x'], expect: 'blocked', why: '조각' },
  { no: 38, inputs: ['obsidian://open?vault=a&file=b%0Ac'], expect: 'blocked', why: '푼 값에 줄바꿈' },
  { no: 39, inputs: [`obsi${NL}dian://open?vault=a&file=b`], expect: 'blocked', why: '날 글에 제어 글자' },
  { no: 40, inputs: [`obsidian://open?vault=a&${ZWSP}file=b`], expect: 'blocked', why: '폭 없는 글자' },
  { no: 41, inputs: [`${String.fromCharCode(0x043e)}bsidian://open?vault=a&file=b`], expect: 'blocked', why: '첫 글자 키릴 — 해석 실패' },
  { no: 42, inputs: [`${[...'obsidian'].map((ch) => String.fromCharCode(ch.charCodeAt(0) + 0xfee0)).join('')}://open?vault=a&file=b`], expect: 'blocked', why: '전각 — 해석 실패 · NFKC 안 함' },
  { no: 43, inputs: ['obsidian://adv-uri?vault=a&commandid=x'], expect: 'blocked', why: '목록 밖 동작' },
  { no: 44, inputs: ['vscode://FILE/opt/example/a.md'], expect: 'blocked', why: '소문자만' },
  { no: 45, inputs: ['vscode://file/opt/example/../../etc/hosts'], expect: 'blocked', why: '점 조각' },
  { no: 46, inputs: ['vscode://file/opt/example/%2e%2e/x'], expect: 'blocked', why: '인코딩한 점 조각' },
  { no: 47, inputs: ['vscode://file//srv/share/a'], expect: 'blocked', why: '//로 시작' },
  { no: 48, inputs: ['vscode://file/opt/example/a.md?windowId=_blank'], expect: 'blocked', why: '질의' },
  { no: 49, inputs: ['vscode://file/opt/example/repo/'], expect: 'blocked', why: '폴더 (5-1 정한 것 5)' },
  { no: 50, inputs: ['vscode://vscode-remote/ssh-remote+host/x'], expect: 'blocked', why: '원격' },
  { no: 51, inputs: ['vscode://ms-python.python/run?x=1', 'vscode:extension/ms-python.python', 'vscode://vscode.git/clone?url=x'], expect: 'blocked', why: '확장 처리기 · // 없음 · 목록 밖' },
  { no: 52, inputs: ['javascript:alert(1)', 'data:text/html,x', 'file:///etc/hosts', 'iterm2:/command?c=date'], expect: 'blocked', why: '늘 막는 scheme · 목록 밖' },
]

// 켜고 끔 (같은 표에 덧붙임): obsidian.search를 끄면 6 · 7이 거절("앱 링크 꺼짐"), 1 · 10은 그대로 통과
export const WITHOUT_SEARCH: ReadonlySet<string> = new Set(['obsidian.open', 'vscode.file'])
export const TOGGLE_CASES: { no: number; expect: 'app' | 'blocked'; reason?: string }[] = [
  { no: 6, expect: 'blocked', reason: '앱 링크 꺼짐: obsidian://search' },
  { no: 7, expect: 'blocked', reason: '앱 링크 꺼짐: obsidian://search' },
  { no: 1, expect: 'app' },
  { no: 10, expect: 'app' },
]

// 까닭 글에 실리면 안 되는 것 (경로 · 매개변수 값, D1)
export const LEAKY = ['Users', 'example', 'secret', 'etc/hosts', 'mock-vault', 'Projects', 'srv', 'alert', 'commandid', 'windowId']
