# FAQ

[한국어](./ko/faq.md) · [Get started](./get-started.md)

- [It does not start](#it-does-not-start)
- [Your data](#your-data)
- [Updating](#updating)
- [The screens](#the-screens)
- [Other questions](#other-questions)

## It does not start

Look for the text in your terminal. The messages are in Korean.

| Message | Why, and what to do |
|---|---|
| `Node 24 이상이 있어야 한다` | Your Node.js is too old. Install a newer one, **open a new terminal**, and try again |
| `필요한 꾸러미가 아직 깔려 있지 않다` | Packages are missing. Run `pnpm install` in the `madeleine` folder first |
| `이미 켜져 있다` | It is already running in another terminal. Open the address shown with the message |
| `번호 19130(화면)를 다른 프로그램이 쓰고 있다` | Another program uses the port. Stop that program, or [change the port](#how-do-i-change-the-port) |
| `다른 프로그램의 폴더가 이미 있다` | There is another folder named `~/.madeleine`. It was not touched. Rename it, or give another empty folder with the environment variable `MADELEINE_DATA_DIR` |
| `켜져 있는 동안에는 화면을 짓지 않는다` | You ran `pnpm build:screens` while the app is on. Stop it with `Ctrl+C` first, or just run `pnpm start`, which builds too |
| `새 판이 꾸러미를 바꿨다` | You pulled a new version that changed the packages. Run `pnpm install`, then start again |
| `내장 DB가 이미 켜져 있다` | The database is in use. If you have just stopped the app, wait a few seconds. Do not delete the `db.lock` file: two programs could then open the data together and damage it |

If yours is not here, open an [issue](https://github.com/poetheine/madeleine/issues) with the text from the terminal and your operating system.

### The screen says a key is needed

Open the `#k=…` address from the terminal where the app is running, in this browser. If it is older than 10 minutes or was used already, run `pnpm open` in the `madeleine` folder for a new one. Use the `127.0.0.1` address, not `localhost`: the two keep separate keys.

Once you set a password, a new browser shows a sign-in form here instead, and you do not need the terminal. See [How do I set a password?](#how-do-i-set-a-password)

### How do I set a password?

You do not have to. A password lets you sign in from another browser without the terminal.

1. In a browser that is already open to the app, press the gear at the bottom of the bar on the left, and choose `로그인 설정` (sign-in settings). The first browser you open also asks once: `비밀번호를 정해 둘까요?` (set a password?).
2. Press `비밀번호 정하기` (set a password), type at least 10 characters, type the same again in the second box, and press `정하기` (set).

From then on:

- A new browser shows a sign-in form. It is in Korean or English, by the language of the browser. `이 브라우저에서 계속 로그인` (stay signed in on this browser) is on. With it, you are not asked again until that browser goes unused for 30 days. On a borrowed computer turn it off: you are then signed out when you close the browser, or after 12 hours at the latest.
- Starting the app no longer prints a one-time address. `pnpm open` still makes one.
- The gear menu has `로그아웃` (sign out). `로그인 설정` also signs out all your other browsers, and changes or removes the password.

After five wrong tries, signing in with the password rests for 30 seconds, and longer each time, up to 15 minutes. Browsers that are already signed in keep working, and so does the address from `pnpm open`.

The password opens the app. It does not lock your data files, and there is no user name because there is no account. If a sign-in form appears when you did not expect it, check that Madeleine is the program running on that port before you type.

### I forgot the password

Run `pnpm open` in the `madeleine` folder and open the address it prints. Within 10 minutes, choose `로그인 설정` in the gear menu of that browser. There you can press `비밀번호 바꾸기` (change) or `비밀번호 지우기` (remove) without the old password. Your data stays as it is.

If someone else may know the password, run `pnpm key --reset` instead. It removes the password, signs out every browser and replaces the agent key. Then start again with `pnpm open`.

### How do I change the port?

Write this in `~/.madeleine/config.json` and start again. Create the file if it is not there.

```json
{ "port": 19140 }
```

The API uses the next number (`19141`). The address changes, so unfinished text that was only in the browser does not follow.

**Two data folders in one browser.** If you start the app with [another data folder](./your-data.md#use-another-place) on the same port, signing in there signs this browser out of the first folder. To keep both signed in, write a different port in the `config.json` of the other folder, or open it in another browser profile.

### The install warns about `@esbuild-kit`

You can ignore it. A development tool uses those packages internally, and the running app does not.

## Your data

### Where is it saved?

In `.madeleine`, a hidden folder in your home folder.

| System | Place | How to open it |
|---|---|---|
| macOS | `~/.madeleine` | run `open ~/.madeleine` in the terminal |
| Windows | `%USERPROFILE%\.madeleine` | paste it into the address bar of File Explorer |

[Where your data lives](./your-data.md) lists what is inside.

### Does anything leave my computer?

The app does not send your data anywhere by itself. There is nothing to sign up for and no account; the password you can set stays on this computer, as a hash. The internet is used to install and update, and when you press something that leads outside. A saved link opens its site, and looking up a keyword on Google, Wikipedia or GitHub sends that word there.

### Can I check that myself?

Yes, and we suggest that you check instead of trusting us.

**What leaves the browser**

1. Open the home and the developer tools (`⌥⌘I` on macOS, `F12` on Windows).
2. Choose the `Network` tab and reload the page.
3. Keep a memo, move between screens, and watch the list. Every address should be `127.0.0.1:19130`. Requests of your browser extensions may be mixed in, so a private window shows it more clearly.

**What leaves the API server**

The developer tools do not show what a server sends. On macOS, look at the connections from another terminal window while the app is running.

```sh
lsof -nP -iTCP -a -c node
```

The lines of this app should be only ports `19130` and `19131` on `127.0.0.1`. Other programs that run on Node.js show up too. You see only the connections of that moment, so to be surer, read the code. The API server is in `apps/core-api`.

Nobody certifies that a program holds no harmful code. That is why all of the source is open, and you build it on your own computer.

### How do I back up?

Stop the app and copy the whole `.madeleine` folder. The password and the signed-in browsers are in it too, so [keep the copy where others cannot see it](./your-data.md#back-up). To go back, put that folder in its place while the app is stopped. There are no scheduled backups.

### Can I keep it in iCloud or Dropbox?

No. When several computers sync the database files, the data can be damaged. If the app recognizes a synced folder, it does not start and says why. Uploading **a backup you copied while the app was stopped** is fine.

### Can I move to another computer?

Stop the app on both computers and copy the `.madeleine` folder. We have checked that a copied folder opens on the same computer, but not moving between macOS and Windows. Keep the original until you have checked the new one.

### My memos do not show in another browser

Memos you kept with `남기기` (keep) move into the database and show in every browser. Text you are **still writing** is only in the browser you wrote it in. Memos kept while the app was off move when the app is running and you open the memo box in that browser.

### Is it safe to connect my manuscript folder?

Your manuscript is never edited. When you put the folder in `writing` in `config.json`, the app reads it, and the only file it changes there is the `manifest.json` of a book. It does that only after you press `고친 것을 파일에 적기` (write edits to the file) and confirm the fields that will change.

## Updating

### See what changes before you update

You can look at a new version first, without taking it. Run these in the `madeleine` folder, one at a time. The app can stay on until step 4.

**1. Ask for the news.** This only downloads it. The program you use and your data stay as they are.

```sh
git fetch
```

**2. Read what is new.**

```sh
git log HEAD..origin/main
```

- Nothing appears: you already have the newest version. You can stop here.
- Text appears: these are the changes, the newest version first. If the list fills the window, press the space bar to read on and `q` to leave.

**3. See if the database changes.**

```sh
git diff --stat HEAD...origin/main -- packages/db/migrations
```

- Nothing appears: the shape of the database stays the same.
- File names appear, such as `0024_label_scope.sql`: this version changes the database. It does so by itself at the first start, and after that an older version cannot open the data.

**4. Stop the app and copy your whole data folder.** Press `Ctrl+C` in the terminal where the app runs. Then follow [Back up](./your-data.md#back-up), with a new name for each copy. Do this even when the database does not change.

The app makes a copy of its own in `db-backups/`, but that one holds **only the database**, and it is made **only when the shape of the database changes**. Your books, documents, home cards, pages, personas and situations are files, and they are not in it. Only a copy of the folder keeps everything.

**5. Update**, as shown below. If you changed files of the program yourself, `git status --short` lists the ones you have not committed. Git may stop an update that touches the same files. It then leaves your changes as they are.

### How do I get a new version?

[Look at what changes and copy your data folder first](#see-what-changes-before-you-update). Then, with the app stopped, run this in the `madeleine` folder.

```sh
git pull
pnpm install
pnpm start
```

Your data carries over.

### Does an update change the database?

Some versions change the shape of the database. **Three have so far: the one that brought [situations](./situations.md) and the [bookshelf](./bookshelf.md), the one that brought [my pages](./pages.md), the password and more fields for books, and the one that gave books [labels of their own](./bookshelf.md#labels-and-shelves).** It changes by itself the first time you start the new version, and there is nothing for you to do.

- The database from just before the change is saved first, in `db-backups/` in your data folder. The terminal shows a line with `먼저 백업했다` (backed up first) and the place of the file. If the backup cannot be made, nothing is changed and the app does not start.
- **Once changed, the data does not open in an older version.** An older version stops without touching it. To go back to an older version, take the data back too, as shown below.

### I want to go back after an update

Stop the app, and take the program and the database back together. Run this in the `madeleine` folder.

```sh
git switch --detach ORIG_HEAD
pnpm install
pnpm restore
pnpm start
```

- `ORIG_HEAD` is the version just before your last update. If you have run `git pull` again or used other Git commands since, it may point somewhere else. Then find the version in `git log` and use its number instead.
- `pnpm restore` lists the backups with their times. Choose the one from the time of the update by its number. Pressing only Enter leaves everything as it is.
- To use the new version again later, stop the app, run `git switch main`, and [update](#how-do-i-get-a-new-version).

**What you saved after the update is not in the data you go back to.** It is not deleted. It stays in a folder named `db.before-restore-<time>`. Only `db/` goes back. Book files, documents, home cards, pages and the password stay as they are.

If you run only `pnpm restore` and start the new version, the database you went back to changes to the new shape again. Do that when you want to keep the new version and take only the data back to before the update.

Backups are made only when the shape of the database changes. If that never happened, you see `백업이 없다` (no backup).

### It says `자료를 더 새 판이 만들었다`

A newer version made this data, and you started an older one. The data is unchanged. Get the newer version again and start it. To use the older version, [take the data back too](#i-want-to-go-back-after-an-update).

### It says `더 새 버전의 앱이 정리한 자료 폴더다`

A newer version arranged your data folder in a way this version does not know. Nothing was changed. Get the newer version and start it. To use the older version, start it with the copy of the folder you made before the update.

If it says `자료 폴더의 구조 번호를 읽지 못했다`, the file `layout.json` in the data folder is damaged or was edited. Nothing was changed here either. Put back what it said before, or take the same file from a copy of the folder. Do not delete it to get past the message.

## The screens

### Can the docs always open in Korean (or English)?

Add `docsLanguage` to `~/.madeleine/config.json`, and start again:

```json
{ "docsLanguage": "ko" }
```

Then `/docs/`, the docs button in the app and the address shown at start use that language. Without it, your browser's language decides. You can still switch language at the top of any page. Use `"en"` for English.

### I edited a page in `docs/`. How do I see it?

Run `pnpm build:docs`, and reload the page. The app can stay on. `pnpm start` also builds the docs when a page has changed.

### It says `문서를 짓지 못했다`

The app still starts, with the docs from before (or without docs). The lines under the message say why. Usually one page in `docs/madeleine/` cannot be built: for example a line that starts with `<script>`, or a tag that is not closed. Fix the page, and run `pnpm build:docs`. What you write in `docs/madeleine/` is shown as text and never runs as code. Links to other folders (symbolic links) and files named like `[x].md` are skipped, and the build says how many.

### It says `앱 서버에 닿지 못합니다`

This means "the app server cannot be reached". The page is still open, but the app has stopped. You may see it after closing the terminal window the app was started in, or after restarting the computer. What you saved is still there.

1. Open a terminal, and run `pnpm start` in the `madeleine` folder.
2. When the app has started, press `다시 닿아 보기` (try to reach it again) on the page.

If you reload the page while the app is off, you see your browser's own connection error instead. Start the app, then reload. If it does not start, look for [the text in your terminal](#it-does-not-start). If this happens often, see [Start at login](./start-at-login.md).

### It asks whether I am signed in when I press a Brunch link

Brunch is a Korean site where people publish their writing. Opening a post there without signing in adds to its view count, so the app asks first. That way you do not change the count of your own post by checking it. `열기` (open) opens it in a new tab, and `취소` (cancel) does not. The app does not know whether you are signed in and does not remember your answer, so it asks each time. To stop it, press the gear at the bottom of the bar on the left and turn off `브런치 링크를 열기 전에 묻기` (ask before opening Brunch links). This is remembered in that browser. Links to other sites open without a question.

### Are there English screens?

Not yet. The screens are in Korean only, except the sign-in form, which follows the language of your browser.

### A home card is waiting for me to confirm it

When a home card file is changed outside the app, the app asks once. Accept it if you made the change, or go back to the earlier card if you did not.

### A card shows a reason instead of its content

A field in the card file is wrong. The other cards are still drawn. Run `pnpm schema:check` in the `madeleine` folder to see which file and which field.

### Can I open it on my phone?

Not yet. Every server listens on `127.0.0.1` only, so it opens only on the computer it runs on.

## Other questions

### Which operating systems work?

It is checked mainly on macOS. On Windows we have checked that it installs, starts, and keeps your data after a restart. Linux is untested.

### How do I remove it completely?

Delete the `madeleine` folder you cloned and the `.madeleine` folder. Deleting the second one deletes everything you saved. Nothing is installed anywhere else.

### Can it start when I turn on my computer?

Yes. [Start at login](./start-at-login.md) shows how on macOS and Windows.

### I found a security problem

Please do not write it in an issue. Use [GitHub's private report form](https://github.com/poetheine/madeleine/security/advisories/new).
