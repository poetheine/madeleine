# Session records

[한국어](./ko/sessions.md)

Madeleine can show the sessions of Claude Code on this computer: which project they were in, when they ran, and what was said, in the app's own frame. It only shows them. It does not change, move or delete any session, and it does not talk to the agent.

It is **off** until you turn it on, because session records hold your conversations.

## Turn it on

Add a `sessions` field to `~/.madeleine/config.json`, and start the app again. Create the file if it is not there.

Only the project folders you name:

```json
{
  "sessions": {
    "folders": {
      "blog": "~/work/blog",
      "notes": "~/Documents/notes"
    }
  }
}
```

Every project Claude Code has a record of:

```json
{ "sessions": { "folders": "all" } }
```

- A name is letters, numbers and `-`, up to 80 characters, and up to 50 names
- A folder is an absolute path or starts with `~/`. Network folders are not read
- With `"all"`, each project is named by its path under your home folder, joined with `-` (for example `work-blog`)
- Sessions that ran in a worktree of a project show under that project
- If you moved Claude Code's own folder, add `"claudeDir": "~/path/to/.claude"` inside `sessions`

If the field is written wrong, the app still starts. Only the session screen stays off and says why.

## Where to find it

Press `세션 기록` (session records) in the bar on the left. The **CEO** persona sees every session; other personas see only the sessions of folders linked to them (see below).

- The list is grouped by project, newest first. A session that is running shows a badge, and its new lines appear by themselves
- Press a session to read it. Each session has its own address, so you can bookmark it
- When nothing shows, the screen says which of these it is: it is off, Claude Code's folder was not found, a named folder does not exist, there are no sessions yet, or the list could not be read

## Folders and personas

The `관리` (manage) tab groups sessions in folders of your own, inside each project (the names you put in `config.json`, or the ones `"all"` made):

- Make a folder and choose the persona it belongs to. That persona then shows the sessions of its folders
- Move a session into a folder, and mark sessions as Live or Archived
- Folders live in the database in your data folder, so they are in backups. If you rename a project in `config.json`, its folders and marks stay in the database but no longer show; the tab says how many
- Folders change only from the screen. A coding agent can read them with `pnpm api`, but not change them

## Secrets are hidden

Session records keep what the agent read and ran, so a token or a password can be in them. Text that looks like a secret is replaced with `••••` before the app sends it to the screen: private keys, known token shapes (GitHub, Anthropic, OpenAI, Slack, AWS, Google, npm, JWT), `Bearer` values, and `…_TOKEN=` or `"password": …` pairs. The screen shows how many places were hidden.

This works by patterns, so it can miss a secret without a known shape. Do not rely on it as protection.

## Who can read them

Without the key the app answers nothing, so other user accounts on this computer and programs in containers cannot read your sessions through it. Programs under your own user account can, and they can also read Claude Code's folder directly. See [Who can read it](./your-data.md#who-can-read-it).

If you work with a coding agent, it should not open this screen or call its API unless you ask it to.
