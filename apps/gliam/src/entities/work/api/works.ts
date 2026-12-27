import { getJson } from '@madeleine/foundry/api'
import type { WorkDetail, WorkList } from '../model/types'

const at = (work: string) => `/api/works/${encodeURIComponent(work)}`
export const getWorks = () => getJson<WorkList>('/api/works')
export const getWork = (work: string) => getJson<WorkDetail>(at(work))
export const getWorkDoc = (work: string, key: string) => getJson<{ text: string }>(`${at(work)}/doc/${encodeURIComponent(key)}`).then((d) => d.text)
export async function getTakeFile(work: string, take: string, signal: AbortSignal): Promise<Blob> {
  const answer = await fetch(`${at(work)}/file/${encodeURIComponent(take)}`, { signal })
  if (!answer.ok) throw new Error(String(answer.status))
  return answer.blob()
}
