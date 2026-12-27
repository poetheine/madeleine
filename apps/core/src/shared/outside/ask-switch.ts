import { browserKey } from '@madeleine/browser-keys'
import { rememberedSwitch } from '@madeleine/foundry/persona'

// 브런치 링크를 열기 전에 물을까. 처음 값은 켬. 끄는 자리는 톱니 메뉴에 있고 받은 사람의 판에만 선다 (app/always.tsx)
const asks = rememberedSwitch(browserKey('brunch.ask'), true)
export const asksBrunch = asks.isOn
export const setAsksBrunch = asks.set
export const useAsksBrunch = asks.useOn
