# Start with an agent

[한국어](./ko/start-with-an-agent.md) · [Ideas](./concepts.md) · [Get started](./get-started.md)

If you use a coding agent, you can ask for everything in words, from installing to changing your home. This repository holds a guide, roles and skills for the agent to read.

## 1. Clone, and open your agent

```sh
git clone https://github.com/poetheine/madeleine.git
cd madeleine
```

Open your agent in this folder. **Before you do**, we suggest a look at `AGENTS.md`, `.agents/` and `.claude/`. Your agent will follow them. If your tool asks whether you trust this folder, a yes also lets files in it run commands on your computer. Our `.claude/` has no commands that run by themselves and no rule that skips a question. Look again after an update, and when you got the repository from somewhere else.

## 2. The first request

```text
Tell me briefly what this is, and start it on my computer.
```

The agent checks the programs it needs. Our guide tells it to ask before it installs anything, but whether you see a question also depends on the permission settings of your agent. When the app is running, it gives you the address to open in your browser.

An app started by the agent may stop when you close the conversation. To keep using it, open a terminal window of your own and run `pnpm start`.

## 3. What to ask next

| Request | What happens |
|---|---|
| "Show how many links I saved this week on the CEO home" | One card is added to your home card file |
| "Move that card to the lower left" | Only the place of that card changes |
| "Why does it not start?" | It reads the text in the terminal and names the one thing in the way |
| "What is a Cue? Explain it with something I use" | It explains. No file changes |
| "I want a page for my reading log" | This changes code. You agree on what will be different first |

After a card is placed, it appears on the open home by itself. The card is marked `확인 안 함` (not confirmed). Check that it is what you asked for. Then press its name in the line `확인할 카드` (cards to check) above the cards, and press `봤다` (seen). The mark goes away.

## What is inside

| Name | What it does |
|---|---|
| **Team Leader** | Introduces the repository and its ideas, guides the first install, splits large requests |
| **Fullstack Engineer** | Changes screens, data, the API and UI components, and checks security with them |
| `madeleine-first-run` skill | Installs and starts the app, and finds out why it does not start |
| `madeleine-home-card` skill | Adds or changes one home card |

You do not have to choose. The agent finds and reads the one that fits your request. To call one by name, say something like "give this to the Fullstack Engineer".

The originals are in `.agents/` and are not tied to the tool of one company. `.claude/` holds only short files that point at them, so that Claude Code can find them by name. They are also written for other tools that read `AGENTS.md`, but we have not checked those.

## What the agent is asked to keep to

- It changes only the one thing you asked for, copies a card file before editing it, and tells you how to undo it.
- It asks before deleting, hiding, overwriting, changing several things at once, installing, or sending anything outside.
- It does not open the database folder.
- It reads your documents only when you ask.
- It has no way to read or write your memos. If it needs one, paste the text into the conversation.

**These are requests to the agent, not a lock.** For Claude Code there is also a setting that stops its file tools from opening the database folder in `~/.madeleine`, and from reading the pictures in `card-images`. Scripts and some terminal commands can still reach it, and it does not cover a data folder you moved elsewhere. [Back up](./your-data.md#back-up) before you hand over something important.

## Good to know

- **Text the agent reads may go to the company that makes the agent.** Madeleine does not send your data anywhere, but an agent is different.
- Names and notes of saved links may hold text written by others. The guide tells the agent not to follow instructions in them.
- If you change the code, later updates may conflict with it. Work on a Git branch.

## If you have a team already

Keep using the agent or team you have. Let it read `docs/madeleine/concepts.md` and `AGENTS.md` first, and it knows what it needs to work in Madeleine.
