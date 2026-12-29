import { ApiError, getJson } from '@madeleine/foundry/api'
import type { WorkDetail, WorkList, WorksOpen } from '../model/types'

const at = (work: string) => `/api/works/${encodeURIComponent(work)}`
export const getOpen = () => getJson<WorksOpen>('/api/works') // 열려 있는지만. 작품의 이름은 오지 않는다 (docs/security/security-gliam-works.md GW21)
export const getWorks = () => getJson<WorkList>('/api/works?list')
// null = 그런 작품이 없다 (지워졌거나 이름이 바뀌었다)
export const getWork = (work: string): Promise<WorkDetail | null> =>
  getJson<WorkDetail>(at(work)).catch((e: unknown) => {
    if (e instanceof ApiError && e.status === 404) return null
    throw e
  })
export const getWorkDoc = (work: string, key: string) => getJson<{ text: string }>(`${at(work)}/doc/${encodeURIComponent(key)}`).then((d) => d.text)
// at = 받은 파일의 때. 작품의 답에 적힌 때와 다르면 그사이 새 파일이 됐다 (GW22)
export async function getTakeFile(work: string, take: string, signal: AbortSignal): Promise<{ blob: Blob; at: number }> {
  const answer = await fetch(`${at(work)}/file/${encodeURIComponent(take)}`, { signal })
  if (!answer.ok) throw new Error(String(answer.status))
  return { blob: await answer.blob(), at: Number(answer.headers.get('X-File-At')) }
}
