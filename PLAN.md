# 飞书插件实施规划（Prismux Cordis 插件版）

- 基线：2026-11-30，Prismux `0.2.5-rc.2`，daemon 内置 `@prismux/cordis-kernel`
- 来源：`feishu_bridge.md`（初始代码包）、`prismux.md`（渠道分工）
- 目标：飞书作为 daemon 插件运行，不修改 `E:\Fish-prismux\resources\**`，Prismux 更新后只需重装插件

## 0. 结论

1. **插件化可行**。Prismux daemon 已有 daemon realm 插件宿主，支持 manifest、`apply(ctx)`、路由、定时器、加密凭据、可逆卸载。`fishdock-hook` 是现成参考。
2. **原方案有三处必须改**：
   - 入口：不建独立 `feishu-bridge` 常驻进程，改为 `~/.prismux/plugins/feishu-bridge` 插件包。
   - 数据：追发队列与去重状态不放插件目录，插件更新会原子替换整个目录。
   - 凭据：不用 `.env`，用 `ctx.credentials` 加密存储。
3. **Chief 调用仍走 CLI**。插件 `ctx` 没有线程 API，继续 `spawn prismux thread send --wait --json`，但必须加 JSON 解析、超时和兜底。
4. **不做硬中断**。`prismux thread send` 对忙碌线程只排队，飞书侧用串行队列保证状态一致（`prismux.md` 已定）。

## 1. 插件为什么能扛住 Prismux 更新

插件只依赖以下扩展面，全部在 daemon 外部：

| 扩展面 | 用途 |
| --- | --- |
| `plugin.manifest.json` | 声明 id、版本、realm、权限、autostart |
| `apply(ctx)` | 插件入口 |
| `ctx.credentials.get/set/delete` | 加密凭据 |
| `ctx.setInterval/setTimeout` | 托管定时器，卸载自动清理 |
| `ctx.registerRoute(method, path, handler)` | 本地 HTTP 路由 |
| `ctx.effect(disposable)` | 卸载清理 |
| `ctx.logger` | 统一日志 |

不依赖、也不修改：

- `E:\Fish-prismux\resources\prismux-daemon\**`
- `E:\Fish-prismux\resources\server.asar`
- daemon 内部类（`ChiefThreadManager`、`TaskDispatchRouter` 等）

`package.json` 用 `engines.prismux` 锁版本。Prismux 大版本不兼容时，安装或加载会明确失败，不会静默坏掉。

## 2. 插件形态

### 2.1 开发目录

```text
C:\Users\chensy\.prismux\feishu-bridge\
├── package.json
├── plugin.manifest.json
├── tsconfig.json
├── scripts\
│   ├── pack.mjs              # 打包 .tar.gz
│   └── install.mjs           # 调 daemon 安装或手动放置
├── src\
│   ├── index.ts              # manifest + apply(ctx)
│   ├── feishu.ts             # WSClient、收发消息
│   ├── chief.ts              # spawn prismux thread send
│   ├── protocol.ts           # NEXT_MSG / FOLLOW_UP 解析与剥离
│   ├── store.ts              # 去重与追发队列（JSON 原子写）
│   └── config.ts             # ctx.credentials 读写
└── dist\index.js             # esbuild bundle，含 @larksuiteoapi/node-sdk
```

### 2.2 安装后布局

```text
C:\Users\chensy\.prismux\plugins\feishu-bridge\
├── .prismux-install.json
├── plugin.manifest.json
├── package.json
└── dist\index.js
```

数据目录独立：

```text
C:\Users\chensy\.prismux\data\feishu-bridge\
├── state.json                # 去重集合、最近消息时间
└── followups.json            # 追发队列
```

### 2.3 manifest

```json
{
  "id": "feishu-bridge",
  "version": "0.1.0",
  "realms": ["daemon"],
  "permissions": ["network:outbound"],
  "modelVisible": false,
  "behaviors": { "autostart": true }
}
```

`package.json` 关键字段：

```json
{
  "name": "@chensy/prismux-plugin-feishu-bridge",
  "version": "0.1.0",
  "type": "module",
  "main": "./dist/index.js",
  "engines": { "prismux": ">=0.2.5-0 <0.3.0" }
}
```

## 3. `ctx` API 映射

| 需求 | 做法 |
| --- | --- |
| 读配置 | `await ctx.credentials.get('FEISHU_APP_ID')` |
| 写配置 | `await ctx.credentials.set('FEISHU_APP_SECRET', value)` |
| 启动 WS | `apply()` 里 `new lark.WSClient(...)`、`wsClient.start(...)` |
| 卸载 | `ctx.effect(() => wsClient.stop())` |
| 追发扫描 | `ctx.setInterval(scanFollowUps, 60_000)` |
| 状态查询 | `ctx.registerRoute('GET', '/plugins/feishu-bridge/status', handler)` |
| 配置入口 | Phase 1 用 `POST /plugins/feishu-bridge/config`；Phase 2 再上声明式面板 |
| 日志 | `ctx.logger.info/warn/error` |
| 调 Chief | `spawn` + `prismux thread send <id> - --wait --json` |

## 4. Chief 调用

复用 `mail-bridge/lib/chief.mjs` 的做法，不要用 `shell: true`：

```js
const comspec = process.env.ComSpec || 'C:\\Windows\\System32\\cmd.exe';
const command = `call "${cliPath}" thread send "${threadId}" - --wait --json`;
const child = spawn(comspec, ['/d', '/s', '/c', command], {
  windowsHide: true,
  windowsVerbatimArguments: true,
  env: { ...process.env, PRISMUX_HOME: 'C:\\Users\\chensy\\.prismux' },
});
```

要求：

