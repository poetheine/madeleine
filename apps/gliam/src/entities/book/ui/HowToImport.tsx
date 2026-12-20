import { PUBLIC } from '@madeleine/db/user-folder'

// 파일을 DB 사본으로 들이는 법: 단추, 이 저장소는 명령으로도
export const HowToImport = ({ shownId }: { shownId: string }) => (PUBLIC ? <>책 화면의 “파일에서 다시 들이기”를 누른다</> : <>책 화면의 “파일에서 다시 들이기”를 누르거나 <code>pnpm db:import {shownId}</code></>)
