// 화면을 짓는 다른 프로세스 (screen.ts가 띄운다). 준 폴더에만 짓는다
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

process.on('disconnect', () => process.exit(1)) // 띄운 쪽이 사라지거나 끄라고 하면
const WEB = join(fileURLToPath(new URL('../../..', import.meta.url)), 'apps/core')
const { build } = (await import(pathToFileURL(createRequire(join(WEB, 'package.json')).resolve('vite')).href)) as { build: (config: object) => Promise<unknown> }
await build({ root: WEB, configFile: join(WEB, 'vite.config.ts'), mode: 'production', logLevel: 'error', build: { outDir: process.argv[2], emptyOutDir: true } })
process.exit(0) // 위의 disconnect를 듣는 동안은 저절로 끝나지 않는다
