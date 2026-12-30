// db:migrate · db:backup의 끝에 찍는 줄 (이슈 #211). 시각은 이 컴퓨터의 시간대로, 초까지. 접속 정보는 받지도 찍지도 않는다
export type Entry = { tag: string; when: number }

export function timeText(at: Date, zone = Intl.DateTimeFormat().resolvedOptions().timeZone): string {
  return `${at.toLocaleString('sv-SE', { timeZone: zone })} (${zone})`
}

// before · after = DB에 적힌 마지막 마이그레이션의 때 (아직 하나도 없으면 0). null = 읽지 못했다.
// 새것을 가르는 규칙은 drizzle과 같다: 마지막에 돌린 것의 때보다 뒤의 것
export function migrateDone(entries: readonly Entry[], before: number | null, after: number | null, time: string): string {
  if (before === null || after === null) return `마이그레이션을 마쳤다: ${time} · 무엇을 적용했는지는 읽지 못했다`
  const fresh = entries.filter((e) => e.when > before && e.when <= after).map((e) => e.tag)
  if (fresh.length) return `마이그레이션을 마쳤다: ${time} · 새로 적용한 것 ${fresh.length}개: ${fresh.join(' · ')}`
  const latest = entries.filter((e) => e.when <= after).at(-1)?.tag ?? '없음'
  return `새로 적용할 것이 없다: ${time} · 지금 최신: ${latest}`
}
