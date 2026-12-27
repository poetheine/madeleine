// pnpm restore — 내장 DB를 백업에서 되돌린다. 백업을 때와 함께 보이고 번호로 하나를 고르게 한다 (경로는 받지 않는다).
//   pnpm restore          pnpm start의 자료 (db)
//   pnpm restore --dev    개발 사이트의 자료 (db-dev. MADELEINE_DB_DIR를 주었으면 그 자리 끝에 -dev)
//   끝에 번호를 붙이면 묻지 않고 그것으로 되돌린다
import { createInterface } from 'node:readline/promises'
import { DbStop } from '../src/db-stop.ts'
import { dbPlaceOf } from '../src/open.ts'
import { lockDir } from '../src/dir-lock.ts'
import { keptNote, settle } from '../src/embedded.ts'
import { backupsOf, restoreBackup } from '../src/restore.ts'
import { tilde } from '../src/tilde.ts'
import { claimUserDir, lookUserDir, userDir } from '../src/user-dir.ts'
import { PUBLIC } from '../src/user-folder.ts'

const pad = (n: number) => String(n).padStart(2, '0')
const when = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`

async function ask(text: string): Promise<string> {
  if (!process.stdin.isTTY) throw new DbStop('번호를 물을 수 없는 자리다 → 명령 끝에 번호를 붙인다 (pnpm restore 1)')
  const line = createInterface({ input: process.stdin, output: process.stdout })
  try {
    return (await line.question(text)).trim()
  } catch {
    return '' // Ctrl+C · Ctrl+D
  } finally {
    line.close()
  }
}

async function main(args: string[]) {
  const dev = args[0] === '--dev'
  const rest = args.slice(dev ? 1 : 0)
  if (rest.length > 1 || rest.some((a) => !/^\d{1,3}$/.test(a))) throw new DbStop('쓰는 법: pnpm restore [--dev] [번호]')
  const place = dbPlaceOf(process.env, dev ? 'team' : 'author')
  if (place.kind !== 'embedded') throw new DbStop('내장 DB를 쓸 때만 되돌린다')
  if (PUBLIC) lookUserDir(userDir()) // 더 새 버전의 폴더면 백업을 찾기 전에 멈춘다
  const list = backupsOf(place.dir)
  const kept = keptNote(place.dir) // 앞의 되돌리기가 이름을 바꾸는 사이에 끊겼다
  if (kept) console.log(tilde(`지금 자료가 제자리에 없다. 앞의 되돌리기가 끊겼으면 되돌리지 않고 되살릴 수 있다:\n${kept}`))
  if (!list.length && PUBLIC && lookUserDir(userDir()) === 'none') throw new DbStop(`아직 자료가 없다: ${userDir()}`)
  if (!list.length) throw new DbStop(`백업이 없다: ${place.dir}-backups. 백업은 새 판이 자료의 모양을 바꾸기 앞에 저절로 생긴다`)
  claimUserDir()
  lockDir(settle(place.dir))() // 켜져 있으면 고르기 전에 말한다

  console.log(`백업 ${list.length}개 (${tilde(place.dir)}-backups)`)
  for (const [i, b] of list.entries()) console.log(`  ${i + 1}  ${when(b.at)}  ${(b.size / 1024 / 1024).toFixed(1)}MB  ${b.before} 앞`)
  console.log('남이 준 백업은 되돌리지 않는다. 지금 자료는 지우지 않고 곁에 남긴다.')
  const answer = rest[0] ?? (await ask('되돌릴 번호 (그냥 Enter면 그만둔다): '))
  if (!answer) return console.log('되돌리지 않았다')
  const pick = /^\d{1,3}$/.test(answer) ? list[Number(answer) - 1] : undefined
  if (!pick) throw new DbStop('목록에 없는 번호다. 되돌리지 않았다')

  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(s, () => undefined) // 몇 초다. 이름을 바꾸는 사이에 끊기지 않게
  const left = await restoreBackup(place.dir, pick.name)
  console.log(`되돌렸다: ${when(pick.at)}의 자료`)
  if (left) console.log(`앞의 자료는 남겨 두었다: ${tilde(left)}\n  모든 자료가 들어 있다. 되돌린 것을 확인한 뒤 손으로 지운다`)
}

main(process.argv.slice(2)).catch((e: Error) => {
  console.error(e instanceof DbStop ? e.message : tilde(String(e.stack)))
  process.exitCode = 1
})
