// 요청 본문을 JSON으로 읽는다. JSON이 아니면 EditError(400) — core-api의 오류 손잡이(error-detail.ts)가 400 + 까닭 한 줄로 바꾼다.
// core-api의 공통 길과 앱 꾸러미의 API(apps/gliam/api/books.ts)가 함께 쓴다 (이슈 #156 걸음 6에서 core-api common/에서 옮김)
import { EditError } from '@madeleine/db'

export const jsonBody = async (c: { req: { json: () => Promise<unknown> } }) =>
  c.req.json().catch(() => {
    throw new EditError(400, '본문이 JSON이 아니다')
  })
