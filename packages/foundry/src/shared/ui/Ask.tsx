import { useEffect, useRef } from 'react'
import { Button } from './Button'
import type { Asked } from './leave'
import './ask.css'

// 묻는 줄. 옆 칸이 없는 화면(글)도 이것을 쓴다 — 글 · 단추 · 첫 초점이 어디서나 같게
export function Ask({ asked, onStay }: { asked: Asked; onStay: () => void }) {
  const stay = useRef<HTMLElement>(null)
  // 물음이 뜰 때마다 보이는 데로. 글로벌 검색처럼 닫히면서 초점을 돌려주는 것보다 뒤에
  useEffect(() => {
    const timer = window.setTimeout(() => stay.current?.focus())
    return () => window.clearTimeout(timer)
  }, [])
  return (
    <p className="kb-ask" role="alert">
      고치던 것이 있다.{' '}
      <Button ref={stay} label="계속 고치기" size="sm" onClick={onStay} /> <Button label={asked.label} size="sm" onClick={asked.go} />
    </p>
  )
}
