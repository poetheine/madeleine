import type { CardLook } from '@schemas/card-look'

// 준비된 꾸밈 네 벌 (이슈 #264). 값과 고른 까닭은 docs/design/design-card-looks.md 3절
// 한 벌 = 한 가지 생각 (빛깔 · 결 · 빛 · 단색). 색 셋은 고쳐 쓰는 출발점이고, 어느 카드 종류에나 그대로 입힌다. 이미지 파일 · 글꼴 · 손으로 적은 스타일은 쓰지 않는다
export type LookSetKey = 'tint' | 'paper' | 'dawn' | 'blocks'
export type LookTone = { name: string; look: CardLook }
export type LookSet = { name: string; tones: readonly [LookTone, LookTone, LookTone] }

const tone = (name: string, look: CardLook): LookTone => ({ name, look })
// 점 모눈 15px. 선이나 십자는 글자를 가로지른다
const dots = (line: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15"><circle cx="7.5" cy="7.5" r=".8" fill="${line}" fill-opacity=".45"/></svg>`
const paper = (background: string, line: string, borderColor: string, title: string, text: string): CardLook => ({ background, image: { svg: dots(line), fit: 'tile' }, borderWidth: 1, borderColor, title, text })
const glow = (stops: string[], title: string, text: string): CardLook => ({ background: stops[stops.length - 1], image: { gradient: { shape: 'radial', stops } }, borderWidth: 0, title, text })
// 또렷한 색이 곧 뜻이라 어두운 화면에서도 처음에는 유지한다
const block = (background: string, title: string, text: string): CardLook => ({ background, borderWidth: 0, title, text, dark: 'same' })

export const LOOK_SETS: Record<LookSetKey, LookSet> = {
  tint: {
    name: '물들임',
    tones: [
      tone('이끼', { background: '#e2f3e4', borderWidth: 0, title: '#285931', text: '#1c2b1e' }),
      tone('하늘', { background: '#def1ff', borderWidth: 0, title: '#155276', text: '#192834' }),
      tone('살구', { background: '#fdeadc', borderWidth: 0, title: '#6f4017', text: '#322318' }),
    ],
  },
  paper: {
    name: '모눈종이',
    tones: [
      tone('파랑', paper('#fafcff', '#4c7fd3', '#a6bfe8', '#184998', '#1e2735')),
      tone('초록', paper('#f9fdfb', '#00996b', '#97ccb3', '#006339', '#182b23')),
      tone('먹', paper('#fcfcfb', '#867f75', '#c0bdb8', '#524c43', '#272624')),
    ],
  },
  dawn: {
    name: '새벽',
    tones: [
      tone('남', glow(['#005b7e', '#18365b', '#0c1f35'], '#ecf7fe', '#e6ecf3')),
      tone('솔', glow(['#0c6240', '#004141', '#002525'], '#edf8f2', '#e3eeee')),
      tone('자두', glow(['#793a58', '#48264a', '#2a152b'], '#fef1f6', '#efe9f0')),
    ],
  },
  blocks: {
    name: '색종이',
    tones: [
      tone('노랑', block('#ffd747', '#2c2303', '#2a240f')),
      tone('하늘', block('#8fd5fd', '#052739', '#122733')),
      tone('연두', block('#cbe97c', '#202809', '#212713')),
    ],
  },
}
export const LOOK_SET_KEYS = Object.keys(LOOK_SETS) as LookSetKey[]
