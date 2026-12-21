// 받은 사람의 판을 임시 폴더에 놓는다: 담을 목록의 "go"와 덮는 파일 (release/). 공개판 안에서 돌 때는 그 폴더가 곧 그 판이라 그대로 베낀다.
// 깔린 꾸러미는 새로 깔지 않고 고리로 잇는다 — 작업 공간의 꾸러미(@madeleine/*)만 사본의 것으로
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, symlinkSync } from 'node:fs'
import { dirname, join, posix, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = realpathSync(fileURLToPath(new URL('../../..', import.meta.url)))
const SKIP = new Set(['node_modules', 'dist', 'out', 'test', 'tests'])
const KEEP_DOT = new Set(['.vitepress-react']) // 문서 프로그램의 설정 · 테마 폴더: 점 이름이지만 판의 일부다

export function publicCopy(to: string) {
  const list = join(ROOT, 'release/list.json')
  const lines = existsSync(list) ? new Map((JSON.parse(readFileSync(list, 'utf8')) as { lines: { path: string; verdict: string }[] }).lines.map((l) => [l.path, l.verdict])) : null
  const goes = (path: string) => {
    for (let p = path; lines && p !== '.'; p = posix.dirname(p)) if (lines.has(p)) return lines.get(p) === 'go'
    return lines === null
  }
  const walk = (at: string) => {
    for (const e of readdirSync(join(ROOT, at), { withFileTypes: true })) {
      const p = `${at}/${e.name}`
      if (SKIP.has(e.name) || (e.name.startsWith('.') && !KEEP_DOT.has(e.name))) continue
      if (e.isDirectory()) walk(p)
      else if (goes(p)) {
        mkdirSync(dirname(join(to, p)), { recursive: true })
        copyFileSync(join(ROOT, p), join(to, p))
      }
    }
  }
  for (const top of ['apps', 'packages', 'schemas']) walk(top)
  const over = join(ROOT, 'release/files/first')
  if (existsSync(over)) cpSync(over, to, { recursive: true })
  else {
    copyFileSync(join(ROOT, 'package.json'), join(to, 'package.json'))
    copyFileSync(join(ROOT, 'pnpm-lock.yaml'), join(to, 'pnpm-lock.yaml')) // 켤 때 설치가 낡았는지 견준다
    cpSync(join(ROOT, 'docs'), join(to, 'docs'), { recursive: true }) // 켠 뒤의 글이 가리킨다
  }

  for (const group of ['apps', 'packages'])
    for (const name of readdirSync(join(to, group))) {
      const from = join(ROOT, group, name, 'node_modules')
      if (!existsSync(from)) continue
      const modules = readdirSync(from).filter((m) => !m.startsWith('.') && existsSync(join(from, m))).flatMap((m) => (m.startsWith('@') ? readdirSync(join(from, m)).map((x) => `${m}/${x}`) : [m]))
      for (const m of modules) {
        const real = realpathSync(join(from, m))
        const own = m.startsWith('@madeleine/') ? join(to, relative(ROOT, real)) : real
        if (!existsSync(own)) continue
        mkdirSync(dirname(join(to, group, name, 'node_modules', m)), { recursive: true })
        symlinkSync(own, join(to, group, name, 'node_modules', m), 'junction')
      }
    }
}
