import file from './holidays.json'

// 공휴일 (docs/plan/plan-home-calendar.md 14절): 저장소의 파일 하나에서만 읽는다. 바깥에 묻지 않는다.
// 정부가 낸 해만 있다. 없는 해는 "공휴일이 없다"가 아니라 "아직 없다"고 말하게 years로 가른다
export type Holidays = {
  years: ReadonlySet<string>
  on: ReadonlyMap<string, string> // 날 → 화면의 이름. 한 날에 여럿이면 " · "로 잇는다
  problems: string[]
}

const KINDS = ['substitute', 'election']
// 규정의 이름 → 화면의 이름
const SHOWN: Record<string, string> = { '1월 1일': '새해 첫날', 기독탄신일: '성탄절' }
const shown = (name: string, kind?: string) => {
  const own = SHOWN[name] ?? name
  return kind === 'substitute' ? `대체공휴일 (${own})` : own
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s)

// 틀린 줄이 하나라도 있는 해는 통째로 싣지 않는다 — 빠진 공휴일을 "없다"로 보이지 않게
export function readHolidays(raw: unknown): Holidays {
  const [years, on, problems] = [new Set<string>(), new Map<string, string>(), [] as string[]]
  if (!isObj(raw) || !isObj(raw.years)) return { years, on, problems: ['years: { "해": { "sources": […], "days": […] } } 꼴이어야 한다'] }
  for (const [year, body] of Object.entries(raw.years)) {
    const bad: string[] = []
    const days = isObj(body) && Array.isArray(body.days) ? body.days : []
    if (!/^\d{4}$/.test(year)) bad.push('해는 네 자리 수')
    if (!isObj(body) || !Array.isArray(body.sources) || !body.sources.length || !body.sources.every((s) => typeof s === 'string' && s.trim())) bad.push('sources: 낸 곳과 낸 날이 필요하다')
    if (!days.length) bad.push('days: 공휴일이 하나도 없다')
    const seen = new Set<string>()
    let last = ''
    const found: [string, string][] = []
    for (const [i, d] of days.entries()) {
      const at = `days[${i}]`
      if (!isObj(d) || typeof d.date !== 'string' || !isDay(d.date) || !d.date.startsWith(`${year}-`)) { bad.push(`${at}.date: 그 해의 있는 날이어야 한다 ("${year}-03-01")`); continue }
      if (typeof d.name !== 'string' || !d.name.trim()) { bad.push(`${at}.name: 이름이 필요하다`); continue }
      if (d.kind !== undefined && !KINDS.includes(d.kind as string)) bad.push(`${at}.kind: substitute나 election`)
      if (d.date < last) bad.push(`${at}.date: 날짜 차례로 적는다`)
      const key = `${d.date} ${d.name} ${d.kind ?? ''}`
      if (seen.has(key)) bad.push(`${at}: 같은 줄이 두 번 있다`)
      seen.add(key)
      last = d.date
      found.push([d.date, shown(d.name, d.kind as string | undefined)])
    }
    if (bad.length) { problems.push(...bad.map((b) => `${year} ${b}`)); continue }
    years.add(year)
    for (const [date, name] of found) on.set(date, on.has(date) ? `${on.get(date)} · ${name}` : name)
  }
  return { years, on, problems }
}

export const HOLIDAYS = readHolidays(file)

export const yearOf = (day: string) => day.slice(0, 4)
export const knows = (h: Holidays, day: string) => h.years.has(yearOf(day))
// 오늘 뒤의 공휴일 몇 (오늘 것은 큰 오늘 옆에 있다). until = 여기까지만 안다: 다 채우기 전에 만난 첫 없는 해
export function upcoming(h: Holidays, today: string, max = 3): { days: { date: string; name: string }[]; until?: string } {
  const days: { date: string; name: string }[] = []
  for (let year = Number(yearOf(today)); ; year++) {
    if (!h.years.has(String(year))) return { days, until: String(year) }
    for (const [date, name] of [...h.on].filter(([d]) => d > today && yearOf(d) === String(year)).sort(([a], [b]) => (a < b ? -1 : 1))) {
      days.push({ date, name })
      if (days.length === max) return { days }
    }
  }
}
