## time: 2026-12-18 01:18:30 PST | role: board-branch-developer | branch: codex/board-branch-list

### 变更内容

- 看板分支下拉框把发布链分支（`git.promotion`，如 dev、rc、main）排在最前，其余按名称；下拉框限宽 140px，不再挤占顶栏。HCONet 远端有 20 个分支，之前 dev 夹在按字母排的任务分支中间。

### 影响范围

- `board.ts` 的 `listBranches`、`project.ts` 的 `GET /board`、看板顶栏样式。

### 文档

- 无。

### 验证

- 27 项测试通过；在 Chrome 中看过 HCONet 看板的顶栏。
