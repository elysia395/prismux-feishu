import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const manifest = JSON.parse(
  readFileSync(join(root, "plugin.manifest.json"), "utf8"),
);
const archivePath = join(root, "out", `feishu-bridge-${manifest.version}.wb-plugin`);
const tokenPath =
  process.env.PRISMUX_DAEMON_TOKEN_FILE ||
  "C:/Users/chensy/.prismux/tools/.daemon.token";
const port = Number(process.env.PRISMUX_DAEMON_PORT || 62951);

const token = readFileSync(tokenPath, "utf8").trim();
const archiveBase64 = readFileSync(archivePath).toString("base64");

const response = await fetch(`http://127.0.0.1:${port}/v1/plugins/install`, {
  method: "POST",
  headers: {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    source: "local-archive",
    fileName: `feishu-bridge-${manifest.version}.wb-plugin`,
    archiveBase64,
    confirmedAudit: true,
  }),
});

const text = await response.text();
let parsed;
try {
  parsed = JSON.parse(text);
} catch {
  parsed = { raw: text };
}

if (!response.ok) {
  console.error(`install failed: HTTP ${response.status}`);
  console.error(JSON.stringify(parsed, null, 2));
  process.exit(1);
}

console.log(
  JSON.stringify(
    {
      ok: parsed.ok,
      mounted: parsed.mounted,
      id: parsed.plugin?.manifest?.id,
      version: parsed.plugin?.manifest?.version,
      installPath: parsed.plugin?.installPath,
      audit: parsed.plugin?.audit?.severity,
    },
    null,
    2,
  ),
);
