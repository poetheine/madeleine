import type { CardShape, HomeCard } from '@schemas/home-cards'
import { createContext, useContext, type ComponentType, type ReactNode } from 'react'
import type { ScreenChoice } from '@madeleine/foundry/part'
import type { ButtonAdapter } from '@madeleine/foundry/ui'
import type { PageList } from '../model/pages'
import type { ScreenName } from './CardFace'

// 홈이 받는 조각 (docs/plan/plan-app-assembly.md 4절): 그 기능의 묶음이 주고(app/parts), 홈은 받은 것만 그린다.
// 받지 못한 꼴의 카드는 안내 카드(CardFace)로 — 카드 선언은 그대로 두고 속만 없다

// 제 자료를 스스로 읽어 그리는 카드의 속. to = 머리가 가는 곳 (activity를 푼 것) · still = 홈을 고치는 중: 카드 속은 눌리지 않는다 · sample = 예시를 보이는 중: 읽지 않는다
export type HomeCardProps = { c: HomeCard; h: number; screenName: ScreenName; goes: boolean; to: string | undefined; still: boolean; sample?: boolean; head: (inside: ReactNode) => ReactNode }
export type HomeCardPiece = { shape: CardShape; Card: ComponentType<HomeCardProps> }

// cards = 꼴마다 그리는 것 · hops = 카드의 activity → 앞머리 뒤 주소 · screens = 바로가기가 고를 수 있는 화면의 이름 · hide = 이 판이 감춘 주소 · usePages = 자유 페이지의 목록 (follow = 다른 창에서 바뀐 것도 따라온다) · button = 홈의 버튼을 그리는 것 (없으면 브라우저 버튼 — docs/spec/spec-button.md)
export type HomePieces = { cards: readonly HomeCardPiece[]; hops: Readonly<Record<string, string>>; screens: readonly ScreenChoice[]; hide?: readonly string[]; button?: ButtonAdapter; usePages?: (follow: boolean) => PageList }

// 바로가기로 고를 화면: 이 판이 감춘 주소를 뺀다. 이미 놓은 카드는 그대로이고, 이름도 거르기 전의 목록에서 찾는다
export const choosable = (screens: readonly ScreenChoice[], hrefOf: (to: string) => string, hide: readonly string[] = []) => screens.filter((s) => !hide.includes(hrefOf(s.to)))

const Pieces = createContext<HomePieces>({ cards: [], hops: {}, screens: [] })
export const HomePiecesProvider = Pieces.Provider
export const useHomePieces = () => useContext(Pieces)
