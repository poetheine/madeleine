// 받은 사람이 켜는 명령의 첫 파일: pnpm start · pnpm restore · pnpm build:screens · pnpm build:docs (docs/spec/spec-public-start.md).
// 컴퓨터를 보고, 안 맞으면 무엇이 모자라고 어떻게 하면 되는지 말한다. 옛 Node에서도 이 글은 나와야 하므로 옛 문법으로만 쓴다:
// const · let · 화살표 함수 · 역따옴표 글 · import를 쓰지 않는다 (apps/core/test/start-parts.test.ts가 본다). 나머지는 run.ts에
'use strict'

var fs = require('fs')
var path = require('path')

var NODE_MIN = 24
var ROOT = path.join(__dirname, '..', '..', '..')

function stop(text) {
  console.error(text)
  process.exit(1)
}

if (parseInt(process.versions.node, 10) < NODE_MIN) {
  stop('Node ' + NODE_MIN + ' 이상이 있어야 한다 (지금: ' + process.versions.node + ')\nhttps://nodejs.org 에서 새 판을 깔고, 터미널을 새로 연 뒤 다시 친다')
}

// 꾸러미마다 하나씩: 설치가 중간에 끊긴 것도 알아보게
var needed = ['apps/core/node_modules/vite/package.json', 'apps/core-api/node_modules/hono/package.json', 'packages/db/node_modules/@electric-sql/pglite/package.json']
for (var i = 0; i < needed.length; i++) {
  if (!fs.existsSync(path.join(ROOT, needed[i]))) stop('필요한 꾸러미가 아직 깔려 있지 않다\n이 폴더에서 pnpm install을 먼저 친 뒤 다시 친다')
}

var args = process.argv.slice(2)
var alone = args.length === 1 && (args[0] === 'build' || args[0] === 'docs') // 켜지 않고 화면이나 문서만 짓는다
if (args[0] !== 'restore' && !alone && (args.length > 1 || (args.length === 1 && args[0] !== '--guide'))) stop('쓰는 법: pnpm start [--guide]\n--guide: 처음 켰을 때의 안내를 다시 본다\n켜지 않고 짓기만: pnpm build:screens (화면) · pnpm build:docs (문서)')

if (args[0] === 'restore') {
  // 경고를 끄는 것은 자식의 인자로만 한다 (ST8)
  var child = require('child_process').spawn(process.execPath, ['--disable-sigusr1', '--disable-warning=ExperimentalWarning', path.join(ROOT, 'packages', 'db', 'scripts', 'restore.ts')].concat(process.argv.slice(3)), { stdio: 'inherit' })
  var wait = function () {} // Ctrl+C는 자식도 받는다. 자식이 끝날 때까지 기다린다
  process.on('SIGINT', wait)
  process.on('SIGTERM', wait)
  child.on('close', function (code) {
    process.exit(code === null ? 1 : code)
  })
} else if (alone) {
  require('./make.ts')
} else {
  if (process.platform !== 'darwin' && process.platform !== 'win32') console.log('아직 시험하지 않은 운영체제다 (' + process.platform + '). 이어 간다')
  require('./run.ts')
}
