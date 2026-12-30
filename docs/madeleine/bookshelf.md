# Bookshelf

[한국어](./ko/bookshelf.md) · [Gliam](./gliam.md) · [Where your data lives](./your-data.md)

The bookshelf is **a list of the books you have read and are reading**. For each book you write down where it stands, how far you have read, and where the notes you took are.

Switch the persona to **작가** (writer), and `책장` (bookshelf) is in the bar on the left. `책` (books) above it is for the books you write, and `책장` is for the books you read. The two are not connected.

## Add a book

1. Press `책 더하기` (add a book). Once there is a book, press `+ 새로` (new) next to the search box.
2. Type the title. **The title is the only field you have to fill in.**
3. Press `저장` (save).

| Field | What to write |
|---|---|
| 제목 (title), 지은이 (author), 번역가 (translator), 출판사 (publisher) | Up to 200 characters each |
| 읽기 (reading) | `읽는 중` (reading) or `다 읽음` (finished). A new book starts as `다 읽음` |
| 레이블 (labels) | The labels you made in `설정…` (settings). Without any, a new book does not have this field |
| 꽂힌 곳 (where it stands) | Words that make sense to you, such as "living room, second shelf" |
| 쪽수 (pages), 지금 쪽 (current page) | Fill in both for a book you are reading, and the list shows the percentage. The current page cannot be larger than the pages |
| 다 읽은 때 (finished on) | As much as you know. `2026`, `2026-05` and `2026-05-16` all work |
| 메모 (note) | Up to 500 characters |
| 예제 파일 (example files) | The addresses of files that come with the book. One on each line, up to five. Explained [below](#example-files) |
| 노트의 주소 (address of your notes) | Explained [below](#the-address-of-your-notes) |

## Find and edit

The list is in order of title. The box at the top searches titles, authors, translators, publishers and labels. It does not search notes, addresses or where a book stands.

Press a row, and the book opens in the side panel. Press `고치기` (edit), make your change, and press `저장` (save). `지우기` (delete) shows while you are editing. A deleted book goes to the trash at the bottom of the bar, and you can bring it back from there.

## List or spines

Press `목록` (list) or `책장` (bookshelf) next to the name of the page. `책장` stands the books up by their spines, with a shelf for each label. A book with several labels stands on the shelf that has the most books. A book you are reading leans at the end of its shelf. Books that your search does not match fade, and stay where they are.

The app draws the spines from what you wrote. It does not fetch covers. A book with more pages is thicker.

Choose what a spine says under `책장` in `설정…` (settings) in the gear menu:

- `제목만` (title only), `제목과 지은이` (title and author) or `제목과 출판사` (title and publisher). The author or the publisher shows only on books that have one
- `무늬 넣기` (add patterns). With patterns, some books show only the title

This is kept in that browser only.

## The address of your notes

Leave what you wrote about a book where you wrote it, and put **only the address of that note** here. A button that opens the note then shows under `이 책에서 남긴 것` (what you kept from this book).

| Address you can use | Button |
|---|---|
| A web address that starts with `https://…` | `열기 ↗` (open) |
| The address of a note copied from Obsidian. It starts with `obsidian://open?…` | `Obsidian에서 열기` (open in Obsidian) |

- The note opens only when you press the button. The app does not read the note, and it does not fetch a title or a preview.
- File paths and addresses of other apps are not saved. An address longer than 2,000 characters is not saved either. Korean letters become long in an address, so a note with a very long name and folder can go over it.
- If you rename or move the note, change the address yourself. The app does not know that it moved.

## Example files

Some books come with code or files to follow along. Write where they are, and a button for each shows under `예제 파일`.

| Address you can use | Button |
|---|---|
| A web address, such as the repository of the book | `열기 ↗` (open) |
| The address of a file or folder for VS Code, `vscode://file/…`. Leave out the `/` at the end of a folder | `VS Code에서 열기` (open in VS Code) |
| The address of a note copied from Obsidian | `Obsidian에서 열기` (open in Obsidian) |

- It opens only when you press the button. The app does not read the files or check that they are there.
- Do not write an address that holds a sign-in, or a download address that expires. An address you delete stays in the history of edits and in backups.
- **Read a folder you downloaded before you tell VS Code that you trust it.** Someone else wrote that code, and a trusted folder can run tasks and settings of its own. VS Code asks when you open a new folder. It does not ask if the folder is inside one you already trust, so keep downloads somewhere else.

## Where it is kept

The list is in the database (`db/`) in your [data folder](./your-data.md), so it is included when you back up that folder. **The notes are not.** Back them up where you keep them.

Books in the trash, and the values from before an edit, stay in the database. Deleting a book does not touch your note.

## Not there yet

- Reading the text of your notes inside the app
- Looking up covers or book details
- Choosing which shelf a book stands on, or the order of the shelves
- Importing a list of books from another service
- Showing books on a home card, or putting them in a [situation](./situations.md)
