// 세션 기록을 어디서 읽나: 자료 폴더 config.json의 sessions 칸 (켤 때 한 번 읽는다). 칸이 없으면 꺼져 있다
import { homedir } from 'node:os'
import { sessionsConfig } from '@madeleine/db/session-places'
import { configSource, type Roles, type SessionPictures, type SessionSource } from './sessions.ts'

export const sessionSource = (): SessionSource => configSource(sessionsConfig(), homedir())

// 역할 이름은 읽지 않는다 — 세션 이름은 사람이 붙인 것(custom-title)만
export const sessionRoles: Roles = () => new Map()

// 커맨드 센터와 마지막 글의 길은 이 판에 없다
export const stripOpen = (_site: 'author' | 'team'): boolean => false

// 글에 적힌 그림을 보이는 일은 이 판에 없다
export const sessionMedia = (_site: 'author' | 'team'): SessionPictures | null => null
