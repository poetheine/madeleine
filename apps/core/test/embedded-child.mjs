// embedded-db.test.ts가 띄우는 다른 프로그램. 저장소 밖 임시 폴더만 연다
//   lock <폴더>   자물쇠만 쥔다
//   open <폴더>   내장 DB를 연다
//   serve <폴더> <밀리초>  API처럼 연다 (포트 없이 소켓 파일로). 그 시간이 걸리는 트랜잭션을 하나 띄운다. 0이면 띄우지 않고, boom이면 잡지 않은 DB 오류를 낸다
//   restore <폴더> <백업>  되돌리다가, 앞의 자료를 옮긴 바로 뒤에 강제로 끝난다
//   write <폴더>  열고 끝없이 쓴다 — 저장했다는 답을 받은 것만 번호를 내놓는다
import { writeSync } from 'node:fs'

const [job, dir, ms] = process.argv.slice(2)
const say = (line) => writeSync(1, `${line}\n`) // 바로 나간다 — 강제로 끝나도 남는다
try {
  if (job === 'lock') {
    ;(await import('../../../packages/db/src/dir-lock.ts')).lockDir(dir)
    say('쥠')
  } else if (job === 'restore') {
    await (await import('../../../packages/db/src/restore.ts')).restoreBackup(dir, ms, { between: () => process.kill(process.pid, 'SIGKILL') })
  } else {
    const { db, close } = await (await import('../../../packages/db/src/embedded.ts')).openEmbedded(dir, { say: () => {} })
    say('쥠')
    const { labels } = await import('../../../packages/db/src/tables/index.ts')
    const add = (tx, name) => tx.insert(labels).values({ name, nameKey: name })
    if (job === 'serve') {
      const { createServer } = await import('node:http')
      const { closeOnSignal } = await import('../../core-api/src/db-close.ts')
      const server = createServer((_req, res) => res.writeHead(200).write('끝나지 않는 흐름')).listen(`${dir}.sock`)
      closeOnSignal(server, close, { answerMs: 100, forceMs: 1500 })
      await new Promise((r) => server.once('listening', r))
      if (ms === 'boom') for (const name of ['canary-q7z', 'canary-q7z']) void add(db, name).then(() => {}) // 질의는 then을 불러야 나간다
      else if (Number(ms))
        void db.transaction(async (tx) => {
          await add(tx, '하나')
          say('하는 중')
          await new Promise((r) => setTimeout(r, Number(ms)))
          await add(tx, '둘')
          say('마침')
        })
      else say('하는 중')
    }
    if (job === 'write')
      for (let i = 0; ; i++) {
        const name = `${process.pid}-${i}`
        await db.transaction(async (tx) => {
          await tx.insert(labels).values({ name, nameKey: name })
          await tx.insert(labels).values({ name: `${name}+`, nameKey: `${name}+` })
        })
        say(name)
      }
  }
  setInterval(() => {}, 1000) // 끝낼 때까지 쥐고 있는다
} catch (e) {
  say(`멈춤: ${e.message}`)
  process.exit(3)
}
