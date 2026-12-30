import { getJson } from '@madeleine/foundry/api'
import type { HomeView } from '@schemas/home-cards'
import type { PageSchema } from '@schemas/page-schema'

// 페이지 하나의 카드. owner = 주소의 페르소나 — 정의의 주인과 다르면 서버도 없는 페이지라고 답한다 (docs/security/security-free-pages.md FP6 · FP8)
export const getFreePage = (id: string, owner: string) =>
  getJson<{ home: HomeView; pages: PageSchema[]; borrowed: PageSchema[] }>(`/api/free-pages/${encodeURIComponent(id)}?owner=${encodeURIComponent(owner)}`)
