// 번호가 비었나 (docs/spec/spec-public-start.md의 4번째 걸음). 차 있어도 그 프로그램을 건드리지 않는다
import { connect, createServer } from 'node:net'
import { portOf } from '@madeleine/db/user-dir'

// 열어 보기만 하면 모자라다: 다른 프로그램이 모든 주소(0.0.0.0)에 듣고 있으면 127.0.0.1에는 또 열린다 → 먼저 닿아 본다
const answers = (port: number) =>
  new Promise<boolean>((done) => {
    const s = connect({ port, host: '127.0.0.1' })
    const end = (v: boolean) => (s.destroy(), done(v))
    s.setTimeout(1000, () => end(true))
    s.once('connect', () => end(true)).once('error', () => end(false))
  })

export type Taken = 'used' | 'closed' // 다른 프로그램이 쓴다 · 운영체제가 열어 주지 않는다 (Windows가 잡아 둔 번호)
export async function portTaken(port: number): Promise<Taken | null> {
  if (await answers(port)) return 'used'
  return new Promise((done) => {
    const s = createServer()
    s.once('error', (e: NodeJS.ErrnoException) => done(e.code === 'EACCES' ? 'closed' : 'used'))
    s.listen({ port, host: '127.0.0.1', exclusive: true }, () => s.close(() => done(null)))
  })
}

// 바꿔 보라고 권할 번호. 끝에 다다르면 기본 번호의 곁으로
export const otherPort = (web: number): number => portOf(String(web + 10)) ?? 19140

// 그 번호의 화면이 이 앱인가. 다른 프로그램도 꾸밀 수 있는 답이라 안내 글에만 쓴다 (docs/security/security-public-start.md 4절 3)
export async function isOurScreen(port: number, title: string): Promise<boolean> {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(2000), redirect: 'error' })
    return (await r.text()).slice(0, 5000).includes(`<title>${title}</title>`)
  } catch {
    return false
  }
}
