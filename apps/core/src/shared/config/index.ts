// 화면 전체에서 쓰는 고정값

import { PRODUCT_NAME } from '@schemas/product'
import { DOCS_PORT, SITES, type Site } from '../../../../core-api/src/site'

export { PRODUCT_NAME } // 제품의 이름 (schemas/product.ts)

// 사이트 둘 가운데 지금 것 (docs/spec/spec-two-sites.md). vite.config.ts의 define이 넣는다 — 시험(vitest)에는 없어 개발 사이트
declare const __MADELEINE_SITE__: Site['id'] | undefined
export const SITE: Site = SITES[typeof __MADELEINE_SITE__ === 'undefined' ? 'team' : __MADELEINE_SITE__]
export { DOCS_PORT }

// 페르소나 · 작업 공간 정의는 app/personas로 옮겼다 (docs/design/design-persona-switch.md)
