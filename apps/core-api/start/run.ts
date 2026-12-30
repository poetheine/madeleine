// pnpm start (docs/spec/spec-public-start.md · 지킬 것: docs/security/security-public-start.md): 자료 폴더 → 번호 → 화면 짓기 → API와 화면 켜기.
// 컴퓨터를 보는 앞부분은 start.cjs. 화면은 이 프로세스가 내주고(vite preview), API는 자식이다. 받은 사람의 판에서만 켠다 — 이 저장소는 pnpm site:*
import '../src/gate/first-port.ts' // 맨 먼저 — 번호를 켤 때 한 번 읽는다 (ST5)
import type { ChildProcess } from 'node:child_process'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { bookPlaces, FROM_TEXT } from '@madeleine/db/book-places'
import { DbStop } from '@madeleine/db/db-stop'
import { setEnv } from '@madeleine/db/env'
import { tilde } from '@madeleine/db/tilde'
import { CONFIG, DOCS_LANGUAGE_BAD, docsLanguageOf, lookUserDir, userDir } from '@madeleine/db/user-dir'
import { PUBLIC } from '@madeleine/db/user-folder'
import { PRODUCT_NAME } from '../../../schemas/product.ts'
import { SITES } from '../src/site.ts'
import { startChild } from './child.ts'
import { greeting } from './greet.ts'
import { isOurScreen, otherPort, portTaken } from './ports-free.ts'
import { SCREEN, whenSwapped } from './screen.ts'
import { docsAddress, docsStep, screenStep } from './steps.ts'

const ROOT = fileURLToPath(new URL('../../..', import.meta.url))
const WEB = join(ROOT, 'apps/core')
const { web, api } = SITES.author
const ADDRESS = `http://127.0.0.1:${web}`
const WAIT_MS = 8000 // API가 스스로 닫는 한도(5초, ../src/db-close.ts)보다 길게

let child: ChildProcess | null = null // 지금 도는 자식: 짓는 것이거나 API
let stopping: Promise<never> | null = null

// 자식에게 닫으라 하고(부모와 끊기면 스스로 닫는다) 끝난 것을 본 뒤 끝낸다. 거듭 불러도 한 번이다
function leave(code: number): Promise<never> {
  return (stopping ??= (async () => {
    await whenSwapped() // 화면을 갈아 끼우는 중이면 그것이 끝난 뒤에
    const c = child
    if (c && c.exitCode === null && c.signalCode === null) {
      const closed = new Promise<boolean>((done) => {
        c.once('exit', () => done(true)) // close가 아니라: 우리가 IPC를 끊으면 close는 오지 않는다
        setTimeout(() => done(false), WAIT_MS).unref()
      })
      if (c.connected) c.disconnect()
      if (!(await closed)) c.kill('SIGKILL')
      else if (c.exitCode === 1 && code === 0) console.log('다 닫기 전에 끝냈다. 저장했다고 보인 것은 남아 있다')
    }
    process.exit(code)
  })())
}

async function checkPorts(dir: string) {
  for (const [port, what] of [[web, '화면'], [api, 'API']] as const) {
    const taken = await portTaken(port)
    if (!taken) continue
    if (taken === 'used' && (await isOurScreen(web, PRODUCT_NAME))) throw new DbStop(`이미 켜져 있다 → ${ADDRESS}`)
    const why = taken === 'used' ? `번호 ${port}(${what})를 다른 프로그램이 쓰고 있다 → 그 프로그램을 끄고 다시 켠다.` : `번호 ${port}(${what})를 운영체제가 열어 주지 않는다.`
    throw new DbStop(`${why}\n번호를 바꾸려면 ${join(dir, CONFIG)}에 { "port": ${otherPort(web)} }을 적는다. 바꾸면 브라우저에 저장된 것(쓰던 메모 등)은 따라오지 않는다`)
  }
}

