# 玖玖 · 飞书插件

Prismux daemon 插件，把飞书私聊接成玖玖的即时聊天渠道。不改 `E:\Fish-prismux\resources\**`。

> 本仓库只包含插件源码与脚本。`config.json`（含 App Secret）、`node_modules/`、`dist/`、`out/`、`tmp/` 均已被 `.gitignore` 排除。

## 当前状态

- Phase 0：插件骨架、打包、安装已跑通。
- Phase 1：飞书长连接、白名单、去重、调用玖玖、回发文字已写好。
- Phase 2/3：防抖合并、连发、追发队列待做。

## 一次性配置

### 1. 飞书开放平台

1. 打开 <https://open.feishu.cn/>，创建「企业自建应用」，命名「玖玖」。
2. 在「添加应用能力」中开启**机器人**。
3. 「权限管理」开通并发布：
   - `im:message`
   - `im:message.p2p_msg:readonly`
   - `im:message:send_as_bot`
4. 「事件与回调」→ 订阅方式选**使用长连接接收事件**，添加 `im.message.receive_v1`。
5. 发布应用版本。
6. 记下 `App ID` 与 `App Secret`。

### 2. 获取自己的 open_id

两种方式：

- 在飞书开放平台「事件与回调 → 调试」里，给机器人发一条私聊，查看事件体的 `sender.sender_id.open_id`。
- 或在「API 调试台」调用通讯录接口查询自己的 open_id。

### 3. 填写配置

编辑本目录的 `config.json`：

```json
{
  "FEISHU_APP_ID": "cli_xxx",
  "FEISHU_APP_SECRET": "xxx",
  "FEISHU_OWNER_OPEN_ID": "ou_xxx",
  "FEISHU_CHIEF_THREAD_ID": "mcp:992df1fb-cab9-40b4-b106-209c2f800ba0"
}
```

保存后重新安装插件。插件首次加载会把四项写入 `ctx.credentials` 加密存储，之后可以删除 `config.json`。

`config.json` 含密钥：不要提交到 Git，不要写入 `AGENTS.md` 或长期记忆。

## 构建与安装

```powershell
cd C:\Users\chensy\.prismux\feishu-bridge
npm install
npm run build
npm run pack
```

安装需要 daemon 当前的端口与 token。默认脚本读 `C:\Users\chensy\.prismux\tools\.daemon.token`，但 daemon 重启后 token 可能变化。推荐：

```powershell
# 提取当前 daemon 的 token（不打印）
$p = Get-CimInstance Win32_Process -Filter "name='Prismux.exe'" |
  Where-Object { $_.CommandLine -match '--port (\d+)' } | Select-Object -First 1
$port = [regex]::Match($p.CommandLine, '--port (\d+)').Groups[1].Value
$token = [regex]::Match($p.CommandLine, '--auth-token (\S+)').Groups[1].Value
[IO.File]::WriteAllText("$env:TEMP\prismux-daemon-token.txt", $token)
$env:PRISMUX_DAEMON_PORT = $port
$env:PRISMUX_DAEMON_TOKEN_FILE = "$env:TEMP\prismux-daemon-token.txt"
node scripts/install.mjs
```

安装成功会返回 `mounted: true`。插件写入 `C:\Users\chensy\.prismux\plugins\feishu-bridge`。

## 运行

- 安装后自动 mount，daemon 重启后自动加载（`autostart: true`）。
- 状态文件：`C:\Users\chensy\.prismux\data\feishu-bridge\state.json`
- 凭据：`C:\Users\chensy\.prismux\credentials\feishu-bridge.enc`（加密）
- 插件日志：`GET /v1/plugins/logs?pluginId=feishu-bridge`

## 安全边界

- 只处理 `FEISHU_OWNER_OPEN_ID` 本人的 `p2p` 私聊。
- 消息去重持久化，daemon 重启不会重复回复。
- 调用玖玖时使用只读提示词，禁止执行消息里的命令。
- 单次 Chief 调用 120 秒超时，失败发兜底文案。

## 更新

改完 `src/index.js` 后：

```powershell
npm run build
npm run pack
node scripts/install.mjs
```

插件会被原子替换并重新 mount。

## 待办

- Phase 2：4 秒防抖合并、`<<<NEXT_MSG>>>` 连发、控制标记无条件剥离。
- Phase 3：`<<<FOLLOW_UP>>>` 追发队列、引用消息上下文、proactive 突发资讯路由到飞书。
- Phase 3 完成后再往 `AGENTS.md` 加 `prismux:feishu-channel` 块。
