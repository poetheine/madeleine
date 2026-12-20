import { getJson } from '@madeleine/foundry/api'
import type { DashboardAnswer } from '../model/types'

export const getDashboard = (bookId: string) => getJson<DashboardAnswer>(`/api/books/${encodeURIComponent(bookId)}/dashboard`)