// 켜졌다는 말을 받으면 끝난다. 그 말에 한 번 주소의 값이 실려 온다(IPC — 인자 · 환경 변수 · 기록에 싣지 않는다, KEY10). 그 앞에 꺼지면 까닭은 자식이 이미 말했다
function startApi(): Promise<string | undefined> {
  let said = false
  child = startChild(join(ROOT, 'apps/core-api/src/server.ts'), ['--by-start'], {
    say(line, bad) {
      said ||= bad
      ;(bad ? console.error : console.log)(line)
    },
  })
  return new Promise((done) => {
    child!.on('message', (m: unknown) => {
      const ready = m as { t?: unknown; open?: unknown; login?: unknown } | null
      if (ready?.t === 'ready') done(typeof ready.open === 'string' && /^[A-Za-z0-9_-]{43}$/.test(ready.open) ? ready.open : ready.login === true ? '' : undefined) // '' = 비밀번호를 정해 두어 한 번 주소가 없다
    })
    child!.on('error', () => undefined) // 뒤이어 close가 온다
    child!.on('close', (code, signal) => {
      if (stopping) return
      if (!said) console.error(`API가 꺼졌다 (${code ?? signal})`)
      void leave(1)
    })
  })
}

async function startWeb() {
  const before = { term: process.listeners('SIGTERM'), end: process.stdin.listeners('end') }
  const { preview } = (await import(pathToFileURL(createRequire(join(WEB, 'package.json')).resolve('vite')).href)) as { preview: (config: object) => Promise<unknown> }
  await preview({ root: WEB, configFile: join(WEB, 'vite.config.ts'), mode: 'production', logLevel: 'error', build: { outDir: SCREEN } })
  // vite가 다는 끝내기는 API를 기다리지 않는다 → 떼고 leave 하나만 둔다
  for (const l of process.listeners('SIGTERM')) if (!before.term.includes(l)) process.off('SIGTERM', l)
  for (const l of process.stdin.listeners('end')) if (!before.end.includes(l)) process.stdin.off('end', l as () => void)
}

async function main() {
  if (!PUBLIC) throw new DbStop('받은 사람의 판에서 쓰는 명령이다. 이 저장소는 pnpm site:build · site:start · site:api로 켠다')
  const dir = userDir()
  const fresh = lookUserDir(dir) !== 'ours' // 처음 켠다. 남의 폴더면 여기서 멈춘다. 만드는 것은 API가 (claimUserDir)
  await checkPorts(dir)

  setEnv(process.env, 'SITE', 'author')
  setEnv(process.env, 'PORT', String(web)) // 짓기 · 화면 · API가 같은 값을 받는다
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(s, () => void leave(0))

  console.log(`${PRODUCT_NAME} 켜기`)
  const docsLanguage = docsLanguageOf(dir) // 문서의 시작 언어 (#204). 틀린 값은 한 줄 알리고 쓰지 않는다
  if (docsLanguage.bad) console.log(`  ${DOCS_LANGUAGE_BAD}`)
  const say = (line: string) => console.log(line)
  await screenStep({ port: web, say, onChild: (c) => void (child = c), stopping: () => stopping !== null })
  if (stopping) return stopping
  await docsStep({ say, stopping: () => stopping !== null }) // 화면 다음 차례. 못 지어도 앱은 켠다
  if (stopping) return stopping
  const openKey = await startApi()
  await startWeb()
  const { given, from } = bookPlaces()
  if (stopping) return stopping
  const bold = process.stdout.isTTY === true && !process.env.NO_COLOR
  const docs = await docsAddress(ADDRESS)
  console.log(greeting({ name: PRODUCT_NAME, address: ADDRESS, ...(openKey && { open: `${ADDRESS}/#k=${openKey}` }), login: openKey === '', docs, docsLanguage: docsLanguage.lang, data: tilde(dir), writing: given && from ? `${tilde(given)} (${FROM_TEXT[from]})` : undefined, guide: fresh || process.argv.includes('--guide'), bold }))
}

main().catch((e: Error) => {
  if (!stopping) console.error(e instanceof DbStop ? e.message : tilde(`켜지 못했다: ${e.message}`))
  return leave(1)
})
