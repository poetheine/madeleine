// 이 판의 문서가 /docs/ 아래 어디에 서나. 브라우저의 주소 주인 표(theme/owners.ts)까지 읽으므로 값만 둔다

// 안내가 서는 이름: 글은 docs/madeleine/, 주소는 /docs/madeleine/. /docs/는 이 컴퓨터에 있는 문서 묶음의 목록이다 (shelf.ts)
export const GUIDE: string = 'madeleine'

// 이름을 갖기 전에 /docs/ 바로 아래에 있던 쪽. 이것만 새 자리로 넘긴다 (shelf.ts). 새로 쓰는 쪽은 여기 더하지 않는다
export const MOVED: readonly string[] = [
  'bookshelf',
  'concepts',
  'faq',
  'get-started',
  'gliam',
  'home-cards',
  'mixing-ui-libraries',
  'other-editors',
  'personas',
  'sessions',
  'situations',
  'start-at-login',
  'start-with-an-agent',
  'your-data',
]
