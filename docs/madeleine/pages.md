# My pages

[한국어](./ko/pages.md) · [Home cards](./home-cards.md) · [Personas](./personas.md) · [Where your data lives](./your-data.md)

A page is **one more board of cards inside a persona**, with a name you give it. When the home gets long, move a topic to a page of its own, such as "Reading list" or "Tools".

You find them under `내 페이지` (my pages), at the bottom of the side panel next to the bar on the left. In a narrow window that part is folded; press it to open it. Screens without a side panel do not show it.

## Page, situation or persona?

| Make a | When |
|---|---|
| [Situation](./situations.md) | the work has an end, and you will put it away afterwards |
| [Persona](./personas.md) | it is a role that needs a menu and memos of its own |
| Page | anything else you want to see as a group |

A page has no memo box, and it does not hold links or keywords. Its cards only show them. If you put a page away, the links on it are still in your list.

## Make a page

1. Press `새 페이지` (new page) in the side panel.
2. Type a name of up to 40 characters, and press `만들기` (make).
3. The empty page opens, ready to edit. Press `카드 더하기` (add a card), place your cards, and press `끝내기` (finish) to save.

To change it later, press `고치기` (edit). Moving, resizing and undoing work as on the home: see [Home cards](./home-cards.md#on-screen).

**A page belongs to the persona you made it in.** It shows only there, and its cards read what the home of that persona can read. A page cannot be moved to another persona.

## Name and order

- **Name:** press `이름 바꾸기` (rename) at the top of the page. The address of the page stays the same. Two pages can have the same name.
- **Order:** press `모든 페이지` (all pages) in the side panel, then `맨 위로` (to the top), `↑` or `↓`. **The first eight show in the side panel.** The others are on `모든 페이지`, where you can also search by name.

## Open a page quickly

- **Search:** press the search box at the top, or `⌘K` (`Ctrl+K` on Windows), and type part of the name. It finds the pages of the persona you are in.
- **Shortcut:** on the home or on another page, press `카드 더하기`, choose `바로가기` (shortcut) and pick the page. Leave the name of the card as `페이지` (page), and it always shows the name the page has now. If you put the page away, the card stays but does not open.

## Put one away, and bring it back

Press `치우기` (put away) on the page or on `모든 페이지`. It leaves the list at once, without a question, because you can take it back: press `되돌리기` (bring back) at the top of the list, or later under `치운 것` (put away) at the bottom. It comes back with its cards, as the last page.

**No button removes a page for good.** To remove one, delete its file and its folder yourself, as shown below. You cannot bring it back after that. You can have 300 pages in all, and the ones you put away count.

If you delete a [persona you made](./personas.md#what-stays-when-you-delete-one), its pages go from the screen with it, and come back when you bring the persona back.

## The files

Pages are files in `free-pages/` in your [data folder](./your-data.md), so a copy of the whole folder includes them.

| File | What |
|---|---|
| `free-pages/<id>.json` | the name, the persona, the place in the order, and when it was put away |
| `free-pages/<id>/<persona>.json` | the cards. The same fields as a [home card file](./home-cards.md#in-the-file) |
| `free-pages/<id>/.backups/` | the cards from just before each save on screen, up to 20 |

```json
{ "id": "b-7f3k2a9c", "owner": "ceo", "label": "Reading list", "order": 1 }
```

- `id` is `b-` and eight lowercase letters or digits. It is also the name of the file. Do not change it.
- `owner` is the persona: `ceo`, `writer`, `parent`, or the id of one you made. Do not change it. The cards are in a file with that name.
- A smaller `order` stands higher. `deleted` holds the time when the page was put away.

You can edit both files by hand. A page that is open follows changes to its cards within a couple of seconds. After you edit the name or the order, reload the page. Run `pnpm schema:check` in the `madeleine` folder to check what you wrote. A file with a mistake is left out, and `모든 페이지` says why under `읽지 못한 파일` (files not read).

## Ask an agent

You can ask a coding agent to "make a page called Reading list for the CEO, with this week's links on it". The guide in the repository tells it where the files are, and to touch only the page you name. A card made outside the screen is marked as not confirmed, as on the home. [Look at it and press `봤다`](./home-cards.md#cards-that-wait-for-you) (seen).

The names of your pages are in the files, so an agent that reads them may send them to the company that makes it.

## Not there yet

- Pages inside a situation
- Moving a page to another persona
- Removing a page for good on screen
