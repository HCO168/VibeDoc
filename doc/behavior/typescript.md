# TypeScript 函数与调用链

## 分析范围
<!-- refs: app-f6 codemap/typescript.ts::analyzeTypeScript codemap/model.ts::buildModel -->

代码地图里的 TypeScript 与 Rust 共用函数编号查询、调用与被调用关系、模块文档、看板关系图和 AI 索引。可以单独配置 TypeScript。分析只读取代码，使用 VibeDoc 安装的 TypeScript 编译器，不运行目标项目的业务代码或编译插件。

`codemap.typescriptRoots` 是服务、库和工具的源码目录，归入后端，按模块分组。已有的 `frontendRoots` 自动分析前端，保留页面和 API 扫描。同一文件两边都命中时优先前端。支持 ts、tsx、mts、cts，忽略声明文件。前端目录维持原有测试、语言包过滤规则。无 modulesFile 且只有一个模块时自动归属，否则按模块清单里的 backend、frontend、shared_files 和 functions 分配。

默认读取根目录 tsconfig.json 的编译选项，可用 `codemap.tsconfig` 指向实际配置。每次分析使用一份配置，扫描边界以源码目录为准。没有配置时采用 ESNext 和 Bundler 解析。外部类型可以参与解析，图中只收录扫描范围内的实现。切换编译配置或依赖后应重新生成，扩展配置文件可加入 watch。

## 调用证据
<!-- refs: app-f6 codemap/typescript.ts::analyzeTypeScript codemap/cli.ts::printChain -->

函数编号为相对路径、双冒号和限定名，例如 `src/client.ts::Client.load`。内部函数带外层名称，匿名回调以行号标记，同名冲突追加序号。顶层调用归到 `<module>`，不作独立函数注释验收。函数体哈希按源码区间计算，说明使用 JSDoc。行为引用和 --impl 使用完整函数编号。

普通调用、显式构造函数、JSX 组件按编译器解析到的声明连接。重载只关联同一符号的唯一实现。仅导入或传递函数引用不算调用。记录调用表达式和从 1 起算的行、列，未找到内部实现或目标有歧义时保留空目标。继承、动态分派、回调执行时机及外部依赖可能使运行时行为不同。

命令行默认展示直接关系，--depth 支持 1 到 30 层，上下游各自去重。关系图可搜索并选择函数，TypeScript 默认展开静态下游，不以数据库访问为条件。前端页面与接口路径匹配仍为启发式，函数调用关系与文件导入关系分别保留。
