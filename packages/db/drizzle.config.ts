import { defineConfig } from 'drizzle-kit'

// 마이그레이션은 neurolens 계정으로 (gliam 루트 .env.local의 PG* 값).
// 이름 공간: writer(작가) · portal(포털 공통) · parent(부모). 부모 · 포털 표는 표 하나 = 파일 하나 (src/tables)
export default defineConfig({
  dialect: 'postgresql',
  schema: ['./src/schema.ts', './src/tables/portal/*.ts', './src/tables/parent/*.ts'],
  out: './migrations',
  schemaFilter: ['writer', 'portal', 'parent'],
  dbCredentials: {
    host: process.env.PGHOST ?? '127.0.0.1',
    port: Number(process.env.PGPORT ?? 5432),
    database: process.env.PGDATABASE ?? 'neurolens',
    user: process.env.PGUSER ?? 'neurolens',
    password: process.env.PGPASSWORD ?? '',
    ssl: false,
  },
})
