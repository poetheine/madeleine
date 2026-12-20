# The ideas behind Madeleine

[한국어](./ko/concepts.md) · [Get started](./get-started.md) · [Start with an agent](./start-with-an-agent.md)

Six things are enough to know before you use or change Madeleine. They take about five minutes to read.

## 1. It points, it does not hold

Madeleine does not move your material in. It writes down only **where something is and what you call it**. The content stays in the web page, the note app or the folder where it already was.

The name comes from Proust's novel. There is no memory inside a madeleine. Its taste only calls one up.

- **So:** "save this article" means writing down its address and a name.
- **A common mistake:** copying the text of the article into the database. When the original changes, the copy is out of date, and your material is split between two places.

## 2. One pointer is called a Cue

A Cue is a hint that calls something up. There are four kinds.

| Kind | Example |
|---|---|
| Keyword | `pottery glaze`: what you find when you search for it |
| Link | The address of a web page |
| App shortcut | One document in a note app, one line of a file in an editor |
| Place note | "Passport: second drawer in the study." Something without an address |

- **So:** when there is something new to put in, first choose which of the four it is. If none fits, ask a person.
- **A common mistake:** making a new table for every new kind of material.

Place notes are not made yet. The first three work today.

## 3. The schema comes first

Madeleine follows Schema-driven Development (SDD). New data gets **its shape first**, and the screen, the checks and the storage come from that shape. When the shape changes, all three change with it.

| Where the shape is written | What comes from it |
|---|---|
| The database schema (Drizzle) | Tables and migrations |
| The page schemas (`schemas/pages/`) | Lists and forms. They say which fields of which table to show |
| The home card schema (`schemas/home-cards.schema.json`) | The cards on the home, and the check of the card files that people and agents write |

`pnpm schema:check` looks at whether the three fit together. If a page schema names a field that does not exist, it stops here.

- **So:** to handle new data, change the schema first. The screen follows.
- **A common mistake:** writing field names and checks separately in the code of a screen. The schema and the screen start to drift apart.

Not every screen is made this way yet. Some are drawn in code. New ones start from the schema.

## 4. Screens are declarations, not code

The cards of the home, the pages and the personas are written in JSON files, and the app reads them and draws. A **persona** is a role that one person plays, such as CEO or parent. Switching roles swaps the declarations, and the frame of the screen stays.

- **So:** "show my recent links on the home" means adding one card to a JSON file. There is nothing to program.
- **A common mistake:** writing a new React component and putting it into the home.

The cards you change are not in the repository but in `~/.madeleine` in your home folder. A new version does not remove them.

## 5. Ligand connects data and people

A ligand is a molecule that binds to a certain place on another molecule. A hormone that binds to a receptor and passes a signal to the cell is one example. **Ligand in Madeleine is named for placing the UI where data and people meet.** Only the name is borrowed. It does not imitate chemistry.

A screen that needs a form writes only "one choice, one date". **An adapter of Ligand** decides which component draws each field. So you can change the UI library without changing the screens.

One idea lies under it. **The UI is not where data arrives but the way it passes through.** The declaration says what to draw, and the adapter decides how. Neither knows the other.

- **So:** to make a form, declare its fields.
- **A common mistake:** importing an input component of a UI library straight into a screen. That one screen is then tied to the library.

## 6. A person decides

What a rule or an agent does goes as far as a **proposal**. It becomes a Cue when a person accepts it. Things that are easy to undo are done at once. Deleting, overwriting or sending something outside is asked first.

- **So:** even when a label looks certain, it stays a proposal.
- **A common mistake:** accepting its own proposal because it is confident.

## At a glance

| To do this | Look here first |
|---|---|
| Remember something | The four kinds of Cue |
| Handle a new kind of data | The schema, then `pnpm schema:check` |
| Show something on a screen | A JSON declaration. Home cards are the easiest |
| Make a form | The field declarations of Ligand |
| Change how a form looks | The adapters of Ligand |
| Delete data or send it outside | Ask a person |

If something is not here, please ask instead of guessing.
