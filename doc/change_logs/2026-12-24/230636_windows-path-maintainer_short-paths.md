## time: 2026-12-24 23:06:36 PST | role: windows-path-maintainer | branch: codex/windows-short-paths

### 变更内容

- Windows 上项目路径是 8.3 短路径（如 `RUNNER~1`）时，`vibedoc workspace` 误报“项目必须指向 Git 工作树根目录”。比较前先展开成长路径。
- 由 GitHub Actions 的 Windows 任务发现。

### 影响范围

- 只影响 `workspaceGit.ts` 里与 Git 返回路径的比较。

### 文档

- 无需修改，行为与文档一致。

### 验证

- 在 Windows 台式机上用短路径临时目录运行全套：修复前 38/39 且复现同一错误，修复后 39/39。
