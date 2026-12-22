import './key-boot' // 맨 먼저 — 한 번 주소를 다른 요청보다 먼저 읽고 지운다 (docs/security/security-local-key.md KEY5)
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import '@madeleine/ligand/tokens.css'
// 셸 CSS (@madeleine/shell, docs/plan/plan-shell-package.md 6-2 · 이슈 #100): 토큰 → 셸 칸 → 전역 기본 · 조각 → ligand 잇기 → 앱 스타일.
// shell.css가 base.css보다 앞인 까닭: 옛 styles.css 한 벌의 규칙 차례를 그대로 지키려고 (base.css 머리)
import '@madeleine/shell/tokens.css'
import '@madeleine/shell/shell.css'
import '@madeleine/shell/base.css'
import '@madeleine/shell/ligand.css'
import './styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
