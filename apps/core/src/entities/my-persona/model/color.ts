import { MY_PERSONA_COLORS, type MyPersonaColor } from '@schemas/my-persona-schema'
import type { MyPersona } from './my-personas'

// 만든 페르소나의 색. 파일에는 색의 이름만 있고 값은 여기에만 있다 (docs/security/security-persona-create.md PC4)

// 앱에 든 페르소나의 배지 색과 같은 계열. 배지의 흰 글자와 상태바의 글자(#e6e6e6)가 밝은 테마 · 어두운 테마에서 같다 → 둘 다 4.5:1을 넘는 것만 (my-persona-screen.test.ts가 잰다)
export const COLOR_VALUES: Record<MyPersonaColor, string> = {
  slate: '#475569',
  amber: '#a34a08',
  emerald: '#04724f',
  iris: '#4f46e5',
  grape: '#7c3aed',
  lagoon: '#0d6c86',
  leaf: '#147237',
  umber: '#713f12',
  rose: '#be185d',
}
// 색을 안 적은 파일: id로 고른다 — 여럿이어도 갈리고, 새로 고쳐도 같다
export const colorOf = ({ id, color }: Pick<MyPersona, 'id' | 'color'>): MyPersonaColor => color ?? MY_PERSONA_COLORS[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % MY_PERSONA_COLORS.length]

// 고르는 칸에서 읽히는 이름
export const COLOR_NAMES: Record<MyPersonaColor, string> = { slate: '회색', amber: '주황', emerald: '짙은 초록', iris: '남색', grape: '보라', lagoon: '청록', leaf: '초록', umber: '밤색', rose: '분홍' }

// 새 페르소나의 색: 있는 페르소나들(accents = 그 색 값)이 가장 덜 쓴 것
export const freshColor = (accents: readonly string[]): MyPersonaColor => {
  const used = (c: MyPersonaColor) => accents.filter((a) => a.toLowerCase() === COLOR_VALUES[c]).length
  return MY_PERSONA_COLORS.reduce((best, c) => (used(c) < used(best) ? c : best))
}
