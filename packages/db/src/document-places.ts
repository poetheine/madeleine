// 문서와 그 직전 파일의 폴더 (docs/security/security-documents.md DC3). 글이 나가는 길은 /api/documents 하나다 →
// 개발 사이트와 명령줄에도 답하는 볼트 검색 · 인물 세트는 이 폴더와 겹치는 자리를 읽지 않는다
import { homedir } from 'node:os'
import { join } from 'node:path'
import { DOCS_BACKUPS, DOCS_FOLDER } from './document-rules.ts'
import type { Env } from './env.ts'
import { guardedDirs, overlaps } from './places.ts'

export const touchesDocuments = (p: string, home = homedir(), env: Env = process.env) => guardedDirs(home, env).some((dir) => [DOCS_FOLDER, DOCS_BACKUPS].some((name) => overlaps(p, join(dir, name))))
