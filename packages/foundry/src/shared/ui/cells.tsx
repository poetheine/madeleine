import { LigandAdapterProvider, useLigandAdapter, type FieldType, type LigandAdapter } from '@madeleine/ligand'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

// 폼의 고치는 칸을 늦게 받는 길 (docs/security/security-ui-vaadin.md VA11 · VA16 · VA18, 이슈 #142 걸음 5). 폼은 모두 이것으로 받는다:
// 쓸 칸을 다 받은 뒤에 고치기로 바꾸고, 못 받으면 보기에 머물며 NO_CELLS로 알린다. 무엇으로 그리는지는 app/ui-libraries.ts만 안다
export type LoadCells = (types: FieldType[]) => Promise<LigandAdapter>

const LoadContext = createContext<LoadCells>(() => Promise.reject(new Error('CellsProvider가 없다')))
export const CellsProvider = LoadContext.Provider
export const useLoadCells = () => useContext(LoadContext)

export const NO_CELLS = '고치는 칸을 받지 못했다. 화면을 새로 고친 뒤 다시 누른다'

// 고치기로 바로 열리는 폼: 열리면서 받는다. cells가 null인 동안은 보기로 그린다. want = false면 받지 않는다 (목업 표시 중)
export function useCells(types: FieldType[], want = true) {
  const load = useLoadCells()
  const [cells, setCells] = useState<LigandAdapter | null>(null)
  const [failed, setFailed] = useState(false)
  const key = [...new Set(types)].sort().join()
  useEffect(() => {
    if (!want) return
    let alive = true
    load(key.split(',') as FieldType[]).then(
      (got) => alive && setCells(got),
      () => alive && setFailed(true),
    )
    return () => {
      alive = false
    }
  }, [load, key, want])
  return { cells, failed }
}

// 받은 칸으로 그린다. 아직이면 앱의 기본 (보기에는 칸이 쓰이지 않는다)
export function Cells({ cells, children }: { cells: LigandAdapter | null; children: ReactNode }) {
  const base = useLigandAdapter()
  return <LigandAdapterProvider adapter={cells ?? base}>{children}</LigandAdapterProvider>
}
