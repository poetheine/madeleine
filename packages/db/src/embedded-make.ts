// 내장 DB를 처음 만드는 다른 프로세스 (embedded.ts의 makeApart가 띄운다). 만들 때 쓰는 큰 메모리(약 1GB)가 이 프로세스와 함께 사라지게 한다.
// 자물쇠를 쥐는 것부터 푸는 것까지 혼자 다 한다. 띄운 쪽이 사라지면 바로 끝난다 — 반쯤 만든 폴더는 다음에 켤 때 치운다
import { makeHere } from './embedded.ts'

const answer = (stop: string | null) => process.send!({ stop }, () => process.exit(0))
const [dir, migrations] = process.argv.slice(2)
process.on('disconnect', () => process.exit(1))
makeHere(dir, migrations).then(
  () => answer(null),
  (e: Error) => answer(e.message), // 늘 DbStop이다 (값이 실리지 않는 글)
)
