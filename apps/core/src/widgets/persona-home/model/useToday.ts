import { useEffect, useState } from 'react'
import { localYmd } from './rows'

// 오늘 (이 PC의 지역 날짜). 자동 새로고침은 하지 않는다 — 켜 둔 채 자정을 넘기면 화면으로 돌아올 때 날짜가 바뀌었는지만 본다
export function useToday(): string {
  const [today, setToday] = useState(() => localYmd(new Date()))
  useEffect(() => {
    const look = () => {
      if (document.visibilityState === 'visible') setToday(localYmd(new Date())) // 같은 날이면 값이 같아 다시 그리지 않음
    }
    window.addEventListener('focus', look)
    document.addEventListener('visibilitychange', look)
    return () => {
      window.removeEventListener('focus', look)
      document.removeEventListener('visibilitychange', look)
    }
  }, [])
  return today
}
