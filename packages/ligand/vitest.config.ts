import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// 시험 전용 설정. 라이브러리 빌드는 하지 않는다 (앱이 src를 바로 묶음)
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // `?raw`로 읽는 스타일시트가 내용을 돌려주도록 CSS도 처리
    css: true,
  },
})
