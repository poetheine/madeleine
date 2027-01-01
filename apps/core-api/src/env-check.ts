// API가 읽는 환경 변수의 이름 검사 (이름은 @madeleine/db/env의 앞머리를 뺀 것). 켤 때 한 번 본다: 새 이름과 옛 이름이 부딪히면 뜨지 않고, 옛 이름으로 읽었으면 한 줄.
// 요청 때 읽는 것도 여기서 먼저 걸린다. 이름은 공통의 것 + 실은 묶음의 선언(@madeleine/gate의 Part). 실제로 읽는 곳과 같은지는 apps/core/test/rename-env.test.ts가 본다
import { oldEnvNotice, type Env } from '@madeleine/db/env'
import type { Part } from '@madeleine/gate'
import type { Site } from './site.ts'

export const COMMON_ENV = ['SITE', 'DATA_DIR', 'PORT', 'DB', 'DB_DIR', 'DB_WRITE', 'HOME_DIR', 'CARD_IMAGES_DIR', 'KEYS_DIR'] as const

// teamEnv는 쓰는 사이트에서 보지 않는다 — 부딪혀도 멈추지 않고 알리지도 않는다 (relay/config.ts · n8n/config.ts 머리)
export function envNoticeOf(site: Site, env: Env, parts: Iterable<Pick<Part, 'env' | 'teamEnv'>>): string | null {
  const list = [...parts]
  return oldEnvNotice(env, [...COMMON_ENV, ...list.flatMap((p) => p.env), ...(site.id === 'author' ? [] : list.flatMap((p) => p.teamEnv ?? []))])
}
