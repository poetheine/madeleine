// 내장 DB일 때 db:migrate · db:backup을 멈춘다: 둘은 PG* 값으로 붙어 엉뚱한 PostgreSQL에 닿는다 (docs/security/security-embedded-db.md E10)
import { dbKindOf } from '../src/db-choice.ts'
import { readEnv } from '../src/env.ts'

let stop: string | null = null
try {
  if (dbKindOf(readEnv(process.env, 'DB')) === 'embedded') stop = '내장 DB에서는 쓰지 않는 명령이다: 마이그레이션과 그 앞의 백업은 앱을 켤 때 저절로 한다'
} catch (e) {
  stop = (e as Error).message
}
if (stop) {
  console.error(stop)
  process.exit(1)
}
