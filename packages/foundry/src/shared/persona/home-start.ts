import { browserKey } from '@madeleine/browser-keys'
import { rememberedSwitch } from './remembered-switch'

// 홈을 집중 모드로 시작할까. 처음 값은 끔 = 펼친 채로 시작. 바꿔도 지금 보이는 홈은 움직이지 않고, 다음에 시작할 때부터 듣는다 (focus.ts)
export const HOME_FOCUS_KEY = browserKey('home.start-in-focus')

const start = rememberedSwitch(HOME_FOCUS_KEY, false)
export const readStartInFocus = start.read
export const startsInFocus = start.isOn
export const setStartInFocus = start.set
export const useStartInFocus = start.useOn
