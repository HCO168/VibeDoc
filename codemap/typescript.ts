// TypeScript 编译器只解析源码和类型，不加载被分析项目的插件或运行项目代码。
import { tr } from "../i18n.ts";
import { relative } from "../files.ts";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import type TS from "typescript";
import type { FnNode } from "./model.ts";

export type Source = { layer: "frontend" | "backend"; module: string };
export type CallSite = { line: number; column: number; target: string | null; expression: string };

export function analyzeTypeScript(root: string, files: Map<string, Source>, config: string | null, fns: Map<string, FnNode>) {
  if (!files.size) return;
  const ts: typeof TS = createRequire(import.meta.url)("typescript");
  const options: TS.CompilerOptions = {
    target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
    jsx: ts.JsxEmit.Preserve, types: [], skipLibCheck: true,
  };
  const path = join(root, config ?? "tsconfig.json");
  if (config || ts.sys.fileExists(path)) {
    const read = ts.readConfigFile(path, ts.sys.readFile);
    if (read.error) throw new Error(ts.flattenDiagnosticMessageText(read.error.messageText, "\n"));
    // 只借用编译选项，分析边界仍由 VibeDoc 的源码目录决定。
    const parsed = ts.parseJsonConfigFileContent(read.config, { ...ts.sys, readDirectory: () => [] }, dirname(path), {}, path);
    const error = parsed.errors.find(d => d.code !== 18003 && d.code !== 18002);
    if (error) throw new Error(ts.flattenDiagnosticMessageText(error.messageText, "\n"));
    if (parsed.options.module !== undefined && parsed.options.moduleResolution === undefined) delete options.moduleResolution;
    Object.assign(options, parsed.options);
  }
  const program = ts.createProgram([...files.keys()].map(f => resolve(root, f)), { ...options, noEmit: true });
  const checker = program.getTypeChecker();
  const defs = new Map<TS.Node, FnNode>();
  const pending: { caller: FnNode; call: TS.CallExpression | TS.NewExpression | TS.JsxOpeningLikeElement }[] = [];
  for (const sf of program.getSourceFiles()) {
    const file = relative(root, sf.fileName);
    const source = files.get(file);
    if (!source || sf.isDeclarationFile) continue;
    const lineAt = (offset: number) => sf.getLineAndCharacterOfPosition(offset).line + 1;
    let init: FnNode | undefined;
    function visit(node: TS.Node, scope: string[], owner?: FnNode) {
      const parent = node.parent;
      if (ts.isClassLike(node) || ts.isModuleDeclaration(node) || ts.isObjectLiteralExpression(node)) {
        const label = ts.isObjectLiteralExpression(node) ? undefined : node.name;
        const name = label ?? (ts.isVariableDeclaration(parent) || ts.isPropertyAssignment(parent) ? parent.name : undefined);
        if (name) scope = [...scope, name.getText(sf)];
      }
      if (ts.isFunctionLike(node) && "body" in node && node.body) {
        const decl = node as TS.FunctionLikeDeclaration;
        const body = decl.body!;
        const binding = ts.isVariableDeclaration(parent) || ts.isPropertyAssignment(parent) || ts.isPropertyDeclaration(parent) ? parent : null;
        const anchor = binding && ts.isVariableDeclaration(binding) && ts.isVariableDeclarationList(binding.parent) &&
          ts.isVariableStatement(binding.parent.parent) ? binding.parent.parent : binding ?? node;
        const label = binding?.name ?? decl.name;
        const start = (binding ?? node).getStart(sf);
        const line = lineAt(start);
        const name = ts.isConstructorDeclaration(node) ? "constructor" :
          (ts.isGetAccessor(node) ? "get " : ts.isSetAccessor(node) ? "set " : "") +
          (label?.getText(sf) ?? (ts.isFunctionDeclaration(node) || ts.isExportAssignment(parent) ? "default" : "callback@" + line));
        const base = [...scope, name].join(".");
        let local = base;
        for (let i = 2; fns.has(file + "::" + local); i++) local = base + "#" + i;
        const id = file + "::" + local;
        const docs = ts.getJSDocCommentsAndTags(anchor).filter(ts.isJSDoc).map(d =>
          d.getText(sf).slice(3, -2).replace(/^\s*\* ?/gm, "").trim()).join("\n");
        const signature = sf.text.slice(start, body.getStart(sf)).trim() || name;
        const exported = ts.canHaveModifiers(anchor) && ts.getModifiers(anchor)?.some(m => m.kind === ts.SyntaxKind.ExportKeyword);
        owner = {
          id, key: id, crate: "", modPath: file, file, ...source, language: "typescript", sites: [],
          span: [start, node.end],
          fn: { name: local, signature, docs, line, endLine: lineAt(node.end), vis: exported ? "pub" : "private",
            implType: null, calls: [], sql: [], routes: [], isTest: false },
          sharedWith: [], callers: new Set(), callees: new Set(), tables: new Map(), sqlFunctions: new Set(), handlerOf: [], backends: [],
        };
        defs.set(node, owner);
        fns.set(id, owner);
        scope = [local];
      }
      if (ts.isCallExpression(node) || ts.isNewExpression(node) || ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        // 模块初始化调用没有所属函数，单独保留，避免把它算到前一个函数上。
        if (!owner && !init) {
          const id = file + "::<module>";
          init = {
            id, key: id, crate: "", modPath: file, file, ...source, language: "typescript", sites: [],
            fn: { name: "<module>", signature: tr("模块初始化"), line: 1, endLine: lineAt(sf.end), docs: "", vis: "private",
              implType: null, calls: [], sql: [], routes: [], isTest: false },
            sharedWith: [], callers: new Set(), callees: new Set(), tables: new Map(), sqlFunctions: new Set(), handlerOf: [], backends: [],
          };
          fns.set(id, init);
        }
        pending.push({ caller: owner ?? init!, call: node });
      }
      ts.forEachChild(node, child => visit(child, scope, owner));
    }
    visit(sf, []);
  }

  // 以签名声明定位实现。重载签名只回到同一符号下唯一的实现，不按名称猜测。
  for (const { caller, call } of pending) {
    const expr = ts.isCallExpression(call) || ts.isNewExpression(call) ? call.expression : call.tagName;
    if (ts.isIdentifier(expr) && "tagName" in call && /^[a-z]/.test(expr.text)) continue;
    const type = checker.getTypeAtLocation(expr);
    const decl = type.getNonNullableType().isUnion() ? undefined : checker.getResolvedSignature(call)?.getDeclaration();
    let target = decl && defs.get(decl);
    if (!target && decl && !decl.getSourceFile().isDeclarationFile) {
      const siblings = ts.isConstructorDeclaration(decl) ? decl.parent.members.filter(ts.isConstructorDeclaration) :
        decl.name ? checker.getSymbolAtLocation(decl.name)?.declarations : undefined;
      const matches = siblings?.map(d => defs.get(d)).filter(Boolean);
      if (matches?.length === 1) target = matches[0];
    }
    const sf = call.getSourceFile();
    const pos = sf.getLineAndCharacterOfPosition(expr.getStart(sf));
    caller.sites!.push({ target: target?.id ?? null, line: pos.line + 1, column: pos.character + 1, expression: expr.getText(sf).slice(0, 150) });
    if (!target) continue;
    caller.callees.add(target.id);
    target.callers.add(caller.id);
  }
}
