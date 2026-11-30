import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as lark from "@larksuiteoapi/node-sdk";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const config = JSON.parse(readFileSync(join(root, "config.json"), "utf8"));
const appId = config.FEISHU_APP_ID;
const appSecret = config.FEISHU_APP_SECRET;

if (!appId || !appSecret) {
  console.error("config.json 缺少 FEISHU_APP_ID 或 FEISHU_APP_SECRET");
  process.exit(1);
}

const wsClient = new lark.WSClient({
  appId,
  appSecret,
  loggerLevel: lark.LoggerLevel.info,
});

const timeout = setTimeout(() => {
  console.error("等待超时：20 分钟内没有收到消息");
  process.exit(2);
}, 1200000);

wsClient.start({
  eventDispatcher: new lark.EventDispatcher({}).register({
    "im.message.receive_v1": (data) => {
      const senderType = data?.sender?.sender_type;
      const openId = data?.sender?.sender_id?.open_id;
      const chatId = data?.message?.chat_id;
      const chatType = data?.message?.chat_type;
      const messageType = data?.message?.message_type;
      console.log(
        JSON.stringify({
          sender_type: senderType,
          open_id: openId,
          chat_id: chatId,
          chat_type: chatType,
          message_type: messageType,
        }),
      );
      if (senderType !== "user") return;
      clearTimeout(timeout);
      wsClient.stop();
      setTimeout(() => process.exit(0), 300);
    },
  }),
});

console.log("长连接已启动，请在飞书里给机器人发一条任意消息…");
