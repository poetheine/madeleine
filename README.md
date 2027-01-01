# Madeleine

[한국어](README.ko.md)

**A local-first workspace that points at things where they are, so you can find them again, instead of importing them.** A React web app and a Hono API run on `127.0.0.1`. The data is in PGlite and in your own files.

- **Your data stays on your computer.** There is nothing to sign up for and no account, and the app never sends your data out on its own. Set a password if you want to sign in from another browser.
- **One place to find things again.** Save URLs and keywords, and they gather on the cards of your home.
- **A home for each role you play.** Change persona, and the cards, the menu and the memos change. You can [make your own](docs/madeleine/personas.md), and add [pages](docs/madeleine/pages.md) of cards to any of them.
- **Only what one piece of work needs.** Make a situation, put links and keywords in it, and put it away when you are done.
- **Gliam, a place to write a book.** See the list of posts next to your characters, places and scenes, straight from your own files.
- **Screens are JSON files.** Drag a card or edit the file by hand: the same file changes. Each card can have [a look of its own](docs/madeleine/home-cards.md#give-a-card-a-look), with your colors or your picture.

**This is an early version.** The screens are in Korean only for now. It is checked mainly on macOS. On Windows we have checked that it installs, starts, and keeps your data after a restart. Linux is untested.

**It is young, and things still change**, including the shape of the database and the files it keeps for homes, pages, personas and situations. We suggest that you do not let it update by itself. Before you take a new version, [see what it changes](docs/madeleine/faq.md#see-what-changes-before-you-update) and copy your `~/.madeleine` folder.

**Docs:** [Get started](docs/madeleine/get-started.md) · [Start with an agent](docs/madeleine/start-with-an-agent.md) · [Ideas](docs/madeleine/concepts.md) · [Where your data lives](docs/madeleine/your-data.md) · [Other editors](docs/madeleine/other-editors.md) · [Personas](docs/madeleine/personas.md) · [Situations](docs/madeleine/situations.md) · [Home cards](docs/madeleine/home-cards.md) · [My pages](docs/madeleine/pages.md) · [Gliam](docs/madeleine/gliam.md) · [Bookshelf](docs/madeleine/bookshelf.md) · [Mixing UI libraries](docs/madeleine/mixing-ui-libraries.md) · [FAQ](docs/madeleine/faq.md)

## Tech stack

| Area | Technology |
|---|---|
| Language, runtime | TypeScript 7, Node.js 24 |
| Web | React 19, React Router 8, Vite 8 |
| UI | [Vaadin](https://vaadin.com/docs/latest/components) web components 25, through a Ligand adapter |
| API | Hono 4 |
| Database | PGlite 0.6, Drizzle ORM |
| Screen declarations | JSON, JSON Schema |
| Repository | pnpm workspace monorepo, Vitest 5 |

## Getting started

### Prerequisites

| What | Version or condition |
|---|---|
| [Node.js](https://nodejs.org) | 24 or later |
| [pnpm](https://pnpm.io/installation) | 11 |
| Git | to clone and update |
| Free ports | `19130` (web) and `19131` (API). [You can change them](#what-you-can-change) |

Docker, an external database and an environment file are not needed.

### Install and run

```sh
git clone https://github.com/poetheine/madeleine.git
cd madeleine
pnpm install
pnpm start
```

Open the `#k=…` address the terminal shows next to `열기` (open), once, within 10 minutes; after that **http://127.0.0.1:19130** opens directly in that browser. The first time, it asks if you want to set a password; you can choose `나중에` (later). Press `Ctrl+C` in the terminal to stop. The first start takes a few seconds longer, because it also builds the frontend and the docs, and runs the database migrations. The docs open at **http://127.0.0.1:19130/docs/**, in English or Korean by your browser.

| Command | What it does |
|---|---|
| `pnpm start` | builds what changed (the screens, then the docs) and starts |
| `pnpm build:screens` | builds the screens only, without starting. Stop the app first |
| `pnpm build:docs` | builds the docs only. It can run while the app is on; reload to see them |
| `pnpm open` | prints a new one-time address, for another browser or when you forgot the password |
| `pnpm key --reset` | signs out every browser, replaces the agent key and removes the password |
| `pnpm api <method> <path>` | calls the API with the agent key, without showing it (for scripts and agents) |
| `pnpm restore` | goes back to the database from before an update |

The install warns that two `@esbuild-kit` packages are no longer maintained. A development tool uses them internally, and you can ignore the warning.

### The first five minutes

1. Press `예시로 채운 홈 보기` (show a sample home) to see a filled home. It only shows the sample and saves nothing. The button is there only until you save something.
2. Paste a URL you want to see again into the memo box, and press `링크로 저장` (save as link). The link appears on a card.
3. Press `C` in the bar on the left, and switch to **Gliam · 작가** (writer). Open `책` (books) in the bar and press `예시 책 만들기` (make a sample book). A book and a set of characters are created as files.

## Where your data lives

Everything is in a hidden folder in your home folder, **`~/.madeleine`**. **Deleting this folder deletes your data.** Deleting the repository or cloning it again does not touch it.

| Place | What |
|---|---|
| `db/` | memos, keywords, links, labels, the bookshelf, meals, family, and notes on posts edited on screen |
| `writing/books/` | books made in the app, one `manifest.json` each |
| `sets/` | notes on characters, places and scenes. They are Markdown, so Obsidian opens them too |
| `my-documents/` | documents you write in the app, such as `my-context.md`. The version before each save goes to `my-documents-backups/` (the last ten) |
| `home/` | the home cards you changed |
| `free-pages/` | the [pages](docs/madeleine/pages.md) you made, and their cards |
| `personas/` | the names, badges and colors of the personas you made |
| `card-images/` | pictures for the [background of cards](docs/madeleine/home-cards.md#use-your-own-picture), if you made this folder |
| `situations/` | the names and badges of the situations you made |
| `keys/` | which browsers are signed in, the agent key, and the password as a hash |
| `config.json` | settings, optional |

When you press `남기기` (keep), a memo is saved in the browser first and then moved into `db/`. If the app was off, it moves the next time you open the memo box with the app running. Text you have not kept yet stays in that browser only.

### What you can change

Write only the fields you need in `~/.madeleine/config.json`, and start again.

```json
{ "port": 19140, "writing": "~/manuscripts" }
```

| What | Where |
|---|---|
| The port of the screens | `port` in `config.json`. The address changes with it, so unfinished text and memos not moved yet do not follow |
| A manuscript folder you already have | `writing` in `config.json`. Books made in the app still go to the data folder, not here |
| The place of the data folder | the environment variable `MADELEINE_DATA_DIR` at start. It cannot be a folder synced to other computers, such as iCloud |

### Back up, update, remove

- **Back up:** stop the app, then copy the whole `~/.madeleine` folder. The app does not make regular backups by itself.
- **Update:** [look and copy first](docs/madeleine/faq.md#see-what-changes-before-you-update), then `git pull`, `pnpm install`, `pnpm start`. Only when a new version changes the shape of the database does it keep a copy of the state before (the last three). Changed data does not open in an older version. To go back, [take the program and the data back together](docs/madeleine/faq.md#i-want-to-go-back-after-an-update). `pnpm restore` restores `db/` only.
- **Remove:** delete the cloned folder and `~/.madeleine`. Nothing is installed anywhere else.

## Writing a book: Gliam

A book is files. List the posts in `manifest.json`, press `파일에서 다시 들이기` (read the files again), and they show up. Notes you edit on screen go back into the file with `고친 것을 파일에 적기` (write edits to the file), which first shows every field that will change.

Put a manuscript folder you already have in `writing`, and its books are listed too. The only thing the app changes in that folder is the `manifest.json` of a book. **It never edits your manuscript.**

A **set** is the stage your characters stand on. Pick a scene and you see **what a character knows and does not know at that moment**. You can also interview the character at that point and keep the answers.

Posts and scenes can be seen as cards too, and you can write a memo beside the card of a post. The books you read go on a separate [bookshelf](docs/madeleine/bookshelf.md).

## Screens are files

The cards of the home are declared in JSON. Put this in `~/.madeleine/home/ceo.json` to get a card that counts the links you saved this week:

```json
{
  "persona": "ceo",
  "cards": [
    {
      "id": "links-this-week",
      "title": "Saved this week",
      "source": {
        "kind": "table",
        "table": "portal.links",
        "filter": [{ "field": "createdAt", "is": "week" }],
        "show": "count"
      }
    }
  ]
}
```

The card appears on the open home within a couple of seconds. Because it was changed outside the screen, the app asks you to confirm it once. Your file is laid over the default cards, so an update does not change it. A card with an error shows the reason in its own place, and the rest is still drawn. The fields you can use are in [schemas/README.md](schemas/README.md) (in Korean), and `pnpm schema:check` points at mistakes.

A **persona** (CEO, writer, parent) is a set of these declarations. Switching persona swaps the declarations and keeps the shell.

## Design

**Cue.** The unit of data is a pointer with a name. It stores where something is and what you call it, not the content. Today there are keywords and links.

**Ligand.** A screen declares fields and does not import input components. An adapter maps all eight field types to components, and an adapter with a missing type does not compile. Adapters for plain HTML and for [Vaadin](https://vaadin.com/docs/latest/components) are included.

```
 browser ──► web app (React, Vite)          127.0.0.1 only
               │  same-origin /api
               ▼
             API server (Hono, Node.js)     refuses other origins
               ├──► PGlite (Drizzle)        ~/.madeleine/db
               ├──► schemas/, home/         screen declarations
               └──► your files              read in place
```

| Folder | What |
|---|---|
| `apps/core`, `apps/core-api` | the web app and the API server |
| `apps/gliam` | the app for writing books |
| `packages/` | shared parts: shell, Ligand, database, icons |
| `schemas/` | the default screens and personas, with their JSON Schema |

To work on the code, run `pnpm api:dev` and `pnpm core:dev` in two terminals. Development uses a database of its own. Check your work with `pnpm typecheck` and `pnpm test`.

## Security

- Every server listens on `127.0.0.1` only. There are no accounts, because there is no remote access. A one-time address or a password (below) tells the app which browser is yours.
- The API checks `Host` and `Origin`, so another site open in your browser cannot call it.
- The app does not send your data anywhere by itself. When you click a link, your browser opens that site. [You can check this yourself](docs/madeleine/faq.md#can-i-check-that-myself).
- **Until you set a password, each start makes a one-time key.** On the first start, the address next to `열기` (open) ends in `#k=…`; later starts print it under `새 브라우저` (new browser). Open it once, within 10 minutes, in the browser you use. That browser then opens the app at the plain address until it goes unused for 30 days. For another browser, run `pnpm open` for a new address. Without the key or the password the app gives out no data, so other user accounts on this computer and programs in containers cannot read your data. **It does not stop programs running under your own user account** (they can read the data folder directly) **or browser extensions that can read every site.** If someone may have seen a key, run `pnpm key --reset`: every browser and the agent key stop working at once. The data is not encrypted.
- **A password is optional.** With one, a new browser signs in without the terminal, and starting the app no longer prints a one-time address. If you turn on `이 브라우저에서 계속 로그인` (stay signed in on this browser), you are not asked again until that browser goes unused for 30 days. If you turn it off, you are signed out when you close the browser, or after 12 hours at the latest. If you forget the password, open the address from `pnpm open` and set a new one. `pnpm key --reset` also removes the password. **The password opens the app; it does not lock your data files.** Programs running under your own user account can read the data folder directly. Do not reuse a password from somewhere else.
- On Windows the key files are not yet limited to your user account. Do not run the app on a Windows computer that other accounts use.
- Documents are handed only to the screen through the app's own API. A program that can open the file, a coding agent included, is not stopped.
- Text you delete from a document stays in `my-documents-backups/` for ten saves.
- If you open this folder or the data folder with a coding agent, the text it reads may go to the company that makes the agent.

## Not there yet

- Opening it from a phone or another computer, or syncing data between computers
- Scheduled backups, and deleting a book on screen
- Writing the manuscript inside the app, and seeing it laid out as a book
- Suggesting a type and labels for text you put in
- Making new kinds of lists (database tables) on screen
- Screens in English

## Help and contributions

Please report problems and questions as [issues](https://github.com/poetheine/madeleine/issues). Your operating system and the text from the terminal help a lot. **Issues are public, so do not paste anything from your data folder.**

Please do not report security vulnerabilities in an issue. Use [GitHub's private report form](https://github.com/poetheine/madeleine/security/advisories/new) instead.

We aim to respond as quickly as possible to problems with security or with data being handled unreliably. Other issues are handled depending on what they are about and where the project stands. Pull requests are not accepted yet.

## The name

Madeleine is named after the small cake in Marcel Proust's novel *In Search of Lost Time*. One bite of it, dipped in tea, calls up a childhood the narrator had forgotten. The cake holds no memory itself. It only calls one up, and so does a Cue in this project.

## License

[MIT](LICENSE). It covers the code, not the names and logos of Madeleine and Gliam. The public holidays on the calendar card (`holidays.json`) are from the Korea AeroSpace Administration and the Korean government, under the Korea Open Government License (KOGL) Type 1, which asks you to name the source.
