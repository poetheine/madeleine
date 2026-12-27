// 화면에 무엇을 내놓나. 선언(페르소나 · 활동 · 탭)은 그대로 두고 내놓을 것만 고른다 — 기능이 들어오면 여기나 그 선언에서 다시 켠다
export type Edition = {
  personas: readonly string[] | null // 내놓을 페르소나와 그 차례. 첫째가 처음 켰을 때의 홈이다. null = 선언된 것 모두, 선언된 차례로
  onlyWorking: boolean // 눌러도 되지 않는 것을 감춘다 (personas/only-working.ts)
  hide: readonly string[] // 선언으로는 되는 것처럼 보이지만 아직 되지 않는 주소
  capture: boolean // 갈무리 보기(비공개 값을 가짜로 바꿔 보이기)를 켤 수 있다. 거짓이면 단추 · 메뉴 · 단축키가 모두 없고, 앞서 켜 둔 기억도 듣지 않는다
  terms: boolean // 만드는 사람의 말(표 이름 · 파일 자리 · 문서 번호)을 화면에 보인다
  sessionFolders: boolean // 세션 기록의 폴더(관리 탭 · 페르소나마다 거르기 · 폴더 주소)를 쓴다. 거짓이면 관리 탭이 없고 폴더 길을 부르지 않는다
  sessionRootWord: string // 세션 자리(Claude Code를 연 작업 폴더 하나)를 화면에서 부르는 말. 받침 없는 낱말만 (뒤에 붙는 말이 '를 · 는 · 가')
  sessionsOpen: readonly string[] | null // 폴더가 없거나 못 읽을 때 모든 세션을 보는 페르소나. null = 모두. 그 밖의 페르소나는 이은 폴더의 세션만 보고, 없으면 안내 한 줄
  myPersonas: boolean // 사용자가 만든 페르소나를 읽어 세운다. 거짓이면 그 길(GET /api/personas)을 부르지 않는다
}
export const EDITION: Edition = {
  personas: ['ceo', 'writer', 'parent'],
  onlyWorking: true,
  hide: ['/gliam/writer/brunch'], // 발행한 글을 들여오는 길이 아직 없다
  capture: false,
  terms: false,
  sessionFolders: true,
  sessionRootWord: '프로젝트', // config.json의 sessions.folders에 적은 이름 (안내 글도 project라고 부른다)
  sessionsOpen: ['ceo'], // CEO 밖의 페르소나는 이은 폴더의 세션만
  myPersonas: true, // 만든 것은 위의 personas에 적지 않아도 그 뒤에 선다
}
