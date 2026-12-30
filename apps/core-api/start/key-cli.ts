// 열쇠를 다루는 명령 셋 (docs/security/security-local-key.md 정할 것 5 · 6, KEY10 · KEY13 · KEY14). 앱이 켜져 있든 꺼져 있든 같은 열쇠 파일을 고친다 — 켜 둔 API는 파일이 바뀐 것을 보고 다음 요청부터 따른다.
//   open                       새 한 번 주소를 한 줄 찍는다 (10분 · 한 번)
//   key --reset                모든 브라우저 · 에이전트 · 재생기 열쇠를 무르고 로그인 비밀번호를 지운다. 에이전트 · 재생기는 새 값으로 바뀐다
//   api <방법> <길> [본문|-]   에이전트 열쇠로 이 컴퓨터의 API(127.0.0.1:<설정의 번호>)를 부른다. 열쇠 값은 어디에도 찍지 않는다
// 받은 사람의 판: pnpm open · pnpm key --reset · pnpm api … (start.cjs가 넘긴다). 이 저장소: 첫 낱말로 사이트를 고른다 (--author · --team, package.json의 site:* · api:*)
import '../src/gate/first-port.ts' // 맨 먼저 — 번호를 설정에서 읽는다
import { existsSync } from 'node:fs'
import { request } from 'node:http'
import { DbStop } from '@madeleine/db/db-stop'
import { readEnv } from '@madeleine/db/env'
import { PUBLIC } from '@madeleine/db/user-folder'
import { callPathOk } from '../src/gate/key.ts'
import { addOnce, agentFile, keysDirOf, keyStore, readSecret, resetAll, type SiteId } from '../src/gate/key-store.ts'
import { sayOpenOf, SITES } from '../src/site.ts'

const METHODS = ['GET', 'HEAD', 'POST', 'PATCH', 'PUT', 'DELETE']

export const USAGE = PUBLIC
  ? '쓰는 법: pnpm open · pnpm key --reset · pnpm api <방법> <길> [본문 JSON | -]'
  : '쓰는 법: node apps/core-api/start/key-cli.ts --author|--team open | key --reset | api <방법> <길> [본문 JSON | -]'

// 웹 터미널은 받은 사람의 판에 아직 없다 (docs/spec/spec-message-input.md 6-5절 P2)
export const terminals = (site: SiteId) => `\n  열려 있던 터미널도 10여 초 안에 모두 끝난다. 앱을 꺼 두었어도 같다. 대화는 남아 있어 ${sayOpenOf(site) ? '세션 이력에서 다시 이어 열 수 있다' : '터미널에서 claude --resume으로 잇는다'}`

// 사이트를 꺼도 도는 세션 (#219, docs/security/security-terminal-holder.md TH15): 0을 확인한 뒤에만 끝났다고 말한다. 답 = 끝내는 번호.
// 받은 사람의 판에는 이 파일들이 없다 → 있을 때만 부른다
const holders = new URL('../src/terminal-holders.ts', import.meta.url)
const holderPlace = new URL('../src/terminal-holder-place.ts', import.meta.url)
type EndRemade = (top: string, site: string, mark: string, waiting: (n: number) => void, ms?: number) => Promise<{ all: number; left: number }>
async function holderTop(site: SiteId): Promise<string | null> {
  if (PUBLIC || !existsSync(holderPlace)) return null
  const { holderTopOf } = (await import(holderPlace.href)) as { holderTopOf: (site: string, raw: string | undefined) => string | null }
  return holderTopOf(site, readEnv(process.env, 'TERMINAL_DIR'))
}
export async function endSessions(top: string | null, site: SiteId, mark: string, say: (text: string) => void = console.log, ms?: number): Promise<number> {
  if (top === null || !existsSync(holders)) return 0
  const { endRemade } = (await import(holders.href)) as { endRemade: EndRemade }
  const { all, left } = await endRemade(top, site, mark, (n) => say(`  사이트를 꺼도 도는 세션 ${n}개가 끝나기를 기다린다. 15초쯤 걸린다`), ms)
  if (left) say(`  세션 ${left}개가 끝난 것을 확인하지 못했다. 열쇠는 이미 물러 그 세션에 다시 붙을 수는 없다 → 이 명령을 한 번 더 친다. 그래도 남으면 활성 상태 보기에서 madeleine-terminal을 끝낸다`)
  else say(`${all ? `  세션 ${all}개가 모두 끝난 것을 확인했다` : '  사이트를 꺼도 도는 세션은 없다'}${terminals(site)}`)
  return left ? 1 : 0
}

