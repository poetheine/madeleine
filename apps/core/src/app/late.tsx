import { Suspense, type ReactNode } from 'react'

// 열 때 따로 읽는 화면을 감싼다
export const late = (screen: ReactNode) => <Suspense fallback={<p className="muted">읽는 중…</p>}>{screen}</Suspense>
