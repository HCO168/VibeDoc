#!/usr/bin/env node
// Entry point of the npm package on every system. A source checkout runs the TypeScript files directly;
// the package ships only dist/, because Node does not strip types under node_modules.
import { existsSync } from "node:fs";

const source = new URL("../vibedoc.ts", import.meta.url);
await import((existsSync(source) ? source : new URL("../dist/vibedoc.js", import.meta.url)).href);
