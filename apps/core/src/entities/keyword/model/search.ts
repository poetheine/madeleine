import type { SearchTemplate } from './types'

// 만들어 붙이는 검색 주소의 틀 셋 (docs/plan/plan-ceo-keyword-board.md 5-5 · 16-2): 코드 상수. 저장하지 않고 열 때마다 만든다.
// 화면에서 틀을 고치는 것은 나중 (14절). goesTo = 누르면 키워드가 가는 곳 — 화면에 글자로
export const SEARCH_TEMPLATES: SearchTemplate[] = [
  { id: 'google', label: '구글', url: 'https://www.google.com/search?q={q}', goesTo: 'google.com' },
  { id: 'wikipedia', label: '위키백과 (영문)', url: 'https://en.wikipedia.org/w/index.php?search={q}', goesTo: 'en.wikipedia.org' },
  { id: 'github', label: 'GitHub 저장소 검색', url: 'https://github.com/search?q={q}&type=repositories', goesTo: 'github.com' },
]
