import type { ReactNode } from 'react'

// 화면 지도의 자리: 파일 자리로 찾는다 — 폴더가 없는 판에서는 null이고, 묶음 map(parts/map.tsx)도 없다.
// App.tsx에 바로 적지 않는 까닭: 바로 읽는 glob은 그 파일의 맨 앞 import가 되어, 셸 · 화면 · 위젯 차례인 CSS가 뒤바뀐다
export const [pageMap = null] = Object.values(import.meta.glob<ReactNode>('./page-map/index.tsx', { eager: true, import: 'default' }))
