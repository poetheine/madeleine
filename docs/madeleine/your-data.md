# Where your data lives

[한국어](./ko/your-data.md) · [Get started](./get-started.md) · [FAQ](./faq.md)

Everything you save is in one hidden folder in your home folder, **`~/.madeleine`** (`%USERPROFILE%\.madeleine` on Windows). Deleting the repository or cloning it again does not change it.

## Inside the folder

| Place | What | May I edit it by hand? |
|---|---|---|
| `db/` | memos, keywords, links, labels, the [bookshelf](./bookshelf.md), meals, family, session folders, which personas are on and in what order, and which situation holds what. Notes on a book edited on screen are here too, until you write them to the file | No. These are database files |
| `writing/books/` | books made in the app. One folder and one `manifest.json` for each | Yes. Then press `파일에서 다시 들이기` (read the files again) on screen |
| `sets/` | notes on characters, places and scenes, in Markdown | Yes. You can open them in Obsidian |
| `my-documents/` | documents such as my context, in Markdown | Yes |
| `home/` | the home cards you changed, in JSON | Yes. See [Home cards](./home-cards.md) |
| `card-images/` | pictures you put behind [cards](./home-cards.md#use-your-own-picture). It is there only if you made it | Yes. If you replace a picture, the card waits for you to confirm it. **A copy of the whole folder includes the pictures** |
| `free-pages/` | the [pages](./pages.md) you made, in JSON. A file with the name and the order, and a folder with the cards, for each. A page you put away on screen stays here, so you can bring it back | Yes. See [The files](./pages.md#the-files) |
| `personas/` | the [personas](./personas.md) you made: a name, a badge and a color, in JSON. One file for each. A persona you delete on screen stays here, so you can bring it back | Yes. Then reload the page. Its home is `home/<id>.json` |
| `situations/` | the [situations](./situations.md) you made: a name, a badge, and whether each is put away or deleted, in JSON. One file for each. A situation you delete on screen stays here, so you can bring it back | Yes. Its home is `home/<id>.json` and its document is `my-documents/<id>.md` |
| `keys/` | which browsers are signed in and your [password](./faq.md#how-do-i-set-a-password), as hashes, and the key that agents use, as it is. The copies the app makes by itself do not include it. **A copy of the whole folder does** | No. Use `로그인 설정` (sign-in settings), `pnpm open` or `pnpm key --reset` |
| `layout.json` | a number that says how this folder is arranged. An older version of the app reads it and stops, instead of taking a newer folder for an empty one | No |
| `config.json` | the port, your manuscript folder, the docs language and session records, optional | Yes. Start the app again afterwards |

[Edit your files with other tools](./other-editors.md) shows how to do it in VS Code or Obsidian.

The app keeps earlier versions in the same folder.

| Place | When | How many |
|---|---|---|
| `db-backups/` | just before a new version changes the shape of the database | up to the last three changes |
| `my-documents-backups/` | just before a document is saved. Ticking a to-do on a card does not add one | 10 for each document |
| `home/.backups/` | just before the home is saved on screen | 20 for each persona or situation |
| `free-pages/<id>/.backups/` | just before a page is saved on screen | 20 for each page |
| `writing-backups/` | just before `고친 것을 파일에 적기` (write edits to the file) | 10 for each book |

When you go back with `pnpm restore`, the database from before that is kept in a folder named `db.before-restore-<time>`. It is not deleted by itself. Delete it when you no longer need it.

Text you deleted stays in these files for a while. If you do not want that, delete those files yourself.

## What is in the repository

The default homes, the three personas that come with the app and the rules for cards are part of the app, not your data, so they are in `schemas/` in the repository you cloned. A copy of `.madeleine` does not include them, and cloning the repository again brings them back.

If you changed `schemas/` or the code yourself, commit that to your own Git repository to keep it. If you only want your own home, edit the [home card](./home-cards.md) files instead of `schemas/`. They are inside `.madeleine` and are backed up with it.

## What is only in the browser

- Text you are **still writing**, before you press `남기기` (keep) or `저장` (save)
- Memos kept while the app was off. They move into `db/` when the app is running and you open the memo box in that browser
- Screen settings, such as `홈을 집중 모드로 시작` (start the home in focus mode)

These do not come along when you copy the folder, and they are gone when you clear the site data of the browser.

## Back up

1. Stop the app with `Ctrl+C` in the terminal. A copy made while it is running may hold a broken database.
2. Copy the whole `.madeleine` folder.

macOS:

```sh
cp -R ~/.madeleine ~/Documents/madeleine-backup
```

Windows (PowerShell):

```powershell
Copy-Item -Recurse "$HOME\.madeleine" "$HOME\Documents\madeleine-backup"
```

If a backup with that name is already there, use another name. Backups are not encrypted, so do not keep them where others can see them. The copy also holds `keys/`: the key for agents, and a hash that can be used to guess a weak password.

## Go back to a backup

1. Stop the app.
2. Do not delete the current `.madeleine` folder. Rename it, for example to `.madeleine-old`.
3. Copy your backup into its place, with the name `.madeleine`.
4. Run `pnpm start` and check.

**The password goes back too**, to the one you had when you made the copy, or to none. If you do not remember it, use `pnpm open`. `pnpm restore` does not change it.

To take back only the database after an update, use `pnpm restore`. See the [FAQ](./faq.md#i-want-to-go-back-after-an-update).

## Move to another computer

1. Stop the app on both computers.
2. [Install](./get-started.md#2-install-and-start) Madeleine on the new one, but do not run `pnpm start` yet.
3. Copy the `.madeleine` folder into the home folder of the new computer.
4. If `writing` in `config.json` names your manuscript folder, change it to the place on the new computer.
5. Run `pnpm start` and check. Do not delete the original folder before that.

Your password comes along, so you sign in with the same one. Without a password, run `pnpm open` on the new computer and open the address it prints. If you want a new key for agents there, run `pnpm key --reset`; that also removes the password.

We have not checked moving between macOS and Windows. Two computers cannot share one folder.

## Use another place

Give an **absolute path** in the environment variable `MADELEINE_DATA_DIR` when you start the app.

```sh
MADELEINE_DATA_DIR=/Volumes/work/madeleine pnpm start
```

```powershell
$env:MADELEINE_DATA_DIR = "D:\madeleine"; pnpm start
```

- Give the same value every time. Without it, the app looks at `~/.madeleine`.
- Give it to `pnpm restore` too.
- It cannot be in an iCloud Drive, Dropbox, OneDrive or Google Drive folder.

## Who can read it

- The app does not send your data anywhere, and it stops other websites from calling its API.
- **Until you set a password, each start makes a one-time key.** On the first start, the address next to `열기` (open) ends in `#k=…`; later starts print it under `새 브라우저` (new browser). Open it once, within 10 minutes, in the browser you use. That browser then opens the app at the plain address until it goes unused for 30 days. For another browser, run `pnpm open` for a new address. Without the key or the password the app gives out no data, so other user accounts on this computer and programs in containers cannot read your data. **It does not stop programs running under your own user account** (they can read the data folder directly) **or browser extensions that can read every site.** If someone may have seen a key, run `pnpm key --reset`: every browser and the agent key stop working at once. The data is not encrypted.
- **With a [password](./faq.md#how-do-i-set-a-password), a new browser signs in on a form instead.** The password opens the app; it does not lock the files in this folder. Do not reuse a password from somewhere else.
- On Windows the key files are not yet limited to your user account. Do not run the app on a Windows computer that other accounts use.
- If you open this folder with a coding agent, the text it reads may go to the company that makes the agent.
