import { matchPath } from 'react-router'
import { SLOT } from '@madeleine/foundry/part'
import { ASSEMBLY, pathsOf } from './assembly'

// 옆 패널을 올리지 않는 화면 — 본문이 그 자리까지 쓴다. 선언의 noSide를 읽는다. 어느 페르소나에서도 같은 화면들이라 앞머리(base)를 채워 가른다
const WITHOUT_SIDE = ASSEMBLY.screens.flatMap((s) => (s.noSide === true ? pathsOf(s) : (s.noSide ?? [])))

export const hasSidePanel = (base: string, pathname: string) => !WITHOUT_SIDE.some((path) => matchPath({ path: path.replace(SLOT, base), caseSensitive: true }, pathname))
