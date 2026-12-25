# 语言、平台与默认值

## 任何语言的过期检测
<!-- refs: app-f8 index/sources.ts index/fresh.ts::scan index/gate.ts -->

配置了 `index` 而没有 `codemap` 时，按文件建立索引。`index.sources` 是相对仓库根目录的通配列表，没写时收录常见语言的全部源码文件。源文件内容变化而它的索引行没变，或引用它的行为文档小节没变，就标为过期。比较时忽略 CRLF 与 LF 的差别。仓库根目录下的文件可以直接作为引用。

完成门禁对这类项目检查实现文件的索引行和引用它的小节，`--impl` 填文件路径。函数级检测、代码地图和关系图仍需要 `codemap`，只支持 TypeScript 和 Rust。看板「文档浏览」把这些文件列在「源码」一组。

## 新项目的默认值
<!-- refs: app-f9 vibedoc.ts config.ts agents.ts -->

`vibedoc init` 把发布链写成仓库现有的分支：有 `dev` 时为 `dev` 加主分支，否则只有主分支。任务分支前缀为 `task/`，`autoMerge` 和 `boardPush` 为 `false`，工作树放在 `~/.vibedoc/worktrees`，并启用 `index`。

配置里没写这些字段的项目保持原有行为：前缀 `codex/`，自动合并和看板推送开启，工作树放在 `~/.codex/worktrees`。规则区块按这些值渲染。

## 平台
<!-- refs: app-f10 files.ts bin/vibedoc.js -->

npm 安装的命令由 Node 入口启动，在 Windows、macOS 和 Linux 上相同。写进文档、索引和接口的路径一律用 `/`。文件先写到同目录的临时文件再整体替换，沿用原权限并跟随符号链接，中途失败时原文件不变。Windows 上目标文件被占用时会短暂重试。macOS App 只支持 macOS。

## 中文与英文
<!-- refs: app-f11 i18n.ts locales/en.json skill.ts -->

项目的 `language` 是中文时用中文，其他语言用英文，没写时为中文。它决定该项目的命令输出、规则区块、文档模板和看板接口返回的文字，同一个服务里的项目互不影响。项目外依次取 `VIBEDOC_LANG`、已登记项目（有中文项目则用中文）、系统语言。`vibedoc init --language` 指定新项目的语言，没写时取当时的语言。

看板页面的语言与项目分开，默认同上，可在「⋯」里切换并记在浏览器。解析问题分组、待决问题、路线图和表变更时同时接受中文与英文的标题和表头。没有译文的文字显示中文原文，测试会检查译文是否齐全。

## 看板的访问限制
<!-- refs: web.ts server.ts registry.ts -->

服务只监听 127.0.0.1，并检查 Host、Origin 和 Sec-Fetch-Site。其他网站默认不能连接。用户自己允许的网页来源可以查看和修改已登记项目的文档，不能增减项目、登记插件或停止服务。

看板和命令行不会把用户主目录及其上级、磁盘根目录或设置目录初始化为项目。带 `.git` 的文件夹和临时目录不受此限制。
