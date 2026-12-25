## time: 2026-12-25 00:02:53 PST | role: docs-layout-maintainer | branch: codex/ignore-human-rules

### 变更内容

- 用户要求：`doc/human/rules/` 加入 `.gitignore`，并去掉说明里的“打开 App”。
- 目录里原有的 README 取消跟踪，去掉“或打开 VibeDoc App”后只留在本机。

### 影响范围

- 只影响 VibeDoc 自己的仓库。规则不再随代码提交，新克隆里没有这个目录，运行 `vibedoc init` 可重新生成说明。
- 看板在专用检出里新增的规则不会提交或推送。

### 文档

- 无其他文档需要修改。

### 验证

- `git check-ignore` 确认目录已忽略。
