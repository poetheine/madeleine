// 사용자가 만든 페르소나의 목록 · 만들고 고치고 지우고 되돌리기 (이슈 #21). 길과 문의 판정은 ../personas.ts
import { livePersonaIds } from '@madeleine/db'
import { readEnv } from '@madeleine/db/env'
import type { OpenPart, Part, WriteDoor } from '@madeleine/gate'
import { ORIGINS } from '../gate/origin.ts'
import { PERSONA_ACTIONS, personaStoreOf } from '../persona-store.ts'
import { isPersonaAction, isPersonaCreate, isPersonasRoute, mountPersonas, myPersonasDir, personaDenyReason, personaWriteDenyReason } from '../personas.ts'

export default {
  prefixes: ['/personas'],
  env: ['PERSONAS_DIR'],
  noStore: true,
  screenOnly: true,
  open(db, site): OpenPart {
    const dirOf = () => myPersonasDir(site, readEnv(process.env, 'PERSONAS_DIR'))
    // 쓰는 사이트는 정해진 폴더에만 쓴다 (홈 카드의 homeWritePlace와 같은 규칙). 개발 사이트의 자리는 dirOf가 이미 좁혔다
    const writable = () => (site.id === 'author' ? readEnv(process.env, 'PERSONAS_DIR') === undefined : dirOf() !== null)
    const pressed = { kind: 'pressed', deny: (ask) => personaWriteDenyReason(writable(), ask, ORIGINS), team: 'PERSONAS_DIR' } satisfies Partial<WriteDoor>
    const act: WriteDoor = { ...pressed, shape: isPersonaAction }
    dirOf() // 잘못 적은 값(상대 경로)이면 뜨지 않게
    return {
      routes: {
        'GET /personas': { kind: 'opened', shape: isPersonasRoute, deny: personaDenyReason, team: 'always' },
        'POST /personas': { ...pressed, shape: isPersonaCreate },
        ...Object.fromEntries(PERSONA_ACTIONS.map((a) => [`POST /personas/:id/${a}`, act])),
      },
      mount: (road) => mountPersonas(road, db, dirOf, personaStoreOf(dirOf, writable, site.id === 'author')),
      personas: () => livePersonaIds(dirOf()), // 홈 카드를 저장할 자리와 새 상황의 from이 여기서 고른다 (PC16 · PC17). 물을 때마다 읽는다
    }
  },
} satisfies Part
