import { useEffect, useState } from 'react'

// "n분 전" · 낡음이 켜 둔 화면에서 멈추지 않게. 자료를 다시 읽지는 않는다
export function useNow(): number {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  return now
}
