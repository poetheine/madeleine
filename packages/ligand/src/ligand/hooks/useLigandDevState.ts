import { useSyncExternalStore } from 'react'

const COOKIE_KEY = 'lig-dev-show-data'

function getCookie(key: string): boolean {
  return document.cookie
    .split('; ')
    .find(row => row.startsWith(`${key}=`))
    ?.split('=')[1] === 'true'
}

function setCookie(key: string, value: boolean) {
  document.cookie = `${key}=${value}; path=/; max-age=${60 * 60 * 24 * 30}`
}

// Module-scope singleton state (replaces the Vue version's module-scope `ref`).
// Guarded so importing this module without a DOM (SSR) does not throw.
let showDevData = typeof document === 'undefined' ? false : getCookie(COOKIE_KEY)
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useLigandDevState() {
  const value = useSyncExternalStore(subscribe, () => showDevData, () => false)

  function toggleShowDevData(val: boolean) {
    showDevData = val
    setCookie(COOKIE_KEY, val)
    listeners.forEach(l => l())
  }

  return { showDevData: value, toggleShowDevData }
}
