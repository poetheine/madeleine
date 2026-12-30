# 로그인할 때 저절로 켜기

[English](../start-at-login.md) · [시작하기](./get-started.md) · [자주 묻는 것](./faq.md)

컴퓨터에 로그인하면 Madeleine이 함께 켜지게 하는 방법입니다. 하지 않아도 되고, 언제든 되돌릴 수 있습니다.

## 먼저 알아 둘 것

- `pnpm start`로 **한 번은 직접 켜 본 뒤에** 설정합니다. 첫 실행의 빌드와 DB 만들기를 눈으로 확인해 두는 편이 좋습니다.
- **앱이 늘 켜져 있게 됩니다.** 로그인할 때 켜 두어도 다른 사용자 계정은 열쇠 없이 자료에 닿지 못합니다. 같은 계정의 프로그램은 닿을 수 있습니다. 열쇠를 보여 줄 터미널이 없습니다. [비밀번호](./faq.md#비밀번호를-정하려면)를 정해 두면 화면에서 바로 로그인하므로 이렇게 쓸 때 편합니다. 정하지 않았다면 앱 폴더에서 `pnpm open`을 치고 나온 주소를 엽니다.
- 아래 명령은 모두 받은 `madeleine` 폴더 안에서 칩니다. 나중에 그 폴더를 옮기면 다시 설정해야 합니다.

## macOS

로그인할 때 프로그램을 띄우는 macOS의 기능(LaunchAgent)을 씁니다. 먼저 켜 둔 Madeleine이 있으면 `Ctrl+C`로 끕니다.

**켜기**

```sh
mkdir -p ~/Library/LaunchAgents
cat > ~/Library/LaunchAgents/madeleine.plist <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>madeleine</string>
  <key>ProgramArguments</key>
  <array>
    <string>$(node -p process.execPath)</string>
    <string>apps/core-api/start/start.cjs</string>
  </array>
  <key>WorkingDirectory</key><string>$PWD</string>
  <key>RunAtLoad</key><true/>
  <key>ExitTimeOut</key><integer>20</integer>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/madeleine.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/madeleine.log</string>
</dict>
</plist>
EOF
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/madeleine.plist
```

바로 켜지고, 다음 로그인부터는 저절로 켜집니다. 터미널 창이 없으므로 나온 글은 `~/Library/Logs/madeleine.log`에서 봅니다.

**지금 끄기와 다시 켜기**

```sh
launchctl bootout gui/$(id -u)/madeleine
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/madeleine.plist
```

첫 줄은 끄기, 둘째 줄은 다시 켜기입니다. 파일이 남아 있으므로 끈 뒤에도 다음 로그인에는 다시 켜집니다.

**설정 지우기**

```sh
launchctl bootout gui/$(id -u)/madeleine
rm ~/Library/LaunchAgents/madeleine.plist
```

저장한 자료는 그대로입니다.

Node.js를 새 버전으로 바꿨다면 설정을 지우고 다시 켭니다. 파일에 Node.js가 있던 자리가 적혀 있기 때문입니다.

## Windows

로그인할 때 시작 폴더에 있는 것을 실행하는 Windows의 기능을 씁니다. PowerShell에서 칩니다.

**켜기**

```powershell
$startup = [Environment]::GetFolderPath('Startup')
Set-Content -Encoding Default "$startup\madeleine.cmd" "@echo off`r`ncd /d `"$PWD`"`r`npnpm start"
```

다음에 로그인하면 터미널 창이 하나 열리고 그 안에서 켜집니다. 창을 최소화해 두면 됩니다. **끌 때는 그 창에서 `Ctrl+C`를 누릅니다.** 창을 바로 닫으면 하던 저장이 끊길 수 있습니다.

**설정 지우기**

```powershell
Remove-Item "$([Environment]::GetFolderPath('Startup'))\madeleine.cmd"
```

## 잘 되었는지 보기

컴퓨터에서 로그아웃했다가 다시 로그인한 뒤 http://127.0.0.1:19130 을 엽니다. 열쇠가 필요하다고 나오면 `madeleine` 폴더에서 `pnpm open`을 치고 나온 주소를 엽니다. 비밀번호를 물으면 로그인합니다. 아예 열리지 않으면 macOS는 위의 로그 파일을, Windows는 열린 터미널 창을 보고 [자주 묻는 것](./faq.md#켜지지-않습니다)에서 같은 글을 찾습니다.

## 업데이트할 때

켜 둔 앱을 먼저 끈 뒤 업데이트하고, 다시 켭니다.

```sh
git pull
pnpm install
```

## 자료 폴더를 옮겼다면

`MADELEINE_DATA_DIR`을 쓰고 있다면 저절로 켜질 때도 같은 값을 줘야 합니다. 빠뜨리면 빈 홈이 열립니다.

- macOS: 설정 파일의 마지막 `</dict>` 앞에 `<key>EnvironmentVariables</key><dict><key>MADELEINE_DATA_DIR</key><string>/절대/경로</string></dict>`를 더하고, 껐다가 다시 켭니다.
- Windows: `madeleine.cmd`의 `pnpm start` 앞줄에 `set "MADELEINE_DATA_DIR=D:\madeleine"`을 더합니다.
