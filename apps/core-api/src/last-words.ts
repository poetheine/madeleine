// 끄는 신호를 받으면 묶음이 남긴 한 줄을 찍는다 (docs/security/security-terminal-holder.md TH18). 끄는 것을 붙잡지 않는다: 기다리는 일이 없고, 찍지 못해도 그대로 끝난다
import { writeSync } from 'node:fs'

// closes = 끝내는 일을 맡은 곳이 따로 있다 (내장 DB, db-close.ts). 아니면 같은 신호를 자신에게 다시 보내 이 코드가 없을 때와 똑같이 끝난다
export function lastWords(lines: () => (string | null)[], closes: boolean) {
  let said = false
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
    process.once(signal, () => {
      try {
        const text = said ? '' : lines().filter(Boolean).join('\n')
        said = true
        if (text) writeSync(1, `${text}\n`)
      } catch {
        // 창이 이미 닫혔다
      }
      if (!closes) process.kill(process.pid, signal)
    })
}
