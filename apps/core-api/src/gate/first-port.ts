// 자료 폴더의 자리와 번호를 켤 때 한 번 본다 (docs/security/security-public-start.md ST2 ~ ST5). server.ts · vite.config.ts · start/run.ts가 맨 먼저 부른다:
// site.ts가 여기서 둔 번호로 서므로, 뒤에 부르면 기본 번호로 선다. 안 되는 값이면 까닭 한 줄로 끝난다 — 포트를 열기 전이다
import { bookPlaces } from '@madeleine/db/book-places'
import { DbStop } from '@madeleine/db/db-stop'
import { readEnv } from '@madeleine/db/env'
import { configPort, lookUserDir, portOf, userDir } from '@madeleine/db/user-dir'
import { movePorts } from '../ports.ts'

function firstPort(): number | null {
  const dir = userDir()
  const given = readEnv(process.env, 'PORT') // pnpm start가 읽은 번호를 화면과 API에 똑같이 넘기는 자리. 사람이 바꾸는 곳은 config.json이다
  if (!movePorts) {
    if (given !== undefined) throw new DbStop('이 저장소에서는 MADELEINE_PORT를 받지 않는다 → 변수를 지운다')
    return null
  }
  const found = lookUserDir(dir) // 번호를 받았어도 본다 — 남의 폴더 · 더 새 버전의 폴더면 여기서 멈춘다 (docs/spec/spec-folder-layout.md)
  if (given === undefined) return found === 'none' ? null : configPort(dir)
  const port = portOf(given)
  if (port === null) throw new DbStop('MADELEINE_PORT는 1024 ~ 65531의 정수여야 한다 → 변수를 지우고 자료 폴더의 config.json에 적는다')
  return port
}

try {
  globalThis.__MADELEINE_PORT__ = firstPort() ?? undefined
  bookPlaces() // 원고 폴더를 잘못 적었으면 여기서 — 번호를 환경 변수로 받은 API도 지난다 (docs/security/security-first-book.md FB20)
} catch (e) {
  console.error((e as Error).message)
  process.exit(1)
}
