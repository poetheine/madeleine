import type { DatePickerDate, DatePickerI18n } from '@vaadin/react-components/DatePicker.js'

// 한국어 날짜. Vaadin은 번역을 갖고 있지 않아 우리가 준다
const pad = (n: number, length = 2) => String(n).padStart(length, '0')

// '2026-12-17' · '2026.12.17' · '2026. 12. 17.' · '2026년 12월 17일' · '20261217'을 읽는다. 해가 없으면('12-17') 올해
export function parseDate(text: string): DatePickerDate | undefined {
  const plain = text.trim()
  const solid = plain.match(/^(\d{4})(\d{2})(\d{2})$/)
  const parts = (solid ? solid.slice(1) : (plain.match(/\d+/g) ?? [])).map(Number)
  if (parts.length === 2) parts.unshift(new Date().getFullYear())
  if (parts.length !== 3) return undefined
  const [year, month, day] = parts
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return undefined // 없는 날 (2월 30일)
  return { year, month: month - 1, day }
}

export const DATE_KO: DatePickerI18n = {
  monthNames: Array.from({ length: 12 }, (_, i) => `${i + 1}월`),
  weekdays: ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'],
  weekdaysShort: ['일', '월', '화', '수', '목', '금', '토'],
  firstDayOfWeek: 0,
  today: '오늘',
  cancel: '취소',
  dialogAccessibleName: '날짜 고르기',
  formatTitle: (monthName, year) => `${year}년 ${monthName}`,
  formatDate: ({ year, month, day }) => `${pad(year, 4)}-${pad(month + 1)}-${pad(day)}`,
  parseDate,
}
