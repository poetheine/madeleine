// 사용자 폴더 아래의 <id>.json 폴더 읽기 — 상황(situation-file.ts)과 만든 페르소나(persona-file.ts)가 함께 쓴다.
// 읽기만 한다: 폴더도 파일도 만들지 않는다. 연결 파일 · 보통 파일이 아닌 것 · 큰 파일은 읽지 않는다 (홈 카드 파일과 같은 읽기). 까닭에 경로와 파일의 글을 싣지 않는다
import { lstatSync, readdirSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { tooMany } from '../../../schemas/unknown-keys.ts'
import { readBytes } from './home-file.ts'

// 폴더의 모든 .json — 틀린 것 · 지운 것 · 한도를 넘은 것까지. 이름 차례. 읽기와 만들 때의 "100개까지"가 같은 것을 센다
export const jsonNames = (dir: string): string[] => readdirSync(dir).filter((n) => n.endsWith('.json') && !n.startsWith('.')).sort()

// 앞의 max개 이름과 폴더의 까닭. 폴더가 없으면 빈 목록. 상대 경로 · 빈 값이면 던진다 — 몰래 다른 자리를 읽지 않게
export function lookFolder(dir: string, what: string, max: number): { names: string[]; problems: string[] } {
  if (!dir || !isAbsolute(dir)) throw new Error(`${what} 폴더는 절대 경로여야 한다`)
  const none = (why: string) => ({ names: [], problems: [why] })
  try {
    const st = lstatSync(dir)
    if (st.isSymbolicLink()) return none(`${what} 폴더가 연결(심볼릭 링크)이다 — 읽지 않는다`)
    if (!st.isDirectory()) return none(`${what} 폴더 자리에 폴더가 아닌 것이 있다`)
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code
    return code === 'ENOENT' ? { names: [], problems: [] } : none(`${what} 폴더를 열지 못했다 (${code ?? '까닭 모름'})`)
  }
  let names: string[]
  try {
    names = jsonNames(dir)
  } catch (e) {
    return none(`${what} 폴더를 열지 못했다 (${(e as NodeJS.ErrnoException).code ?? '까닭 모름'})`)
  }
  const many = tooMany(names.length, max)
  return { names: names.slice(0, max), problems: many ? [`${what} 파일 ${many} — 이름 차례로 앞의 것만 읽었다`] : [] }
}

// 파일 하나 → JSON. 없으면 null
export function readJson(file: string, max: number): { raw: unknown; print: string } | { why: string } | null {
  const read = readBytes(file, max)
  if (read === null || 'why' in read) return read
  try {
    return { raw: JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(read.bytes)), print: read.print }
  } catch (e) {
    const line = /\(line (\d+) column \d+\)/.exec(String(e))?.[1]
    return { why: e instanceof TypeError ? 'UTF-8 글이 아니다' : `JSON이 아니다${line ? ` (${line}번째 줄 근처)` : ''}. 쉼표 · 따옴표 · 괄호를 본다` }
  }
}
