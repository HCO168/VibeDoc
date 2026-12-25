# Your area

**What you ask for** and **what waits for your decision**. The other documents are contracts and history maintained by the AI; start at `{{docs.root}}/README.md`.

| Path | Content | Written by | What the AI may do |
| --- | --- | --- | --- |
| `{{docs.sketches}}/` | hand-drawn UI sketches, annotated screenshots | you | read; name the original in the documents when implementing it, never overwrite it |
| `{{docs.requests}}/` | requests, ideas, priorities in your own words | you | read; refer to them in the documents, never rewrite them |
| `{{rulesDir}}/` | your rules by module and frontend/API/backend/database, with their status | you (board or editor) | change status lines with `vibedoc rules`; act on them only when you ask |
| `{{docs.questions}}` | product and behavior questions waiting for you | the AI asks, you answer | add questions; after your answer, write the conclusion into the behavior document and remove the question |
| `{{docs.deliverables}}/` | documents for people (user manual, technical overview) | the AI | update them when you ask |

## Conventions

- Put sketches into subfolders by page or feature, with the page and version in the name, for example `settings/profile 2.png`.
- One file per topic for requests, for example `sharing.md`; plain words are fine, no format needed.
