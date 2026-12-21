// pnpm build:screens · pnpm build:docs: 켜지 않고 화면이나 문서만 짓는다. pnpm start와 같은 함수 · 같은 지문이라, 여기서 지은 것은 다음 켜기가 건너뛴다.
// 컴퓨터를 보는 앞부분은 start.cjs
import '../src/gate/first-port.ts' // 맨 먼저 — 화면의 지문에 번호가 든다
import type { ChildProcess } from 'node:child_process'
import { DbStop } from '@madeleine/db/db-stop'
import { setEnv } from '@madeleine/db/env'
import { tilde } from '@madeleine/db/tilde'
import { PUBLIC } from '@madeleine/db/user-folder'
import { PRODUCT_NAME } from '../../../schemas/product.ts'
import { SITES } from '../src/site.ts'
import { isOurScreen } from './ports-free.ts'
import { docsStep, hasDocs, screenStep } from './steps.ts'

const { web } = SITES.author
let child: ChildProcess | null = null
let stopping = false
const say = (line: string) => console.log(line)

// 끊으면 짓는 자식도 끝낸다. 자식 끝내기(문서 쪽은 짓는 함수가 같은 신호를 듣는다)가 먼저 돌게 한 박자 뒤에 끝낸다
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
  process.on(s, () => {
    stopping = true
    child?.kill('SIGKILL')
    setTimeout(() => process.exit(130), 0)
  })

async function screens() {
  // 켜 둔 화면 서버는 켤 때의 파일 목록으로 내준다 — 켠 채 갈아 끼우면 빈 화면이 된다
  if (await isOurScreen(web, PRODUCT_NAME)) throw new DbStop(`켜져 있는 동안에는 화면을 짓지 않는다 → Ctrl+C로 끈 뒤 다시 친다 (pnpm start도 짓는다)`)
  console.log(`${PRODUCT_NAME} 화면 짓기`)
  await screenStep({ port: web, say, onChild: (c) => void (child = c), stopping: () => stopping })
}

async function docs() {
  if (!hasDocs()) throw new DbStop('이 판에는 문서를 짓는 프로그램이나 docs 폴더가 없다')
  console.log(`${PRODUCT_NAME} 문서 짓기`)
  const r = await docsStep({ say, stopping: () => stopping })
  if (r === 'failed') process.exitCode = 1
  else if (r === 'built') say('  켜 둔 앱이 있으면 문서를 새로 고치면 보인다')
}

async function main() {
  if (!PUBLIC) throw new DbStop('받은 사람의 판에서 쓰는 명령이다. 이 저장소는 pnpm site:build · site:docs로 짓는다')
  setEnv(process.env, 'SITE', 'author')
  setEnv(process.env, 'PORT', String(web)) // pnpm start와 같은 값 — 화면의 지문과 짓는 자식이 같은 번호를 본다
  const job = process.argv[2]
  if (job === 'build') await screens()
  else if (job === 'docs') await docs()
  else throw new DbStop('쓰는 법: pnpm build:screens (화면만) · pnpm build:docs (문서만)')
}

main().then(
  () => process.exit(),
  (e: Error) => {
    if (!stopping) console.error(e instanceof DbStop ? e.message : tilde(`짓지 못했다: ${e.message}`))
    process.exit(1)
  },
)
