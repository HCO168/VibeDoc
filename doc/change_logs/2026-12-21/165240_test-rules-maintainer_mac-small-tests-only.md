## time: 2026-12-21 16:52:40 PST | role: test-rules-maintainer | branch: codex/test-on-desktop-rule

### 变更内容

- 用户 2026-12-21 明确：Mac 上允许小规模单元测试，不允许全套测试；重型前端测试默认不在 Mac 上跑。把这条写进项目规则。

### 影响范围

- 只改协作规则文字，不改代码、脚本与测试门禁。

### 文档

- `AGENTS.md`

### 验证

- 纯文档改动，核对差异与 `git diff --check`。
