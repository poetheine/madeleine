// pnpm start의 자식 프로세스: 셸 없이 바로 띄우고, 신호로 디버거가 열리지 않게 하고, 실험 기능 경고만 끈다 (docs/security/security-public-start.md ST8).
// 나온 글은 모두 받아 홈 폴더를 ~로 줄여 넘긴다 (ST12)
import { spawn, type ChildProcess } from 'node:child_process'
import { createInterface } from 'node:readline'
import { tilde } from '@madeleine/db/tilde'

// VITE_로 시작하는 것은 화면 묶음에 박힐 수 있어 물려주지 않는다
const envOf = (more: Record<string, string>) => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^VITE_/i.test(k))), ...more })

export function startChild(file: string, args: string[], { env = {}, say }: { env?: Record<string, string>; say: (line: string, bad: boolean) => void }): ChildProcess {
  const child = spawn(process.execPath, ['--disable-sigusr1', '--disable-warning=ExperimentalWarning', file, ...args], { env: envOf(env), stdio: ['ignore', 'pipe', 'pipe', 'ipc'], windowsHide: true })
  for (const [stream, bad] of [[child.stdout!, false], [child.stderr!, true]] as const) createInterface({ input: stream }).on('line', (line) => say(tilde(line), bad))
  return child
}
