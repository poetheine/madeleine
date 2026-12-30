# Edit your files with other tools

[한국어](./ko/other-editors.md) · [Where your data lives](./your-data.md) · [FAQ](./faq.md)

Writing that does not depend on the database or the screens is kept by Madeleine as **ordinary files on your computer**. You can change the same file in Madeleine, in VS Code or Obsidian, or by asking an agent. Whichever you use, there is one original.

## What to edit where

Everything is in your [data folder](./your-data.md), `~/.madeleine`.

| Data | Format | Madeleine | Editors such as VS Code | Obsidian |
|---|---|---|---|---|
| Documents such as my context, `my-documents/` | Markdown | The document page | Good | Good |
| Characters, places, scenes, `sets/` | Markdown | The set page | Good | **Best.** The `[[links]]` between notes work |
| The list of posts in a book, `writing/books/` | JSON | Only the notes on posts | **Best** | Not suited |
| Home cards, `home/` | JSON | `고치기` (edit) on the home | **Best** | Not suited |
| Cards of [my pages](./pages.md), `free-pages/` | JSON | `고치기` (edit) on the page | **Best** | Not suited |
| Memos, keywords, links, bookshelf, `db/` | Database | Only here | **Do not open** | **Do not open** |

`db/` does not hold files for people to read. Changing it with an editor or another program can damage your data.

## When a change shows

| Data | After you save in the editor |
|---|---|
| Documents | Reload the home or the document page |
| Sets | Press `새로 보기` (refresh) on the set page |
| Books | Press `파일에서 다시 들이기` (read the files again) on the page of the book |
| Home cards, cards of my pages | An open home or page shows it by itself, unless you are editing it. There may be [cards that wait for you](./home-cards.md#cards-that-wait-for-you) |

You do not need to restart the app.

## When two places edit the same file

Madeleine checks whether the file changed after the screen read it. **If it did, it stops instead of writing over it.**

- **Documents:** it shows your text and the text now in the file, and lets you choose.
- **Sets and home cards:** it does not save, and says that the file changed in the meantime. Read it again, then edit.
- **Books:** reading the files again stops while there are edits not yet written to the file.

**The other direction depends on your editor.** If a file is open in the editor while you save in Madeleine, the editor may save its old text over it. When the editor says that the file has changed, load the new text first. Editing in one place at a time is the safest.

## VS Code

VS Code can gather separate folders in one window (a workspace). Gather only the folders you edit and leave out `db/`, so that you do not open it by mistake. Save this as `madeleine.code-workspace` and open it with VS Code. Change `/path/to` to your home folder (`/Users/<name>` on macOS, `C:/Users/<name>` on Windows).

```json
{
  "folders": [
    { "name": "Documents", "path": "/path/to/.madeleine/my-documents" },
    { "name": "Sets", "path": "/path/to/.madeleine/sets" },
    { "name": "Books", "path": "/path/to/.madeleine/writing" },
    { "name": "Home cards", "path": "/path/to/.madeleine/home" }
  ]
}
```

The folder of something you have not used yet may not exist. List only those that do.

**Suggestions for home cards:** write `$schema` at the top of a card file, and an editor that knows JSON Schema shows the fields you can use and marks mistakes. Change the address to the place of the repository you cloned.

```json
{
  "$schema": "file:///path/to/madeleine/schemas/home-cards.schema.json",
  "persona": "ceo",
  "cards": []
}
```

## Obsidian

Obsidian opens one folder as a vault. **Open `sets/` or `my-documents/` as the vault.** Do not open all of `.madeleine`, because the database folder would be in the vault too.

- If the window for choosing a folder does not show hidden folders, press `⌘⇧.` on macOS, or turn on hidden items in the View menu of File Explorer on Windows.
- Madeleine skips the `.obsidian` folder that Obsidian makes.
- Madeleine reads the fields at the top of a set note (`type`, `name`, `knowers` and so on). If you rename or delete them, the card may not show. The body is yours to write freely.
- Do not bring in outside folders with symbolic links. Madeleine does not read notes that are links.

You do not have to move an Obsidian vault you already use. Save the `obsidian://` address of a note as a link, and one keyword can gather notes from different vaults.

## Editors with an agent inside

When you edit with an agent such as Claude Code, or an editor that has one, look at two things.

1. **Open the agent in the `madeleine` repository you cloned.** The guide with the rules (`AGENTS.md`) is there. If you open `~/.madeleine` itself, the agent does not see that guide. If you have to work in the data folder, ask the agent to read `AGENTS.md` of the repository first.
2. **Text the agent reads may go to the company that makes it.** Completion features may send open files too. Look at the settings of your editor before you open folders with private writing, such as your documents.

[Start with an agent](./start-with-an-agent.md) has more.

## For any editor

- Save text as **UTF-8**.
- Be careful with the names of files and folders. The name of a document may have only lowercase letters, numbers and `-`, and has to end in `.md`.
- Do not change the `key` of a post or the `id` of a card. Other things are tied to them.
- Folders that start with a dot (`.confirmed`, `.backups`) belong to the app. Do not edit them.
- **The app keeps no earlier copy of what you change in an editor.** Before a big change, copy the file or make a [backup](./your-data.md#back-up).
