import { rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = dirname(dirname(fileURLToPath(import.meta.url)));

rmSync(join(root, "dist"), { recursive: true, force: true });

// 输出 ESM 而不是 CJS：Prismux 用 import('...?v=<版本>') 加载插件，
// 只有 ESM 会按带查询串的 URL 缓存，CJS 会被 require 缓存按文件路径命中，
// 导致热重装后仍跑第一版代码（必须重启 Prismux 才生效）。
await build({
  entryPoints: [join(root, "src", "index.js")],
  outfile: join(root, "dist", "index.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  external: ["bufferutil", "utf-8-validate"],
  legalComments: "none",
  logLevel: "info",
  banner: {
    // 依赖里有 CommonJS 的 require()，ESM 下需要显式创建。
    js: [
      "import { createRequire as __createRequire } from 'node:module';",
      "import { fileURLToPath as __fileURLToPath } from 'node:url';",
      "import { dirname as __pathDirname } from 'node:path';",
      "const require = __createRequire(import.meta.url);",
      "const __filename = __fileURLToPath(import.meta.url);",
      "const __dirname = __pathDirname(__filename);",
    ].join("\n"),
  },
});
