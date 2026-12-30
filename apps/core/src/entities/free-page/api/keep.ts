import { getJson, postJson } from '@madeleine/foundry/api'
import { listOf, type MyPage } from '../model/free-pages'

// 만들고 이름을 바꾸고 옮기고 치우고 되돌리기 (이슈 #240 단위 4, apps/core-api/src/free-pages.ts). 답에는 이름이 없다 — 보낸 이름으로 목록을 고친다. seen = 읽을 때의 지문: 그사이 파일이 바뀌었으면 409
export type GonePage = MyPage & { deleted: string }
type Kept = { id: string; seen: string; order: number; deleted?: string }

export const createFreePage = (owner: string, label: string): Promise<MyPage> => postJson<Kept>('/api/free-pages', { owner, label }).then(({ id, seen, order }) => ({ id, owner, label, order, seen }))

// before = 이 페이지의 앞에 놓는다 (null = 맨 끝). 차례의 수는 서버가 짓는다
type Act = { rename: { label: string }; move: { before: string | null }; delete: object; restore: object }
export const changeFreePage = <A extends keyof Act>(of: Pick<MyPage, 'id' | 'seen'>, action: A, body: Act[A]) =>
  postJson<Kept>(`/api/free-pages/${encodeURIComponent(of.id)}/${action}`, { seen: of.seen, ...body })

// 치운 것만. `모든 페이지`를 열 때만 부른다
export const getGonePages = () => getJson<unknown>('/api/free-pages?deleted=1').then((r) => listOf(r).filter((p): p is GonePage => (p as Partial<GonePage>).deleted !== undefined))

// 카드를 저장하는 길 (widgets/persona-home/api/home.ts의 at)
export const cardsAt = (id: string) => `/api/free-pages/${encodeURIComponent(id)}/cards`
