// "3일 전에 고침". 날은 보는 이의 시간대의 달력으로 센다
const dayOf = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000

export function editedText(editedAt: string, now: number): string {
  const at = new Date(editedAt)
  if (Number.isNaN(at.getTime())) return ''
  const min = Math.floor((now - at.getTime()) / 60_000)
  if (min < 1) return '방금 고침'
  const days = dayOf(new Date(now)) - dayOf(at)
  if (min < 60) return `${min}분 전에 고침`
  if (days <= 0) return `${Math.floor(min / 60)}시간 전에 고침`
  return days === 1 ? '어제 고침' : `${days.toLocaleString()}일 전에 고침`
}
