import { getJson, patchJson, postJson } from '@madeleine/foundry/api'
import type { InterviewCreated, InterviewRequest, NotePatched, NotePatchRequest, SetDetail, SetList } from '../model/types'

// 원고 경로를 보내지 않는다 — 보내는 것은 세트 이름 · 인물 id · 장면 순서 · 작가가 쓴 질문과 대답뿐
export const getSets = () => getJson<SetList>('/api/sets')
export const getSet = (name: string) => getJson<SetDetail>(`/api/sets/${encodeURIComponent(name)}`)
// 쓰기 하나 (걸음 2): 인터뷰 노트를 새로 만든다 — 지우기 없음. 개발 사이트는 API가 MADELEINE_SET_WRITE=on일 때만 받는다
export const postInterview = (name: string, body: InterviewRequest) => postJson<InterviewCreated>(`/api/sets/${encodeURIComponent(name)}/interviews`, body)
// 고치기 (걸음 3): 카드 노트 하나의 앞머리 칸만. 보내는 경로는 읽기 응답이 준 볼트 안 상대 경로뿐. 그사이 바뀌었으면 409 (ApiError.status)
export const patchNote = (name: string, body: NotePatchRequest) => patchJson<NotePatched>(`/api/sets/${encodeURIComponent(name)}/notes`, body)
