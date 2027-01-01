# Personas

[한국어](./ko/personas.md) · [Situations](./situations.md) · [Home cards](./home-cards.md) · [Where your data lives](./your-data.md)

A persona is **a role you play**, such as CEO, writer or parent. Change it, and the home, the menu and the memos change with it. The app comes with three, and you can make your own.

## What changes

| | When you change persona |
|---|---|
| Home | The cards you put on that home. Each persona has a home of its own |
| Menu | The bar and the panel on the left. The writer has books and the bookshelf, the parent has meals. A persona you made has `오늘` (today), keywords and links |
| My pages | The [pages](./pages.md) you made in that persona |
| Memos | The memos you kept as that persona |
| Search | Keywords and links meant only for another persona do not come up |
| Session records | The sessions of the [folders linked to that persona](./sessions.md#folders-and-personas). The CEO sees all of them |

Keywords, links and labels are not split. There is one list, and the keyword and link screens show all of it in every persona. What differs is **how they are gathered**:

- **By cards.** Put a card for one keyword and its links on the home of a gardener, and a different one on the home of the CEO. In the [file](./home-cards.md#in-the-file) you can also gather links by label.
- **By who sees it.** Open a keyword or a link and choose under `보이는 페르소나` (personas that see it). Then only the search of those personas finds it. If you choose none, all of them do. A link with none chosen follows its keywords. The cards on the writer's home follow this choice too. The cards on other homes do not.

A persona is not an account or a lock. It decides what you see first, not who may see it.

## Persona or situation?

If it has an end, make a [situation](./situations.md). If it has no end, make a persona. "Spring market" is over after the market, so it is a situation: you put links and keywords in it, and put it away afterwards. "Gardener" goes on, so it is a persona: it has memos of its own and stays in the menu. You can start a situation from a persona you made. If all you want is another board of cards, make a [page](./pages.md) instead.

## Make one

1. Press the gear at the bottom of the bar on the left, and choose `페르소나 관리` (manage personas).
2. Press `새 페르소나…` (new persona), type a name of up to 40 characters, and press `만들기` (make).
3. Its home opens at once, with a memo box and two cards: the keywords you changed last, and the links you saved last.

Press `고치기` (edit) there to move and add [cards](./home-cards.md), as on any home. From then on you find the persona under the badge at the top of the bar.

## Change the name, the badge and the color

On `페르소나 관리`, press the persona in the list. Change `이름` (name), `배지` (badge) or `색` (color), and press `바꾸기` (change). A badge has up to two characters. If you leave it empty, the first letter of the name is used.

The three personas of the app keep their names and colors. You can turn them off.

## Turn off, order, and the first one

The list on the same screen decides what the badge menu shows. Press `저장` (save) when you are done.

- The checkbox shows or hides a persona in the menu. At least one stays on
- Drag the handle (≡) to change the order. With the keyboard, focus the handle and press ↑ or ↓
- `기본` (default) is the persona that opens first

Turning one off removes nothing. Turn it on again, and everything is where it was.

## What stays when you delete one

**Only a persona you made, and only after you turn it off and save, can be deleted.** Press `지우기…` (delete). It first shows what goes and what stays, and deletes when you press `지우기`.

| | |
|---|---|
| Gone from the screen | the persona, its home and its pages |
| Kept | its name and cards, its pages and their cards, its memos, the session folders linked to it, and the keywords and links that only it could see |

Press `되돌리기` (bring back) under `지운 것` (deleted) on the same screen, and all of it is connected again. The persona comes back turned off.

No button removes the files. If you do not want to keep the name and the cards, delete these files yourself in the [data folder](./your-data.md). **Files deleted this way cannot be brought back.** `<id>` looks like `p-7f3k2a9c`. Open a file in `personas/`, and `label` tells you which one it is.

- `personas/<id>.json`: the name, the badge and the color
- `home/<id>.json`: the cards you changed. If you never changed them, there is no such file

Earlier cards may also be left in `home/.backups/`. The memos are in the database.

## Files and backups

There is one file for each persona you made, in `personas/` in your data folder. A copy of the whole folder includes them, and a new version of the app does not change them. Whether a persona is on, the order and the default are in the database, so **copy the whole folder, not only `personas/`**.

The easiest place to change one is the screen. You can also edit the file by hand. Opening the badge menu reads the files again. The app is young, so the fields in it may still change. A file with a mistake is left out, and `페르소나 관리` says why.

## With a coding agent

The guide in the repository tells agents to read or change persona files only when you ask. That is a request, not a lock. The text an agent reads may go to the company that makes the agent.

## Not there yet

- Choosing which screens a persona you made has in its menu
- Changing the names of the three personas of the app
- Turning a persona into a situation, or the other way round
- Removing the files on screen
