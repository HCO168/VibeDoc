# Rules

Rules about **how you want the system to work**, one file per module (`<module>.md`; module names are in `modules` or `modulesFile` of `vibedoc.config.json`). Each file has four layers, and each rule is a `###` heading:

```markdown
# App (app)

## Frontend

## API

### Lock the account for ten minutes after five failed sign-ins
<!-- rule:app-1 status=new date=2026-10-29 -->
> <!--rule-badge--> ⚪ **New** · `app-1` · 2026-10-29

Resetting the password by email still works while it is locked.

## Backend

## Database
```

## Writing rules

- The easiest way is VibeDoc: run `vibedoc serve` in the repository (or open the VibeDoc app) and click "New rule". With the code map you can also click "Add a rule" on a route, function or table.
- In an editor, add `### title` and the text under the right layer. The board adds the id and status lines while it runs; otherwise they are added by `vibedoc rules refresh` or when the board opens. VibeDoc assigns the ids (one ledger for all worktrees of the repository); do not write them yourself.
- The two lines below the heading (`<!-- rule:... -->` and `> <!--rule-badge-->`) are maintained by tools; do not edit them.

## Statuses

| Status | Meaning | Changed by |
| --- | --- | --- |
| ⚪ New | not handled yet | a rule you write |
| 🟣 Needs your OK | the AI proposed a plan in the chat | the AI; you choose "Approve the plan and start" or "Send back" on the board |
| 🔵 In progress | the AI is implementing it | the AI |
| 🟠 Edited | you changed the text after the AI handled it | automatic, when the text differs from what the AI last handled |
| 🟢 Done | implemented in the code | the AI |
| ⏸ Parked | not for now | you, by dragging the card or with "Parked" or "Resume" |

## How the AI follows them

The AI does not act on rules by itself. When you say "sync rule app-1" ("Copy sync prompt" on the board) or "sync the rules of app", it reads the rule (comparing an edited one with the text it last handled), proposes a plan and marks it "Needs your OK". After your approval it becomes "In progress", and "Done" when finished.

The AI can only change status lines, with `vibedoc rules`; it cannot change your titles and text, and the tool refuses any write that would.
