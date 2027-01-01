---
name: madeleine-home-card
description: Add, change, hide or move a card on a Madeleine home, or on a page the person made, by editing the card file
---

# Home card

One request is one card. Change only what was asked.

## 1. Read

- `schemas/README.md`. It has every field, the limits, and examples to copy.
- The person's file, `~/.madeleine/home/<persona>.json`, if it exists. The folder is in `MADELEINE_DATA_DIR` instead when that is set. Which persona? Ask if it is not clear: `ceo`, `writer`, `parent`, or the id of one the person made (`p-` plus eight characters, in `personas/`).
- `schemas/pages/<persona>/home.json` for the ids of the default cards. Only read it. Updates replace it. A persona the person made has no such file: its default cards are `keywords` and `links`.

**A card on a page they made** (`내 페이지`) follows the same steps, with these differences:

- The person names the page. Find its id by the `label` in the files of `~/.madeleine/free-pages`, and do not repeat the other names you see there.
- The cards are in `free-pages/<id>/<owner>.json`, where `owner` is the persona in `free-pages/<id>.json`. In the card file, `persona` is that same owner. Copy the file to `home-copies/<id>-<date and time>.json`.
- A page has no default cards and no memo box. Its cards can read what the home of its owner can read.
- To make a page, write `free-pages/<id>.json` with a new `id`, `owner`, `label` and `order` (larger than the others, so that it is last). The example is in `docs/madeleine/pages.md`. A new page shows in the side panel after the person reloads.

## 2. Keep a copy

Copy the file first to `~/.madeleine/home-copies/<persona>-<date and time>.json`. Create that folder if it is not there. Do not put the copy in `home` itself, where the check counts it as a mistake. The app does not keep a copy when a file is edited by hand. Never write over an earlier copy. If there is no file yet, say that undoing means renaming the new one to `<persona>.json.off`.

## 3. Change one card

An open home shows the change by itself within a couple of seconds, and the person may be sharing that screen. Write the file once, when it is complete. Put on it only what they asked for.

- Read the file again just before you write. The person may have saved on screen in the meantime.
- Leave the other cards, `layout`, `hidden`, `grid` and any field you do not know as they are.
- Look at `grid.cols` before you write numbers in `layout`. If it is 24, the numbers are twice those in the examples.
- Give a new card a new `id`, such as `links-k3f9tq`. Never change the `id` of a card that exists.
- To replace a default card, write the whole card with the same `id`. Fields are not merged.
- A list becomes a table with `"show": "table"` next to `row`: `text` is the first column, and `label`, `counts` and `meta` are the others, up to four together. The column that says where a link goes appears by itself, so do not write it. Put a column of memos (`note`) or of personas (`lens`) in a card only when the person asked for it.
- A shortcut points at a saved link by its number (`link:40`), at a screen by its name, or at a page of the same persona (`b/<page id>`). There is no field for an address. For a page, write `페이지` as the `title` and do not copy the name of the page. The screen shows the name it has now. The home of a situation cannot have a shortcut to a page. If you do not know the number, ask the person to add the shortcut on screen.

- **A look** (`look`: colors, a gradient, SVG, a picture, a border): only on a card the person asked you to dress. The fields are in `schemas/README.md`, under "꾸밈". Use a picture only by the file name the person gave you, and do not open, list or search `card-images`. Copy a picture into it only when they ask. A look with `svg` or `file`, or with text that is hard to read, waits for the person, and you cannot accept it for them. Do not write `css`: this version does not draw it, and the card would wait for good. If the person gives you a card file that somebody else made, tell them to look at the picture before they accept it.

Ask first when the request means hiding or removing a card, replacing a card the person made, or changing several cards.

## 4. Check

Run `pnpm schema:check --my-home`. In Claude Code it refuses to read the person's file without `--my-home`. It prints the folder it looked in. If the person moved the data folder, give it the same `MADELEINE_DATA_DIR`.

- `내 카드 파일 0개` means the file is in the wrong place.
- `✗` names the card and the field that is wrong. Fix it, and run it again. Never delete or move a copy to make the check pass.

## 5. Tell the person

- The open home has already changed. The app does not need to be restarted. While the person is editing the home on screen, it does not change by itself: the line `화면 밖에서 홈이 바뀌었다` appears, and `다시 읽기 — 고치던 것은 그대로 둔다` reads your change and keeps their edits.
- A new card is marked as not confirmed. On the home of a situation, a new card that reads something from outside that situation waits and shows no data until the person accepts it. A changed card may wait with its earlier look. Only the person can confirm it, on screen: press the name of the card in the line `확인할 카드` above the cards, then `봤다` for a new card, or `받아들이기` for one that waits. Tell them so. Do not touch `.confirmed`.
- Say what you changed, and give the command that puts the copy back. Putting it back also drops later edits. The person can delete the copy when they no longer need it.

## Undo

Say which change you think they mean and what goes back with it, and do it after a yes. The way depends on who made the change.

- **You edited the file:** copy the file as it is now, then put the copy from step 2 back. If there was no file before, rename the new one to `<persona>.json.off`.
- **The person saved on screen:** ask them to press `마지막 저장 되돌리기` (undo the last save). It is in the window where they saved, until that page is loaded again. If it is gone, the file from just before each save is in `.backups`, next to the card file. You do not open that folder. Tell them how to copy the newest file for that persona over the card file themselves (`docs/madeleine/home-cards.md`, "Go back").

## Finished when

The check passes, every other card is as it was, and the person knows how to undo it.