const BODY_MAX = 1024 * 1024
async function stdinText(): Promise<string> {
  let text = ''
  for await (const chunk of process.stdin) {
    text += String(chunk)
    if (text.length > BODY_MAX) throw new DbStop('본문이 너무 길다 (1MB까지)')
  }
  return text
}

// 에이전트 열쇠로 한 번 부른다. 돌려주는 것: 끝내는 번호
async function callApi(site: SiteId, method: string, path: string, bodyArg: string | undefined): Promise<number> {
  if (!METHODS.includes(method)) throw new DbStop(`방법은 ${METHODS.join(' · ')} 가운데 하나다`)
  if (!callPathOk(path)) throw new DbStop('길은 /api/로 시작하는 이 앱의 길만 받는다 (다른 주소 · 번호로 보내지 않는다)')
  const key = readSecret(agentFile(keysDirOf(site), site))
  if (!key) throw new DbStop('에이전트 열쇠가 없다 → 앱을 한 번 켜면 생긴다')
  const body = bodyArg === '-' ? await stdinText() : bodyArg
  if (body !== undefined) {
    try {
      JSON.parse(body)
    } catch {
      throw new DbStop('본문은 JSON 하나다')
    }
  }
  const port = SITES[site].api
  return new Promise((done, fail) => {
    const req = request(
      { host: '127.0.0.1', port, path, method, headers: { host: `127.0.0.1:${port}`, authorization: `Bearer ${key}`, accept: 'application/json', ...(body !== undefined && { 'content-type': 'application/json' }) } },
      (res) => {
        const parts: Buffer[] = []
        res.on('data', (d: Buffer) => parts.push(d))
        res.on('end', () => {
          const text = Buffer.concat(parts).toString('utf8')
          const status = res.statusCode ?? 0
          if (status === 401) {
            console.error('401 — 열쇠가 맞지 않는다. 앱을 다시 켜지 않았는데 이러면 열쇠를 바꾼 것이다 (pnpm key --reset 뒤에는 이 명령이 새 열쇠를 읽는다)')
            return done(1)
          }
          if (text) process.stdout.write(text.endsWith('\n') ? text : `${text}\n`)
          if (status >= 400) console.error(`${status}`)
          done(status >= 400 ? 1 : 0)
        })
      },
    )
    req.on('error', (e: NodeJS.ErrnoException) => (e.code === 'ECONNREFUSED' ? fail(new DbStop(`앱이 꺼져 있다 (127.0.0.1:${port})`)) : fail(new DbStop(`부르지 못했다 (${e.code ?? '까닭 모름'})`))))
    req.end(body)
  })
}

export async function main(argv: string[]): Promise<number> {
  let args = argv
  let site: SiteId = 'author'
  if (!PUBLIC) {
    const pick = args[0]
    if (pick !== '--author' && pick !== '--team') throw new DbStop(USAGE)
    site = pick === '--author' ? 'author' : 'team'
    args = args.slice(1)
  }
  const [cmd, ...rest] = args
  const store = () => keyStore(keysDirOf(site), site)
  if (cmd === 'open' && rest.length === 0) {
    const value = addOnce(store(), Date.now())
    console.log(`새 브라우저  http://127.0.0.1:${SITES[site].web}/#k=${value}\n  10분 안에 한 번. 이 주소를 연 브라우저는 다음부터 #k= 없이 열린다`)
    return 0
  }
  if (cmd === 'key' && rest.length === 1 && rest[0] === '--reset') {
    // 자리를 잘못 적었으면 열쇠를 무르기 전에 멈춘다
    const top = await holderTop(site)
    const r = resetAll(store())
    console.log(`열쇠를 모두 물렀다: 브라우저 ${r.seats}곳${r.agent ? ' · 에이전트 열쇠는 새 값으로' : ''}${r.voice ? ' · 재생기 열쇠는 새 값으로' : ''}${r.login ? ' · 비밀번호도 지웠다' : ''}. 켜 둔 앱은 바로 옛 열쇠를 받지 않는다${PUBLIC || top !== null ? '' : terminals(site)}`)
    return endSessions(top, site, store().book().epoch)
  }
  if (cmd === 'api' && (rest.length === 2 || rest.length === 3)) {
    if (!PUBLIC && site === 'author') throw new DbStop('쓰는 사이트에는 에이전트 열쇠가 없다')
    return callApi(site, rest[0].toUpperCase(), rest[1], rest[2])
  }
  throw new DbStop(USAGE)
}

if (import.meta.main) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (e: Error) => {
      console.error(e instanceof DbStop ? e.message : `멈췄다: ${e.message}`)
      process.exit(1)
    },
  )
}
