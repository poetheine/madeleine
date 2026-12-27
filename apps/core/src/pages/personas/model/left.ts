import { useEffect, useState } from 'react'
import { countMemos } from '@/entities/memo'
import { getRows } from '@/entities/page-data'
import { getDesk } from '@/entities/session'

// 지우면 남는 것의 수 (docs/security/security-persona-create.md PC23). 지우기 전 글을 편 때만 저마다의 길에서 센다. 세지 못한 것은 null — 수 없이 "남는다"고 적는다
export type Left = { memos: number | null; folders: number | null; keywords: number | null; links: number | null }
const NONE: Left = { memos: null, folders: null, keywords: null, links: null }

// 그 페르소나에만 보이는 줄
const onlyHere = async (table: string, id: string) => (await getRows(table)).filter((r) => Array.isArray(r.lens) && r.lens.length === 1 && r.lens[0] === id).length

export function useLeft(id: string, withFolders: boolean): Left {
  const [left, setLeft] = useState(NONE)
  useEffect(() => {
    const stop = new AbortController()
    setLeft(NONE)
    const count = (key: keyof Left, ask: Promise<number | null>) =>
      void ask.then(
        (n) => !stop.signal.aborted && n !== null && setLeft((l) => ({ ...l, [key]: n })),
        () => undefined,
      )
    count('memos', countMemos(id, stop))
    if (withFolders) count('folders', getDesk().then((d) => d.folders.filter((f) => f.persona === id).length))
    count('keywords', onlyHere('portal.keywords', id))
    count('links', onlyHere('portal.links', id))
    return () => stop.abort()
  }, [id, withFolders])
  return left
}
