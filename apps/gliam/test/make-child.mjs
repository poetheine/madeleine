// first-book.test.ts가 띄운다: 예시 책을 만들다가 고른 걸음에서 스스로 강제로 끝난다. 인자 = 자료 폴더 · 걸음 · 이름
import { join } from 'node:path'
import { makeSample } from '../api/make/make.ts'
import { aroundOf } from '../api/make/mount.ts'

const [dir, step, name] = process.argv.slice(2)
makeSample(aroundOf({ dir, own: true }, { shelf: join(dir, 'writing'), given: null, from: null }, []), { at: (s, n) => s === step && n === name && process.kill(process.pid, 'SIGKILL') })
process.stdout.write('끝까지 갔다')
