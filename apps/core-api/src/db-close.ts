// 내장 DB로 켰을 때만 단다 (server.ts). PostgreSQL은 서버가 따로 있어 API가 그냥 꺼져도 된다
import type { Server } from 'node:http'
import { errorLog } from './error-detail.ts'

const ANSWER_MS = 1000 // 하던 요청이 답할 동안. 끝나지 않는 연결(이벤트 흐름)은 기다리지 않는다
const FORCE_MS = 5000 // 그래도 닫히지 않으면 그냥 끝난다 — 저장했다고 답한 것은 이미 파일에 있다

// 한도는 시험이 줄여 준다
export function closeOnSignal(server: Server, close: () => Promise<void>, { answerMs = ANSWER_MS, forceMs = FORCE_MS } = {}) {
  let going = false
  const stop = async () => {
    if (going) return
    going = true
    setTimeout(() => process.exit(1), forceMs).unref()
    await new Promise<void>((done) => {
      server.close(() => done())
      server.closeIdleConnections()
      setTimeout(done, answerMs)
    })
    const code = await close().then(
      () => 0,
      (e) => (console.error(errorLog(e)), 1),
    )
    process.exit(code)
  }
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, () => void stop())
  // DB 오류의 원본에는 쓴 값이 붙는다 — Node가 그대로 찍지 않게. 웹 터미널이 먼저 단 것이 있으면 그것이 같은 일을 한다 (terminal.ts)
  if (process.listenerCount('uncaughtException') === 0)
    process.on('uncaughtException', (e) => {
      console.error(errorLog(e))
      process.exit(1)
    })
}
