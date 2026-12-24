import { getJson } from '@madeleine/foundry/api'
import type { DashboardAnswer } from '../model/types'

/** 뒤에 더한 칸(choices)이 답에 없으면 "없음"으로 본다 — 화면만 새것이고 API는 아직 다시 켜지 않은 동안에도 책별 메인이 서게 */
export async function getDashboard(bookId: string): Promise<DashboardAnswer> {
  const answer = await getJson<DashboardAnswer>(`/api/books/${encodeURIComponent(bookId)}/dashboard`)
  return answer.state === 'ok' ? { ...answer, dashboard: { ...answer.dashboard, choices: answer.dashboard.choices ?? { state: 'none' } } } : answer
}
