// 시험이 띄운 프로세스가 시험보다 오래 남지 않게 하는 줄 (이슈 #236). afterAll은 시험 실행기가 강제로 죽으면 돌지 않는다.
// 띄운 프로세스가 이 시험의 소켓에 붙어 있다가 끊기면 스스로 끝난다 — 번호(PID)나 이름으로 찾아 끝내는 것이 없고, 지켜보는 프로세스를 따로 띄우지 않는다.
// 줄은 부모가 아니라 시험에 매인다: 부모만 죽었을 때 자식이 스스로 닫는지 보는 시험을 가리지 않는다
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { afterAll } from 'vitest'

const DIR = realpathSync(mkdtempSync(join(tmpdir(), 'leash-')))
const AT = process.platform === 'win32' ? `\\\\.\\pipe\\${basename(DIR)}` : join(DIR, 's')
const FILE = join(DIR, 'leash.cjs')

// 끊기면 먼저 SIGTERM을 받은 것처럼 (제 자식을 닫을 틈), 듣는 것이 없거나 2초가 지나면 강제로
writeFileSync(
  FILE,
  `if (require('node:worker_threads').isMainThread) {
  const end = () => process.kill(process.pid, 'SIGKILL')
  const line = require('node:net').connect(${JSON.stringify(AT)})
  line.on('error', () => {}).on('close', () => {
    setTimeout(end, 2000)
    if (!process.emit('SIGTERM', 'SIGTERM')) end()
  })
  line.unref()
}
`,
)
createServer((line) => void line.on('error', () => undefined).unref()).listen(AT).unref()

// 실행기만 죽으면 이 시험 프로세스가 홀로 남아 이어 돈다 → 함께 끝낸다. vitest가 process.exit를 막으므로 신호로
process.once('disconnect', () => process.kill(process.pid, 'SIGKILL'))
afterAll(() => rmSync(DIR, { recursive: true, force: true }))

// 우리가 쓴 스크립트에: 맨 앞에 이 한 줄
export const LEASH = `require(${JSON.stringify(FILE)})`
// 제품의 프로그램에: 환경 변수로 (그 자식에게도 간다)
export const LEASH_ENV = { NODE_OPTIONS: `--require ${JSON.stringify(FILE)}` }
