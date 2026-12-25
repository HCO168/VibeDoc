## time: 2026-12-25 00:14:52 PST | role: npm-release-maintainer | branch: codex/release-0-1-2

### 变更内容

- 用户要求：版本号增加到 0.1.2，只推送到 main，不发布 npm。
- `vibe-document` 版本从 0.1.1 升到 0.1.2。

### 影响范围

- main 得到 0.1.1 之后合入 dev 的全部改动：任意语言的过期检测、中性默认值、Windows 支持、中英文、看板安全修复，以及移除 macOS App。
- npm 上仍是 0.1.1。

### 文档

- 无需修改。

### 验证

- 推送 main 前，由 GitHub Actions 在 Windows、macOS 和 Linux 上对本次提交跑全套测试。
