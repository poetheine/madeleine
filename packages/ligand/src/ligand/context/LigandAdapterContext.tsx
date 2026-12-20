import { createContext, useContext } from 'react'
import type { ReactNode } from 'react'
import type { LigandAdapter } from '../types'

// Replaces the Vue version's direct import of the app's `@/adapters` switch point:
// the app picks the adapter once and hands it to this provider at the root.
const LigandAdapterContext = createContext<LigandAdapter | null>(null)

export function LigandAdapterProvider({ adapter, children }: { adapter: LigandAdapter; children: ReactNode }) {
  const { Provider } = adapter
  return (
    <LigandAdapterContext.Provider value={adapter}>
      {Provider ? <Provider>{children}</Provider> : children}
    </LigandAdapterContext.Provider>
  )
}

export function useLigandAdapter(): LigandAdapter {
  const adapter = useContext(LigandAdapterContext)
  if (!adapter) {
    throw new Error('useLigandAdapter: no adapter. Wrap the app in <LigandAdapterProvider adapter={...}>.')
  }
  return adapter
}
