// 터미널에 내는 글에서 홈 폴더를 ~로 줄인다 (docs/security/security-public-start.md ST12): 계정 이름이 실명인 사람이 많고, 화면을 찍어 올리면 남는다.
// 홈의 실제 경로와, 오류의 자리 줄에 나오는 주소 꼴(file://…, 한글은 %로 적힌다)까지
import { realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { pathToFileURL } from 'node:url'

const known = new Map<string, RegExp | null>()

function patternOf(home: string): RegExp | null {
  const homes = [home]
  try {
    homes.push(realpathSync.native(home))
  } catch {
    // 없는 폴더 — 적힌 그대로만
  }
  const forms = homes
    .map((h) => h.replace(/[\\/]+$/, ''))
    .filter((h) => h.replace(/^[a-z]:/i, '').length > 1) // 맨 위 폴더가 홈이면 줄이지 않는다
    .flatMap((h) => {
      const url = pathToFileURL(h, { windows: /^[a-z]:/i.test(h) }).href
      return [`file://${h}`, url, decodeURI(url), h, h.replaceAll('\\', '/'), h.replaceAll('\\', '\\\\')]
    })
  if (!forms.length) return null
  const any = [...new Set(forms)].sort((a, b) => b.length - a.length).map((f) => f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
  return new RegExp(`(?:${any})(?![A-Za-z0-9_-])`, 'gi') // 옆 폴더(…/bob과 …/bobby)는 다른 폴더다. 대소문자는 맥 · Windows의 파일 시스템처럼 가리지 않는다
}

export function tilde(text: string, home = homedir()): string {
  if (!known.has(home)) known.set(home, patternOf(home))
  const pattern = known.get(home)
  return pattern ? text.replace(pattern, '~') : text
}
