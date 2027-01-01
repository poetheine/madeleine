import type { WeekStart } from '@schemas/page-schema'
import { useEffect, useState } from 'react'
import { fromYmd, localYmd } from './rows'

// 한 달의 격자 — 날은 늘 이 PC의 지역 날짜 글(YYYY-MM-DD)로 다룬다 (rows.ts localYmd · fromYmd). 하루를 밀리초로 더하지 않는다
export const DOW = ['일', '월', '화', '수', '목', '금', '토']
export const dow = (d: string) => fromYmd(d).getDay()
export const dayNo = (d: string) => Number(d.slice(8))
export const monthNo = (d: string) => Number(d.slice(5, 7))
export const monthOf = (d: string) => d.slice(0, 7)
export const addDays = (d: string, n: number) => {
  const x = fromYmd(d)
  return localYmd(new Date(x.getFullYear(), x.getMonth(), x.getDate() + n))
}
// 그 달에 없는 날이면 마지막 날 (1월 31일 → 2월 28일)
export const addMonths = (d: string, n: number) => {
  const x = fromYmd(d)
  const last = new Date(x.getFullYear(), x.getMonth() + n + 1, 0).getDate()
  return localYmd(new Date(x.getFullYear(), x.getMonth() + n, Math.min(x.getDate(), last)))
}
export const daysApart = (a: string, b: string) => Math.round((fromYmd(b).getTime() - fromYmd(a).getTime()) / 86_400_000)
export const weekOf = (d: string, start: WeekStart) => {
  const back = start === 'monday' ? (dow(d) + 6) % 7 : dow(d)
  return Array.from({ length: 7 }, (_, i) => addDays(d, i - back))
}
// 그 달이 걸치는 주들 (넷 ~ 여섯)
export const monthWeeks = (d: string, start: WeekStart) => {
  const weeks: string[][] = []
  for (let w = weekOf(`${monthOf(d)}-01`, start); w.some((x) => monthOf(x) === monthOf(d)); w = weekOf(addDays(w[6], 1), start)) weeks.push(w)
  return weeks
}
export const longDate = (d: string) => `${monthNo(d)}월 ${dayNo(d)}일 ${DOW[dow(d)]}요일`

// 격자의 글쇠 (APG 날짜 격자, 8절): 화살표 = 하루 · 한 주, Home · End = 주의 처음 · 끝, PageUp · PageDown = 한 달
export function keyMove(key: string, d: string, start: WeekStart): string | undefined {
  if (key === 'ArrowLeft') return addDays(d, -1)
  if (key === 'ArrowRight') return addDays(d, 1)
  if (key === 'ArrowUp') return addDays(d, -7)
  if (key === 'ArrowDown') return addDays(d, 7)
  if (key === 'Home') return weekOf(d, start)[0]
  if (key === 'End') return weekOf(d, start)[6]
  if (key === 'PageUp') return addMonths(d, -1)
  if (key === 'PageDown') return addMonths(d, 1)
}

// 켜 둔 채 자정을 넘겨도 바뀌는 오늘. useToday와 따로 둔 까닭: 그것이 바뀌면 다른 카드가 자료를 다시 읽는다.
// 길어도 1분마다 본다 — 잠들었다 깬 PC에서는 자정까지 잰 타이머가 늦는다
export function useDay(): string {
  const [day, setDay] = useState(() => localYmd(new Date()))
  useEffect(() => {
    let timer = 0
    const look = () => {
      const now = new Date()
      setDay(localYmd(now))
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime()
      timer = window.setTimeout(look, Math.min(midnight - now.getTime() + 20, 60_000))
    }
    look()
    return () => window.clearTimeout(timer)
  }, [])
  return day
}
