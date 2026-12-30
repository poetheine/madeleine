// 이 사이트의 열쇠 (docs/security/security-local-key.md). 문지기(server.ts) · 웹 터미널(terminal.ts) · 열쇠 길(key-routes.ts)이 같은 것을 쓴다.
// 자리는 켤 때 한 번 정하고 폴더 · 열쇠 파일을 읽어 본다 — 잘못 적은 MADELEINE_KEYS_DIR나 고리 · 폴더 아닌 것 · 깨진 파일 자리가 있으면
// DB를 열기 전 · 포트를 열기 전에 까닭 한 줄로 끝난다 (first-port.ts와 같은 꼴. server.ts는 이 파일을 openDb보다 먼저 부른다).
// 여기서는 만들지 않는다: 받은 사람의 판은 열쇠 자리가 자료 폴더 안이라, 폴더를 처음 만드는 일(표지)은 DB를 열 때 한다. 만들기는 server.ts의 boot (실패하면 DB를 닫고 한 줄로 끝난다)
import { PUBLIC } from '@madeleine/db/user-folder'
import { keyGate } from './key.ts'
import { agentFile, checkDir, keysDirOf, keyStore, readSecret, voiceFile, type KeyStore } from './key-store.ts'
import { loginGate } from './login.ts'
import { SITE } from './origin.ts'
import { readPassword } from './password.ts'

// 받은 사람의 판 · 개발 사이트만 에이전트 열쇠를 만든다 — 이 저장소의 쓰는 사이트는 만들지 않는다 (정할 것 8).
// 재생기 열쇠는 이 저장소만 (정할 것 9 — 재생기 훅과 겹친 창이 있는 곳)
export const WANTS = { agent: PUBLIC || SITE.id === 'team', voice: !PUBLIC } as const

function storeOf(): KeyStore {
  try {
    const store = keyStore(keysDirOf(SITE.id), SITE.id)
    if (checkDir(store.dir)) {
      readPassword(store.dir, SITE.id, store.book().epoch) // 책이나 비밀번호 파일이 고리 · 보통 파일 아님 · 너무 큼이면 던진다
      if (WANTS.agent) readSecret(agentFile(store.dir, SITE.id))
      if (WANTS.voice) readSecret(voiceFile(store.dir, SITE.id))
    }
    return store
  } catch (e) {
    console.error((e as Error).message)
    process.exit(1)
  }
}

export const KEY_STORE = storeOf()
export const KEY_GATE = keyGate({ store: KEY_STORE, webPort: SITE.web })
export const LOGIN = loginGate({ gate: KEY_GATE, store: KEY_STORE })