- 超时 90–120 秒；超时杀进程并发兜底文案。
- 从 stdout 最后一行解析 JSON，取 `reply`。
- 失败重试 1 次；仍失败就发“玖玖刚才走神了，再发一次好吗”。
- 不并发调用同一线程；插件内用 Promise 串行队列。

## 5. 数据与凭据

### 5.1 凭据

| key | 说明 |
| --- | --- |
| `FEISHU_APP_ID` | 飞书应用 App ID |
| `FEISHU_APP_SECRET` | 飞书应用 Secret |
| `FEISHU_OWNER_OPEN_ID` | 主人 open_id，单人白名单 |
| `FEISHU_CHIEF_THREAD_ID` | 玖玖聊天线程 ID |

`ctx.credentials` 存在 `~/.prismux/credentials/feishu-bridge.enc`，由主密钥加密。不要把密钥写入 `AGENTS.md`、日志或记忆。

### 5.2 状态

插件是单进程，无需 SQLite。用 JSON + 原子写：

```text
state.json      { seenMessageIds: [], lastUserMessageAt: 0 }
followups.json  [{ id, chatId, triggerAt, reason, status, createdAt }]
```

这样避开两个问题：

- 插件目录被原子替换，数据不会丢。
- 不引入 `better-sqlite3` 原生依赖，插件安装不需要 `npm install`。

## 6. 协议解析

```js
const FOLLOW_UP = /<<<FOLLOW_UP\s+after="?([^"\s]+)"?\s+reason="([^"]+)"\s*>>>/g;
const ANY_TAG = /<<<[\s\S]*?>>>/g;
```

规则：

1. 先提取 `FOLLOW_UP`，写入追发队列。
2. 按 `<<<NEXT_MSG>>>` 拆分，`slice(0, 3)`。
3. 每段发送前无条件执行 `replace(ANY_TAG, '')`。
4. 空段丢弃。

提示词里的写法统一为 `after="30m"`，解析器同时兼容不带引号。

## 7. 分阶段与验收

| 阶段 | 交付物 | 验收标准 |
| --- | --- | --- |
| Phase 0 骨架 | manifest、apply 日志、打包安装脚本 | daemon 重启后日志出现插件初始化；插件中心可见 |
| Phase 1 最小闭环 | WS 连接、白名单、去重、`runChief`、回发 | 飞书私聊能收到回复；非白名单无响应；断线能重连 |
| Phase 2 活人感 | 4 秒防抖合并、NEXT_MSG 连发、标记剥离 | 连发 3 条只触发 1 次；回复分 2–3 条；无 `<<<...>>>` 残留 |
| Phase 3 追发与联动 | 追发队列、引用消息、proactive 路由飞书 | 30 分钟未回能收到关心；提前回信自动取消；突发资讯到飞书 |

## 8. 与 `feishu_bridge.md` 的差异

| 原方案 | 问题 | 插件版做法 |
| --- | --- | --- |
| 独立 `feishu-bridge` 进程 | 不是插件，需另设计划任务 | daemon 插件，`autostart: true` |
| `.env` 存凭据 | 插件更新会丢；明文风险 | `ctx.credentials` 加密存储 |
| 追发放插件目录 SQLite | 原子替换目录会丢数据；需原生依赖 | `~/.prismux/data/feishu-bridge/*.json` |
| `spawn('prismux', ..., { shell: true })` | `--wait` 不带 `--json`，stdout 混入日志 | `cmd.exe /d /s /c` + `--wait --json` + 解析最后一行 |
| 没有超时 | Chief 卡住会挂死插件 | 90–120 秒超时 + 兜底文案 |
| 裸 `setInterval` | 卸载后定时器残留 | `ctx.setInterval` |
| `console.log` | daemon 日志不可追踪 | `ctx.logger` |
| 内存去重 Set | 重启后重复回复 | `state.json` 持久化 |
| `FOLLOW_UP` 只认带引号 | 与提示词写法不一致 | 正则兼容带引号与不带引号 |

## 9. AGENTS.md 联动（Phase 3 再做）

1. 新增 `<!-- prismux:feishu-channel:begin -->` 块。
2. 飞书启用 `NEXT_MSG`（最多 3 条）与 `FOLLOW_UP`。
3. 飞书短聊天不署名。
4. 邮件渠道不加 `NEXT_MSG`，保留 `FOLLOW_UP`。
5. 飞书安全边界与邮件一致：只读检索允许，写操作禁止。

## 10. 风险与运维

| 风险 | 处理 |
| --- | --- |
| 插件 API 变动 | 只用本文档列出的最小 API 面；Prismux 升级后跑 Phase 1 冒烟 |
| daemon 内异常 | WS 回调全部 try/catch，异常只记录，不抛出 |
| 线程上下文膨胀 | 飞书聊天高频，建议给 proactive 用独立线程，聊天线程定期归档 |
| Chief 排队 | bridge、proactive、飞书插件共用线程时 CLI 会排队；单次超时 90–120 秒 |
| 打包体积 | 用 esbuild bundle 飞书 SDK，预计几 MB |
| 安装脚本被禁用 | 插件必须自带 bundle，不依赖 `npm install` |
| 飞书 WS 断线 | SDK 自带重连；插件卸载时 `wsClient.stop()` |
| 追发落在静默时段 | `triggerAt` 在 `00:00–06:00` 时顺延到 `06:05` |

## 11. 启动顺序

1. 建开发目录与 manifest，`apply()` 只打日志。
2. 写 `pack.mjs`（tar.gz）与安装脚本，确认插件能被 daemon 加载。
3. 接飞书 WS，先只回固定文案，验证白名单与去重。
4. 接 `runChief`，验证 `--json` 解析与超时。
5. 再接防抖、连发、追发。
6. 最后改 `proactive.mjs` 与 `AGENTS.md`。
