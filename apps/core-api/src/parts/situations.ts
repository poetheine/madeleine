// 상황의 목록 · 담기 · 만들고 치우기 (이슈 #196). 길과 문의 판정은 ../situations.ts
import { readEnv } from '@madeleine/db/env'
import type { OpenPart, Part, WriteDoor } from '@madeleine/gate'
import { SITUATION_ACTIONS, situationDrawsOf, situationStoreOf } from '../situation-store.ts'
import { isActionRoute, isCreateRoute, isItemsRoute, isSituationRoute, situationStatesOf, mountSituations, mySituationsDir, situationDenyReason } from '../situations.ts'

export default {
  prefixes: ['/situations'],
  env: ['SITUATIONS_DIR'],
  noStore: true,
  screenOnly: true,
  open(db, site): OpenPart {
    const dirOf = () => mySituationsDir(site, readEnv(process.env, 'SITUATIONS_DIR'))
    // 쓰는 사이트는 정해진 폴더에만 쓴다 (홈 카드의 homeWritePlace와 같은 규칙). 개발 사이트의 자리는 dirOf가 이미 좁혔다
    const writable = () => site.id !== 'author' || readEnv(process.env, 'SITUATIONS_DIR') === undefined
    const pressed = { kind: 'pressed', deny: site.pressed, team: 'SITUATIONS_DIR' } satisfies Partial<WriteDoor>
    const act: WriteDoor = { ...pressed, shape: isActionRoute }
    dirOf() // 잘못 적은 값(상대 경로)이면 뜨지 않게
    return {
      routes: {
        'GET /situations': { kind: 'opened', shape: isSituationRoute, deny: situationDenyReason, team: 'always' },
        // site.pressed가 DB 읽기 전용까지 본다 — 폴더를 적은 것만으로는 개발 사이트에서 열리지 않는다 (SI12)
        'POST /situations': { ...pressed, shape: isCreateRoute },
        'POST /situations/:id/items': { kind: 'pressed', shape: isItemsRoute, deny: site.pressed, team: 'SITUATIONS_DIR' },
        ...Object.fromEntries(SITUATION_ACTIONS.map((a) => [`POST /situations/:id/${a}`, act])),
      },
      mount: (road) => mountSituations(road, db, dirOf, situationStoreOf(dirOf, writable, site.id === 'author'), site.livePersona),
      situations: situationStatesOf(dirOf),
      draws: situationDrawsOf(dirOf, writable),
      homeFolder: dirOf,
    }
  },
} satisfies Part
