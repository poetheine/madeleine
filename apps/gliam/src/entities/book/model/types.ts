import { PUBLIC } from '@madeleine/db/user-folder'

// writing/books/books.json 한 줄 (+ API가 더한 DB 사본 상태)
export type BookStatus = 'seed' | 'drafting' | 'published' | (string & {})

export type Book = {
  id: string
  title: string
  status: BookStatus
  version: string
  path: string
  manifest?: string
  hasDashboard: boolean // books.json에 진척 파일의 자리(dashboard)가 적혀 있는지 — 자리는 싣지 않는다
  hasManifest: boolean // DB에 매니페스트 사본이 있는지
  importedAt: string | null // 사본을 들여온 시각
  fresh: boolean | null // 사본이 지금 파일과 같은지 (false면 다시 들인다)
  place?: 'shelf' | 'given' // Spring · 원고 폴더 (읽기만 하는 내 폴더)
  clash?: boolean // 같은 id의 책이 Spring에도 있어 그쪽이 가려졌다
  noSet?: true // 매니페스트에 "set": false — 이 책은 세트를 쓰지 않는다 (이슈 #218). 묶인 세트가 있으면 그래도 보인다
  docs?: { desk: boolean; draft: boolean } // 문서 서버로 읽게 지어 둔 것이 있나 (이슈 #217). 쓰는 사이트의 답에만 있다
  pendingEdits: number // 화면에서 고친 것 중 파일에 아직 안 들어간 것 (고친 횟수)
  differs: number | null // 그 가운데 정말 다른 칸의 수 = 들이기가 멈추며 말하는 수. 파일을 읽지 못하면 null (이슈 #247)
  seat?: 'same' | 'other' | 'unknown' // 들인 자리가 지금 파일과 같은가. 같을 때만 파일이 바뀐 뒤에도 적힌다
}

// root: 원고 폴더, 없으면 Spring · places: 두 자리를 읽은 결과 · from: 원고 폴더를 어디서 정했나 · settings: 그 설정 파일의 자리 (이 저장소에는 없다)
// example: 예시 책이 이미 있으면 그 id (서버가 만들 때와 같은 판단)
// closed: 만들기 · 들이기 단추가 눌리지 않는 까닭
// none: 원고 폴더가 아직 없다 (받은 사람의 첫날) — 오류가 아니다
export type BookList = { root: string /* 보이는 글 (홈은 ~) */; source: string; books: Book[]; none?: true; places?: BookPlace[]; from?: 'env' | 'config' | 'beside'; settings?: string; closed?: string; example?: string }
export type BookPlace = { name: 'shelf' | 'given'; root: string; state: 'ok' | 'none' | 'bad' }
// 받은 사람의 판은 안내 글과 같은 말로 — Spring은 우리끼리 부르는 이름이다
export const PLACE_LABELS = { shelf: PUBLIC ? '자료 폴더' : 'Spring', given: '원고 폴더' } as const

export const STATUS_LABELS: Record<string, string> = {
  seed: '씨앗',
  drafting: '쓰는 중',
  published: '발행',
}
