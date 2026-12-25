## time: 2026-12-24 22:58:42 PST | role: portability-developer | branch: codex/generalize

### 变更内容

- 用户要求：修复和泛用化项目；任何语言都能查过期、去掉个人习惯的默认值、支持 Windows、英文界面和英文规则都做；网页版不宣传、不启用，用户本人仍可使用。
- 没有代码地图时按文件检测过期，新项目默认启用索引（app-f8）。
- `vibedoc init` 使用中性默认值，新增 `git.autoMerge`、`git.boardPush`、`git.worktrees`、`index.sources`（app-f9）。
- 新增 Node 入口，统一路径与换行；新增三系统的 GitHub Actions 测试（app-f10）。
- 看板、命令、规则和文档模板有中英文，新增 `init --language` 和看板语言切换（app-f11）。
- 被允许的网页来源不能再增减项目、登记插件或停止服务；GET 请求结合 `Sec-Fetch-Site` 判断来源；不在主目录、磁盘根目录等位置初始化；文件改为整体替换式写入（app-i1～app-i4）。
- 默认允许名单去掉开发站，README 和命令用法不再介绍网页版，`vibedoc web` 命令保留。

### 影响范围

- 现有配置没写新字段时行为不变。对本机登记的项目比较新旧版本，规则区块逐字一致，176 次只读命令的输出一致。
- 托管网页上增减项目、登记插件和停止服务会被拒绝，需在本机看板或命令行操作。
- macOS App 的菜单仍只有中文。版本号未改，未发布 npm。

### 文档

- 更新 README，新增 README.en.md、`doc/behavior/portability.md`，更新 `doc/behavior/workspace.md`。

### 验证

- 家庭台式机上全套 39 项测试在 Windows 和 WSL Ubuntu 均通过。
- 浏览器里逐页查看英文看板，没有漏译和脚本错误，中英文切换正常。
