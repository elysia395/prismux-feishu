// 只做凭据自检：用 App ID / App Secret 换 tenant_access_token。
// 只打印飞书返回的 code / msg，绝不打印 token 或 secret 本身。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const config = JSON.parse(readFileSync(join(root, "config.json"), "utf8"));
const appId = String(config.FEISHU_APP_ID || "").trim();
const appSecret = String(config.FEISHU_APP_SECRET || "").trim();

console.log("app_id:", appId);
console.log("app_id 长度:", appId.length);
console.log("app_secret 长度:", appSecret.length);
console.log("app_secret 首字符:", appSecret.slice(0, 2) + "***");
console.log("app_secret 尾字符:", "***" + appSecret.slice(-2));
console.log(
  "app_secret 是否含首尾空白:",
  config.FEISHU_APP_SECRET !== appSecret ? "是（已自动 trim）" : "否",
);

const res = await fetch(
  "https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal",
  {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ app_id: appId, app_secret: appSecret }),
  },
);

const data = await res.json();
console.log("HTTP:", res.status);
console.log("飞书返回 code:", data.code);
console.log("飞书返回 msg:", data.msg);
if (data.code === 0) {
  console.log("tenant_access_token 已获取（不显示内容），凭据有效。");
}
