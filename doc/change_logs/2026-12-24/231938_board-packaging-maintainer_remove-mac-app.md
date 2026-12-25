## time: 2026-12-24 23:19:38 PST | role: board-packaging-maintainer | branch: codex/remove-mac-app

### 变更内容

- 用户要求：如果 macOS App 是套壳网页，项目里不再提供。核实它是显示本机看板的 WebKit 窗口，另加启停服务和菜单，因此移除 `mac/`。
- 看板去掉对 App 的识别和提示文字，改为提示用 `vibedoc serve` 启动。

### 影响范围

- 源码检出不再能编译 App。npm 包从未包含它。已安装的 App 不受本次改动卸载。
- 看板在旧 App 里也会显示「停止服务」按钮。

### 文档

- 更新 README、README.en.md、`doc/behavior/portability.md`、插件 skill 和规则目录说明模板。

### 验证

- 译文完整性、初始化和看板首页相关用例通过。
