// parent 이름 공간 (부모 페르소나, spec-parent-data.md 3절). 표는 영역마다 파일 하나
import { pgSchema } from 'drizzle-orm/pg-core'

export const parent = pgSchema('parent')
