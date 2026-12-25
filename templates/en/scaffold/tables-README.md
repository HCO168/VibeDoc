# Database table changes

**Tables you want to create or change**: name, schema, columns, types, constraints and descriptions. The AI writes the migrations and marks the status of each item. One file `<schema>.md` per schema.

- In VibeDoc, open "Code map → Database" and click "New table", or "Alter" on the row of an existing table, and fill in the form; it shows a `CREATE TABLE` or `ALTER TABLE` draft as you type.
- You can also write in the file directly, in the format below. Items you change become "Edited" until you ask the AI to sync.
- Items only say what is needed; the AI writes the migration as the repository requires (folder, permissions, indexes, RLS and so on).

## Format

```markdown
# billing

## New tables

### invoices
<!-- table:billing-t1 status=new date=2026-11-03 -->
> <!--table-badge--> ⚪ **New** · `billing-t1` · 2026-11-03

Invoices, one per settlement.

| Column | Type | Constraints | Description |
| --- | --- | --- | --- |
| id | uuid | primary key, default gen_random_uuid() |  |
| user_id | uuid | not null, → public.users(id), on delete cascade | owner |
| amount | numeric(12,2) | not null, check (amount >= 0) | amount |

Index on user_id.

## Alter tables

### invoices
<!-- table:billing-t2 status=new date=2026-11-05 -->
> <!--table-badge--> ⚪ **New** · `billing-t2` · 2026-11-05

Record the time of payment.

| Operation | Column | Type | Constraints | Description |
| --- | --- | --- | --- | --- |
| add | paid_at | timestamptz |  | time of payment |
| alter | amount | numeric(14,2) | nullable |  |
| drop | legacy_flag |  |  | no longer used |
```

- Two sections, `## New tables` and `## Alter tables`; each item is a `###` heading with the table name. Tools maintain the two status lines below it; do not edit them.
- Text before the column table describes the table (or the change); text after it holds other requirements.
- Separate constraints with commas: `primary key`, `not null`, `nullable` (drops not null when altering), `unique`, `default <expression>`, `→ schema.table(column)` (the column defaults to `id`), `on delete cascade`, `on delete set null`; anything else (such as `check (...)`) goes into the SQL draft as written.
- When altering, the operation is `add`, `alter` or `drop`; write only what changes, and leave the type empty to keep it.

## Statuses

| Status | Meaning | Changed by |
| --- | --- | --- |
| ⚪ New | not handled yet | an item you write |
| 🟣 Needs your OK | the AI proposed a migration plan in the chat | the AI; you choose "Approve the plan and start" or "Send back" on the board |
| 🔵 In development | the AI is writing the migration | the AI |
| 🟢 Merged | the migration is in the main development branch | the AI |
| 🟠 Edited | you changed the text after the AI recorded it | automatic, when the text differs from what the AI recorded |
| ⏸ Parked | not for now | you, with "Parked" or "Resume" on the board |

Items the AI has not handled (new or parked) can be deleted on the board. When the migrations already contain what an item asks for, the board marks it "In migrations".

## How the AI handles them

- When you say "sync table billing-t1" or "sync the tables of billing", the AI reads the items with `vibedoc tables list|show` (`show` includes the SQL draft and the migration folder, and compares edited items with the recorded text), proposes a migration plan and marks them "Needs your OK". After your approval it writes the migration ("In development"), and marks it "Merged" once in the main development branch.
- The AI changes statuses with `vibedoc tables set <status> <id>`, which also records the current text, so only your changes show as "Edited".
