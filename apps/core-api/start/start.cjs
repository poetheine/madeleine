// 받은 사람이 켜는 명령의 첫 파일: pnpm start · pnpm restore · pnpm build:screens · pnpm build:docs · pnpm open · pnpm key · pnpm api (docs/spec/spec-public-start.md · 열쇠는 docs/security/security-local-key.md).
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

// 깐 뒤에 새 판을 받았나: pnpm은 깐 것의 잠금 파일을 node_modules/.pnpm/lock.yaml에 둔다. 베낀 것이 없으면(다른 꾸러미 관리자 · 옛 설치) 보지 않는다.
// 그 파일에는 지우지 않은 꾸러미의 줄이 남기도 한다(작업실에서 봄) → 꾸러미 목록(packages · snapshots)은 잠금 파일의 이름이 모두 있는지만,
// 나머지 칸(importers 등 — 꾸러미마다 고른 판)은 글이 같은지 본다. 줄 끝(CRLF)은 같은 것으로 본다. 아무것도 깔거나 고치지 않는다
function sectionsOf(file) {
  var text
  try {
    text = fs.readFileSync(file, 'utf8')
  } catch (e) {
    return null
  }
  var out = {}
  var name = ''
  var lines = text.replace(/\r\n/g, '\n').split('\n')
  for (var j = 0; j < lines.length; j++) {
    var line = lines[j]
    if (/^[^\s#]/.test(line)) name = line.split(':')[0]
    if (!out[name]) out[name] = { text: '', keys: {} }
    out[name].text += line + '\n'
    if (/^  [^\s#]/.test(line) && /:$/.test(line)) out[name].keys[line] = true
  }
  return out
}
function lockMoved(wanted, installed) {
  for (var name in wanted) {
    var have = installed[name]
    if (!have) return true
    if (name === 'packages' || name === 'snapshots') {
      for (var key in wanted[name].keys) if (!have.keys[key]) return true
    } else if (wanted[name].text.replace(/\n+$/, '') !== have.text.replace(/\n+$/, '')) return true
  }
  return false
}
var installed = sectionsOf(path.join(ROOT, 'node_modules', '.pnpm', 'lock.yaml'))
var wanted = installed === null ? null : sectionsOf(path.join(ROOT, 'pnpm-lock.yaml'))
if (installed !== null && wanted !== null && lockMoved(wanted, installed)) stop('새 판이 꾸러미를 바꿨다\n이 폴더에서 pnpm install을 친 뒤 다시 친다')

var args = process.argv.slice(2)
var alone = args.length === 1 && (args[0] === 'build' || args[0] === 'docs') // 켜지 않고 화면이나 문서만 짓는다
var keyed = args[0] === 'open' || args[0] === 'key' || args[0] === 'api' // 열쇠 명령 (key-cli.ts가 나머지 낱말을 본다)
if (args[0] !== 'restore' && !alone && !keyed && (args.length > 1 || (args.length === 1 && args[0] !== '--guide'))) stop('쓰는 법: pnpm start [--guide]\n--guide: 처음 켰을 때의 안내를 다시 본다\n켜지 않고 짓기만: pnpm build:screens (화면) · pnpm build:docs (문서)')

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
} else if (keyed) {
  require('./key-cli.ts')
    .main(args)
    .then(
      function (code) {
        process.exit(code)
      },
      function (e) {
        console.error(e && e.name === 'DbStop' ? e.message : '멈췄다: ' + (e && e.message))
        process.exit(1)
      },
    )
} else {
  if (process.platform !== 'darwin' && process.platform !== 'win32') console.log('아직 시험하지 않은 운영체제다 (' + process.platform + '). 이어 간다')
  require('./run.ts')
}
