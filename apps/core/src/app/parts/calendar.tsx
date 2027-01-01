// 홈의 달력 카드 (이슈 #63, docs/plan/plan-home-calendar.md 14절). 이 묶음이 없는 판에서는 더하기 창에 달력이 없고, 파일에 적힌 달력은 안내 카드로 선다
import { CalendarCard } from '@/widgets/persona-home/ui/CalendarCard'
import type { Part } from '../part'

export default { screens: [], pieces: { homeCards: [{ shape: 'calendar', Card: CalendarCard }] } } satisfies Part
