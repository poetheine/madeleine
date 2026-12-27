# Situations

[한국어](./ko/situations.md) · [Home cards](./home-cards.md) · [Where your data lives](./your-data.md)

A situation is **a place that shows only the links and keywords you need for one thing you are doing now**. Give a name to something with a beginning and an end, such as "Spring market" or "Moving house". Each situation has a home of its own, and you put it away when the work is over.

Putting something in a situation does not move or copy it. One link can be in several situations, and it stays where it is when you take it out.

| | What it divides by | Example |
|---|---|---|
| [Persona](./personas.md) | The role you play | CEO, writer, parent |
| Label | The kind of material | `to read`, `tools` |
| Situation | What you are doing now | Spring market |

## Make one

1. Press the persona badge in the bar on the left (`C` at first), and choose `새 상황…` (new situation).
2. Type a name and press `만들기` (make). A name can have up to 40 characters.
3. The home of the new situation opens at once.

From then on, the same badge lists it under `상황` (situations). To leave, choose a persona in that menu, or press `CEO로 나가기` (leave to CEO) at the top right of the home. The button names the persona you came from.

## Put links and keywords in it

There are three ways. The buttons and fields below show when at least one situation is in use.

**Several at once.** On the keyword or link screen, press `여럿 고르기` (pick several), then press the rows you want. In the side panel, choose the situation under `담을 상황` (situation to put them in), and press the button with the count, such as `3개 담기` (put 3 in). You can put in up to 200 at once. If it was a mistake, press `되돌리기` (undo) right away. If you picked rows that are already in it, you can take them out in the same place.

**One by one.** Open a link or a keyword, and you find `담긴 상황` (situations it is in). Turn a situation on to put it in, and off to take it out. There is no separate save.

**While saving.** When you write a new link or keyword, choose under `담을 상황`. Inside a situation, that situation is already on. On the screens of a persona, all of them are off.

The keyword and link screens you open inside a situation have two buttons, `이 상황에 담긴 것` (in this situation) and `전부` (all). At first you see only what is in it.

## The home of a situation

It starts with three cards.

| Card | What it shows |
|---|---|
| 할 일과 메모 (to-dos and notes) | One document that belongs to this situation. Press `쓰기` (write) to start it. You can [tick lines written as `- [ ]` on the card](./home-cards.md#tick-to-dos-on-a-document-card) |
| 링크 (links) | The links in this situation |
| 키워드 (keywords) | The keywords in this situation |

Press `고치기` (edit) to move and add cards, as on any home. Two things are different when you add a card.

- For links and keywords, you choose what the card shows: `이 상황에 담긴 것` (in this situation), `레이블로 거른 것` (filtered by a label) or `전부` (all).
- Under `페르소나의 자료` (data of a persona) you can choose data that belongs to one persona, such as meals. It is not something you put in a situation, so the card shows all of it.

The home of a situation has no memo box. A memo you keep while you are in a situation is not tied to it. Write what only this work needs in `할 일과 메모`.

## Put it away, and open it again

When the work is over or on hold, press `치워 두기` (put away) on the home of the situation. It only leaves the badge menu. What is in it, its home and its document stay as they are.

To use it again, open `모든 상황…` (all situations) in the badge menu and press `다시 열기` (open again). `이름 바꾸기` (rename) on the same screen changes the name and the badge. A badge has up to two characters. If you leave it empty, the first letter of the name is used.

## What stays when you delete one

**Only a situation you put away can be deleted.** Press `지우기…` (delete) in `모든 상황…`. It first shows what goes and what stays, and deletes when you press `상황만 지우기` (delete only the situation).

| | |
|---|---|
| Gone from the screen | the name and home of the situation, and the marks of what was in it |
| Still in use | the links and keywords that were in it, and their labels |
| Left on your computer | the files with the name, the cards and the document, and the marks in the database |

That is why you can bring it back. Press `되돌리기` (bring back) under `지운 것` (deleted) on the same screen, and it returns as a situation that is put away.

There is no button that removes the files. If you do not want to keep the name and the text, delete these files yourself in the [data folder](./your-data.md). **Files deleted this way cannot be brought back.** `<id>` is the tag of the situation and looks like `s-7f3k2a`. Open a file in `situations/`, and `label` tells you which one it is.

- `situations/<id>.json`: the name and the badge
- `home/<id>.json`: the cards you changed. If you never changed them, there is no such file
- `my-documents/<id>.md`: to-dos and notes

Earlier versions may also be left in `home/.backups/` and `my-documents-backups/`.

## With a coding agent

The name of a situation says what you are doing now. The guide in the repository tells agents to read or change situation files only when you ask. That is a request, not a lock. The text an agent reads may go to the company that makes the agent.

## Not there yet

- Putting memos, books or meals in a situation
- Putting things in by label, automatically
- Copying a situation to make a new one
- Removing the files on screen

You can have up to 100 situations, counting deleted ones. One link or keyword can be in up to 20 of them.
