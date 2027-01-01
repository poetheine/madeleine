import { useEffect, useState } from 'react'
import { countMemos } from '@/entities/memo'
import { getRows } from '@/entities/page-data'
import { getDesk } from '@/entities/session'
import { ApiError } from '@madeleine/foundry/api'

// 지우면 남는 것의 수 (docs/security/security-persona-create.md PC23). 지우기 전 글을 편 때만 저마다의 길에서 센다. 세지 못한 것은 null — 수 없이 "남는다"고 적는다.
// folders의 'none' = 세션 폴더의 길이 없는 판(404) — 남을 것이 없으니 줄을 뺀다 (#269)
export type Left = { memos: number | null; folders: number | 'none' | null; keywords: number | null; links: number | null }
const NONE: Left = { memos: null, folders: null, keywords: null, links: null }

const noRoad = (e: unknown): 'none' => {
  if (e instanceof ApiError && e.status === 404) return 'none'
  throw e
}
// 그 페르소나에만 보이는 줄
const onlyHere = async (table: string, id: string) => (await getRows(table)).filter((r) => Array.isArray(r.lens) && r.lens.length === 1 && r.lens[0] === id).length

export function useLeft(id: string, withFolders: boolean): Left {
  const [left, setLeft] = useState(NONE)
  useEffect(() => {
    const stop = new AbortController()
    setLeft(NONE)
    const count = (key: keyof Left, ask: Promise<Left[keyof Left]>) =>
      void ask.then(
        (n) => !stop.signal.aborted && n !== null && setLeft((l) => ({ ...l, [key]: n })),
        () => undefined,
      )
    count('memos', countMemos(id, stop))
    if (withFolders) count('folders', getDesk().then((d) => d.folders.filter((f) => f.persona === id).length, noRoad))
    count('keywords', onlyHere('portal.keywords', id))
    count('links', onlyHere('portal.links', id))
    return () => stop.abort()
  }, [id, withFolders])
  return left
}
