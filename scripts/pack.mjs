import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const outDir = join(root, "out");
const staging = join(outDir, "staging");
const manifest = JSON.parse(
  readFileSync(join(root, "plugin.manifest.json"), "utf8"),
);
const archive = join(outDir, `feishu-bridge-${manifest.version}.wb-plugin`);

rmSync(staging, { recursive: true, force: true });
rmSync(archive, { force: true });
mkdirSync(staging, { recursive: true });

for (const name of ["package.json", "plugin.manifest.json"]) {
  cpSync(join(root, name), join(staging, name));
}
cpSync(join(root, "dist"), join(staging, "dist"), {
  recursive: true,
});

if (!existsSync(join(staging, "dist", "index.mjs"))) {
  throw new Error("dist/index.mjs is missing; run npm run build first");
}

execFileSync(
  "tar",
  ["-czf", `../feishu-bridge-${manifest.version}.wb-plugin`, "."],
  { cwd: staging, stdio: "inherit" },
);
console.log(`packed ${archive}`);
