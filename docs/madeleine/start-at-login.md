# Start at login

[한국어](./ko/start-at-login.md) · [Get started](./get-started.md) · [FAQ](./faq.md)

How to have Madeleine start when you log in to your computer. You do not need this, and you can undo it at any time.

## Before you do it

- Start it yourself with `pnpm start` **at least once** first, so that you see the first build and the creation of the database go well.
- **The app will be running all the time.** While it runs at login, other user accounts cannot reach your data without the key, but programs under your own account can. There is no terminal to show the key. With a [password](./faq.md#how-do-i-set-a-password) you sign in on the page, which is the easier way here. Without one, run `pnpm open` in the app folder and open the address it prints.
- Run all commands below in the `madeleine` folder you cloned. If you move that folder later, set this up again.

## macOS

This uses LaunchAgents, the way macOS starts programs at login. If Madeleine is running, stop it with `Ctrl+C` first.

**Turn it on**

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

It starts at once, and by itself from the next login. There is no terminal window, so its messages are in `~/Library/Logs/madeleine.log`.

**Stop it now, and start it again**

```sh
launchctl bootout gui/$(id -u)/madeleine
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/madeleine.plist
```

The first line stops it and the second starts it. The file stays, so it starts again at the next login even after you stop it.

**Remove it**

```sh
launchctl bootout gui/$(id -u)/madeleine
rm ~/Library/LaunchAgents/madeleine.plist
```

Your data stays as it is.

When you change to a new version of Node.js, remove this and turn it on again, because the file holds the place where Node.js was.

## Windows

This uses the Startup folder, whose contents Windows runs at login. Use PowerShell.

**Turn it on**

```powershell
$startup = [Environment]::GetFolderPath('Startup')
Set-Content -Encoding Default "$startup\madeleine.cmd" "@echo off`r`ncd /d `"$PWD`"`r`npnpm start"
```

At the next login a terminal window opens and the app runs in it. You can minimize the window. **To stop it, press `Ctrl+C` in that window.** Closing the window at once may cut off a save.

**Remove it**

```powershell
Remove-Item "$([Environment]::GetFolderPath('Startup'))\madeleine.cmd"
```

## See whether it works

Log out of the computer, log in again, and open http://127.0.0.1:19130. If the page asks for a key, run `pnpm open` in the `madeleine` folder and open the address it prints. If it asks for your password, sign in. If the page does not open, look at the log file above on macOS, or at the terminal window on Windows, and find the same message in the [FAQ](./faq.md#it-does-not-start).

## When you update

Stop the running app first, update, and start it again.

```sh
git pull
pnpm install
```

## If you moved the data folder

If you use `MADELEINE_DATA_DIR`, give the same value here too. Without it, an empty home opens.

- macOS: add `<key>EnvironmentVariables</key><dict><key>MADELEINE_DATA_DIR</key><string>/absolute/path</string></dict>` before the last `</dict>` in the file, then stop it and start it again.
- Windows: add the line `set "MADELEINE_DATA_DIR=D:\madeleine"` before `pnpm start` in `madeleine.cmd`.
